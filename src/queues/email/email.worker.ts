import { Job, UnrecoverableError, Worker } from "bullmq";
import { Types } from "mongoose";
import { bullmqConnection } from "../../config/bullmq";
import { env } from "../../config/env";
import {
  CampaignProspectStatus,
  CampaignStatus,
} from "../../constants/enums/campaign.enums";
import {
  GrantStatus,
  MailboxStatus,
} from "../../constants/enums/mailbox.enums";
import {
  DeliveryMode,
  DispatchStatus,
  EmailProvider,
  SendJobStatus,
} from "../../constants/enums/sendJob.enums";
import { CampaignModel } from "../../models/campaign.model";
import { CampaignProspectModel } from "../../models/campaignProspect.model";
import { MailboxModel } from "../../models/mailbox.model";
import { ProspectModel } from "../../models/prospect.model";
import { SendJobModel } from "../../models/sendJob.model";
import { SentEmailModel } from "../../models/sentEmail.model";
import { sendNylasMessage } from "../../services/nylas/nylasEmail.service";
import {
  confirmQuotaSent,
  releaseQuotaReservation,
  reserveDailyQuotaSlot,
} from "../../services/quota/quota.service";
import { ICampaign, ICampaignProspect } from "../../types/model/campaign.types";
import { SendEmailJobPayload } from "../../types/queue.types";
import { getNextUtcMidnight } from "../../utils/date";
import { renderEmailTemplate } from "../../utils/email-template";
import { NylasApiError } from "../../utils/errors";
import { logger } from "../../utils/logger";
import { OUTREACH_SEND_QUEUE } from "../queue.constants";
import { dispatchSendJob } from "./email.producer";

const WORKER_INSTANCE_ID = `worker-${process.pid}`;

export async function processSendEmailJob(
  job: Job<SendEmailJobPayload>
): Promise<void> {
  const { sendJobId } = job.data;
  const existing = await SendJobModel.findById(sendJobId);

  if (!existing) {
    logger.warn("worker.send_job_not_found", { sendJobId });
    return;
  }

  // Skip terminal or already-handled jobs
  if (
    [
      SendJobStatus.SENT,
      SendJobStatus.CANCELLED,
      SendJobStatus.FAILED,
      SendJobStatus.DEAD_LETTER,
      SendJobStatus.SIMULATED,
      SendJobStatus.UNKNOWN,
    ].includes(existing.status)
  ) {
    return;
  }

  // Never send earlier than dueAt
  const now = new Date();
  if (existing.dueAt.getTime() > now.getTime() + 1000) {
    const remainingDelay = existing.dueAt.getTime() - now.getTime();
    await job.moveToDelayed(Date.now() + remainingDelay, job.token);
    return;
  }

  // Atomic conditional claim with processing lease
  const leaseUntil = new Date(Date.now() + env.leaseDurationMs);
  const claimed = await SendJobModel.findOneAndUpdate(
    {
      _id: existing._id,
      status: {
        $in: [
          SendJobStatus.SCHEDULED,
          SendJobStatus.QUEUED,
          SendJobStatus.RETRYING,
        ],
      },
    },
    {
      $set: {
        status: SendJobStatus.PROCESSING,
        processingStartedAt: now,
        lockedBy: WORKER_INSTANCE_ID,
        leaseUntil,
      },
      $inc: { attempts: 1 },
    },
    { new: true }
  );

  if (!claimed) {
    logger.info("worker.send_job_claim_skipped", { sendJobId });
    return;
  }

  const campaign = await CampaignModel.findById(claimed.campaignId);
  const cp = await CampaignProspectModel.findById(claimed.campaignProspectId);
  const prospect = await ProspectModel.findById(claimed.prospectId);
  const mailbox = await MailboxModel.findById(claimed.mailboxId);

  // Recheck eligibility immediately before sending
  if (
    !campaign ||
    campaign.status !== CampaignStatus.ACTIVE ||
    !cp ||
    ![
      CampaignProspectStatus.ENROLLED,
      CampaignProspectStatus.ACTIVE,
    ].includes(cp.status) ||
    !prospect ||
    !mailbox ||
    mailbox.status !== MailboxStatus.CONNECTED ||
    mailbox.grantStatus !== GrantStatus.VALID
  ) {
    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.CANCELLED,
          cancelledAt: new Date(),
          lastError: "Campaign, prospect, or mailbox is no longer eligible",
        },
      }
    );
    return;
  }

  const step = campaign.steps[claimed.stepIndex];
  if (!step) {
    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.FAILED,
          failedAt: new Date(),
          lastError: `Campaign step index ${claimed.stepIndex} not found`,
        },
      }
    );
    throw new UnrecoverableError("Invalid campaign step index");
  }

  const context = {
    firstName: prospect.firstName,
    lastName: prospect.lastName,
    email: prospect.email,
    company: prospect.company,
    title: prospect.title,
  };

  const renderedSubject = renderEmailTemplate(step.subject, context);
  const renderedBody = renderEmailTemplate(step.body, context, {
    htmlEscape: true,
  });

  // Check for DRY_RUN mode
  if (env.dryRun || claimed.deliveryMode === DeliveryMode.DRY_RUN) {
    logger.info("worker.dry_run_send", {
      sendJobId,
      campaignId: String(campaign._id),
      stepIndex: claimed.stepIndex,
      to: prospect.emailNormalized,
      subject: renderedSubject,
    });

    await SentEmailModel.create({
      userId: campaign.userId,
      sendJobId: claimed._id,
      campaignId: campaign._id,
      campaignProspectId: cp._id,
      prospectId: prospect._id,
      mailboxId: mailbox._id,
      provider: EmailProvider.NYLAS,
      providerMessageId: `dryrun_${String(claimed._id)}`,
      from: mailbox.emailAddressNormalized,
      to: prospect.emailNormalized,
      subject: renderedSubject,
      body: renderedBody,
      stepIndex: claimed.stepIndex,
      attemptNumber: claimed.attempts,
      deliveryMode: DeliveryMode.DRY_RUN,
      sentAt: new Date(),
    });

    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.SIMULATED,
          sentAt: new Date(),
          deliveryMode: DeliveryMode.DRY_RUN,
        },
        $unset: { leaseUntil: 1, lockedBy: 1 },
      }
    );

    await advanceCampaignSequence(campaign, cp, claimed.stepIndex, mailbox._id);
    return;
  }

  // Reserve daily quota slot atomically before real Nylas send
  const quota = await reserveDailyQuotaSlot(
    mailbox._id,
    mailbox.dailySendLimit,
    now
  );
  if (!quota.reserved) {
    const nextUtcDue = getNextUtcMidnight(now);
    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.SCHEDULED,
          dueAt: nextUtcDue,
          dispatchStatus: DispatchStatus.PENDING,
          lastError: "Daily mailbox quota exhausted; deferred to next UTC day",
        },
        $unset: { leaseUntil: 1, lockedBy: 1 },
      }
    );
    await dispatchSendJob(
      (await SendJobModel.findById(claimed._id))!
    );
    return;
  }

  // Final recheck right before Nylas API call in case a reply arrived
  const freshCp = await CampaignProspectModel.findById(cp._id);
  if (!freshCp || freshCp.status !== CampaignProspectStatus.ACTIVE) {
    await releaseQuotaReservation(mailbox._id, quota.dateKey);
    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.CANCELLED,
          cancelledAt: new Date(),
          lastError: "Prospect stopped or replied before Nylas send",
        },
        $unset: { leaseUntil: 1, lockedBy: 1 },
      }
    );
    return;
  }

  // Thread follow-ups onto previous SentEmail if available
  const previousSent =
    claimed.stepIndex > 0
      ? await SentEmailModel.findOne({
          campaignProspectId: cp._id,
          deliveryMode: DeliveryMode.REAL,
        }).sort({ stepIndex: -1 })
      : null;

  let sendResult;
  try {
    sendResult = await sendNylasMessage({
      grantId: mailbox.grantId,
      toEmail: prospect.email,
      toName: [prospect.firstName, prospect.lastName].filter(Boolean).join(" ") || undefined,
      subject: renderedSubject,
      bodyHtml: renderedBody,
      replyToMessageId: previousSent?.providerMessageId,
    });
  } catch (err) {
    await releaseQuotaReservation(mailbox._id, quota.dateKey);

    const errMsg = err instanceof Error ? err.message : "Nylas send error";
    const isPermanent =
      err instanceof NylasApiError &&
      !err.isTransient &&
      [400, 401, 403, 404, 422].includes(err.providerStatus);

    const exhaustedAttempts = claimed.attempts >= claimed.maxAttempts;

    if (isPermanent || exhaustedAttempts) {
      await SendJobModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: exhaustedAttempts
              ? SendJobStatus.DEAD_LETTER
              : SendJobStatus.FAILED,
            failedAt: new Date(),
            lastError: errMsg,
          },
          $unset: { leaseUntil: 1, lockedBy: 1 },
        }
      );

      if (isPermanent) {
        throw new UnrecoverableError(errMsg);
      }
      throw err;
    }

    await SendJobModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: SendJobStatus.RETRYING,
          lastError: errMsg,
        },
        $unset: { leaseUntil: 1, lockedBy: 1 },
      }
    );
    throw err;
  }

  // Provider accepted the email: confirm quota and persist SentEmail
  await confirmQuotaSent(mailbox._id, quota.dateKey);

  await SentEmailModel.create({
    userId: campaign.userId,
    sendJobId: claimed._id,
    campaignId: campaign._id,
    campaignProspectId: cp._id,
    prospectId: prospect._id,
    mailboxId: mailbox._id,
    provider: EmailProvider.NYLAS,
    providerMessageId: sendResult.providerMessageId,
    providerThreadId: sendResult.providerThreadId,
    from: sendResult.fromEmail || mailbox.emailAddressNormalized,
    to: prospect.emailNormalized,
    subject: renderedSubject,
    body: renderedBody,
    stepIndex: claimed.stepIndex,
    attemptNumber: claimed.attempts,
    deliveryMode: DeliveryMode.REAL,
    sentAt: new Date(),
  });

  await SendJobModel.updateOne(
    { _id: claimed._id },
    {
      $set: {
        status: SendJobStatus.SENT,
        sentAt: new Date(),
      },
      $unset: { leaseUntil: 1, lockedBy: 1 },
    }
  );

  await advanceCampaignSequence(campaign, cp, claimed.stepIndex, mailbox._id);
}

async function advanceCampaignSequence(
  campaign: ICampaign,
  cp: ICampaignProspect,
  completedStepIndex: number,
  mailboxId: Types.ObjectId
): Promise<void> {
  const now = new Date();
  const nextStepIndex = completedStepIndex + 1;
  const nextStep = campaign.steps[nextStepIndex];

  // Re-check if prospect replied while email was in-flight
  const latestCp = await CampaignProspectModel.findById(cp._id);
  if (!latestCp || latestCp.status !== CampaignProspectStatus.ACTIVE) {
    return;
  }

  if (!nextStep) {
    latestCp.status = CampaignProspectStatus.COMPLETED;
    latestCp.lastSentAt = now;
    latestCp.nextStepIndex = nextStepIndex;
    latestCp.nextSendAt = undefined;
    await latestCp.save();

    const remainingActive = await CampaignProspectModel.countDocuments({
      campaignId: campaign._id,
      status: {
        $in: [CampaignProspectStatus.ENROLLED, CampaignProspectStatus.ACTIVE],
      },
    });

    if (remainingActive === 0) {
      await CampaignModel.updateOne(
        { _id: campaign._id, status: CampaignStatus.ACTIVE },
        { $set: { status: CampaignStatus.COMPLETED, completedAt: new Date() } }
      );
    }
    return;
  }

  const nextDueAt = new Date(
    now.getTime() + nextStep.delayAfterPreviousMinutes * 60 * 1000
  );

  latestCp.lastSentAt = now;
  latestCp.nextStepIndex = nextStepIndex;
  latestCp.nextSendAt = nextDueAt;
  await latestCp.save();

  const idempotencyKey = `${String(campaign._id)}:${String(cp._id)}:step:${nextStepIndex}`;
  let nextJob = await SendJobModel.findOne({ idempotencyKey });
  if (!nextJob) {
    nextJob = await SendJobModel.create({
      userId: campaign.userId,
      campaignId: campaign._id,
      campaignProspectId: cp._id,
      prospectId: cp.prospectId,
      mailboxId,
      stepIndex: nextStepIndex,
      status: SendJobStatus.SCHEDULED,
      dueAt: nextDueAt,
      dispatchStatus: DispatchStatus.PENDING,
      attempts: 0,
      maxAttempts: env.maxSendAttempts,
      deliveryMode: env.dryRun ? DeliveryMode.DRY_RUN : DeliveryMode.REAL,
      idempotencyKey,
    });
  }

  await dispatchSendJob(nextJob);
}

export function startEmailWorker(): Worker<SendEmailJobPayload> {
  const worker = new Worker<SendEmailJobPayload>(
    OUTREACH_SEND_QUEUE,
    processSendEmailJob,
    {
      connection: bullmqConnection,
      concurrency: env.workerConcurrency,
    }
  );

  worker.on("completed", (job) => {
    logger.info("worker.email_job_completed", {
      bullmqJobId: job.id,
      sendJobId: job.data.sendJobId,
    });
  });

  worker.on("failed", (job, err) => {
    logger.error("worker.email_job_failed", {
      bullmqJobId: job?.id,
      sendJobId: job?.data?.sendJobId,
      message: err.message,
    });
  });

  return worker;
}
