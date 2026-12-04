import { Types } from "mongoose";
import { env } from "../config/env";
import {
  CampaignProspectStatus,
  CampaignStatus,
  StopReason,
} from "../constants/enums/campaign.enums";
import {
  GrantStatus,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import {
  DeliveryMode,
  DispatchStatus,
  SendJobStatus,
} from "../constants/enums/sendJob.enums";
import { CampaignProspectModel } from "../models/campaignProspect.model";
import { SendJobModel } from "../models/sendJob.model";
import {
  campaignRepository,
  CampaignRepository,
} from "../repositories/campaign.repository";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  campaignProspectRepository,
  CampaignProspectRepository,
} from "../repositories/prospect.repository";
import {
  sendJobRepository,
  SendJobRepository,
} from "../repositories/sendJob.repository";
import {
  cancelRemainingSendJobsForCampaign,
  dispatchSendJob,
} from "../queues/email/email.producer";
import { CreateCampaignInput, ICampaignStep } from "../types/model/campaign.types";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../utils/errors";
import { validateTemplateVariables } from "../utils/email-template";
import { logger } from "../utils/logger";

export class CampaignService {
  constructor(
    private readonly campaigns: CampaignRepository = campaignRepository,
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly campaignProspects: CampaignProspectRepository = campaignProspectRepository,
    private readonly sendJobs: SendJobRepository = sendJobRepository
  ) {}

  async createCampaign(userId: string, input: CreateCampaignInput) {
    if (!Types.ObjectId.isValid(input.mailboxId)) {
      throw new BadRequestError("Invalid mailboxId");
    }

    const mailbox = await this.mailboxes.findOwnedById(input.mailboxId, userId);
    if (!mailbox) {
      throw new NotFoundError("Selected mailbox not found");
    }

    for (const step of input.steps || []) {
      validateTemplateVariables(step.subject || "");
      validateTemplateVariables(step.body || "");
    }

    const campaign = await this.campaigns.create({
      userId,
      mailboxId: mailbox._id,
      name: input.name,
      description: input.description,
      steps: input.steps,
    });

    logger.info("campaign.created", {
      campaignId: String(campaign._id),
      userId,
    });

    return campaign;
  }

  async listCampaigns(userId: string) {
    const campaigns = await this.campaigns.findByUserId(userId);
    const campaignIds = campaigns.map((c) => c._id);
    const counts =
      await this.campaignProspects.aggregateCountsByCampaignIds(campaignIds);
    const countMap = new Map(counts.map((c) => [String(c._id), c]));

    return campaigns.map((c) => {
      const stats = countMap.get(String(c._id)) || {
        totalProspects: 0,
        repliedCount: 0,
        completedCount: 0,
      };
      return {
        ...c,
        id: String(c._id),
        stats: {
          totalProspects: stats.totalProspects,
          repliedCount: stats.repliedCount,
          completedCount: stats.completedCount,
        },
      };
    });
  }

  async getCampaignById(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedPopulatedById(
      campaignId,
      userId
    );
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    const prospects = await this.campaignProspects.findByCampaignIdPopulated(
      campaign._id
    );

    return {
      ...campaign,
      id: String(campaign._id),
      prospects: prospects.map((cp) => ({
        ...cp,
        id: String(cp._id),
      })),
    };
  }

  async updateCampaign(
    userId: string,
    campaignId: string,
    updates: Partial<CreateCampaignInput>
  ) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (campaign.status !== CampaignStatus.DRAFT) {
      throw new ConflictError("Only draft campaigns can be edited");
    }

    if (updates.name !== undefined) campaign.name = updates.name;
    if (updates.description !== undefined) {
      campaign.description = updates.description;
    }
    if (updates.mailboxId !== undefined) {
      const mb = await this.mailboxes.findOwnedById(updates.mailboxId, userId);
      if (!mb) throw new NotFoundError("Selected mailbox not found");
      campaign.mailboxId = mb._id;
    }
    if (updates.steps !== undefined) {
      for (const step of updates.steps) {
        validateTemplateVariables(step.subject || "");
        validateTemplateVariables(step.body || "");
      }
      campaign.steps = updates.steps;
    }

    await campaign.save();
    return campaign;
  }

  async activateCampaign(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (
      campaign.status !== CampaignStatus.DRAFT &&
      campaign.status !== CampaignStatus.PAUSED
    ) {
      throw new ConflictError(
        `Campaign cannot be activated from status "${campaign.status}"`
      );
    }

    if (!campaign.steps || campaign.steps.length < 2) {
      throw new BadRequestError("Campaign must have at least 2 email steps");
    }

    const mailbox = await this.mailboxes.findOwnedById(
      String(campaign.mailboxId),
      userId
    );
    if (
      !mailbox ||
      mailbox.status !== MailboxStatus.CONNECTED ||
      mailbox.grantStatus !== GrantStatus.VALID
    ) {
      throw new BadRequestError(
        "Connected and valid mailbox is required to activate campaign",
        "MAILBOX_DISCONNECTED"
      );
    }

    const enrolledProspects =
      await this.campaignProspects.findEnrolledForActivation(campaign._id);

    if (enrolledProspects.length === 0) {
      throw new BadRequestError(
        "Import at least one prospect before activating the campaign",
        "NO_PROSPECTS_ENROLLED"
      );
    }

    const now = new Date();
    campaign.status = CampaignStatus.ACTIVE;
    campaign.activatedAt = campaign.activatedAt || now;
    await campaign.save();

    const deliveryMode = env.dryRun ? DeliveryMode.DRY_RUN : DeliveryMode.REAL;
    let scheduledCount = 0;

    for (const cp of enrolledProspects) {
      cp.status = CampaignProspectStatus.ACTIVE;
      cp.nextStepIndex = 0;
      cp.nextSendAt = now;
      await cp.save();

      const idempotencyKey = `${String(campaign._id)}:${String(cp._id)}:step:0`;

      let sendJob = await this.sendJobs.findByIdempotencyKey(idempotencyKey);
      if (!sendJob) {
        sendJob = await SendJobModel.create({
          userId: campaign.userId,
          campaignId: campaign._id,
          campaignProspectId: cp._id,
          prospectId: cp.prospectId,
          mailboxId: mailbox._id,
          stepIndex: 0,
          status: SendJobStatus.SCHEDULED,
          dueAt: now,
          dispatchStatus: DispatchStatus.PENDING,
          attempts: 0,
          maxAttempts: env.maxSendAttempts,
          deliveryMode,
          idempotencyKey,
        });
      }

      await dispatchSendJob(sendJob);
      scheduledCount += 1;
    }

    logger.info("campaign.activated", {
      campaignId: String(campaign._id),
      scheduledCount,
      deliveryMode,
    });

    return {
      campaign,
      scheduledCount,
      deliveryMode,
    };
  }

  async stopCampaign(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (
      campaign.status === CampaignStatus.COMPLETED ||
      campaign.status === CampaignStatus.CANCELLED
    ) {
      throw new ConflictError(
        `Campaign is already in terminal status "${campaign.status}"`
      );
    }

    const now = new Date();
    campaign.status = CampaignStatus.CANCELLED;
    await campaign.save();

    await CampaignProspectModel.updateMany(
      {
        campaignId: campaign._id,
        status: {
          $in: [
            CampaignProspectStatus.ENROLLED,
            CampaignProspectStatus.ACTIVE,
          ],
        },
      },
      {
        $set: {
          status: CampaignProspectStatus.CANCELLED,
          stoppedAt: now,
          stopReason: StopReason.MANUAL_CANCELLATION,
        },
        $unset: { nextSendAt: 1 },
      }
    );

    const cancelledJobsCount = await cancelRemainingSendJobsForCampaign(
      campaign._id
    );

    logger.info("campaign.stopped", {
      campaignId: String(campaign._id),
      cancelledJobsCount,
    });

    return {
      campaign,
      cancelledJobsCount,
    };
  }

  async pauseCampaign(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (campaign.status !== CampaignStatus.ACTIVE) {
      throw new ConflictError("Only active campaigns can be paused");
    }

    campaign.status = CampaignStatus.PAUSED;
    await campaign.save();

    const pausedJobsCount = await cancelRemainingSendJobsForCampaign(
      campaign._id
    );

    logger.info("campaign.paused", {
      campaignId: String(campaign._id),
      pausedJobsCount,
    });

    return { campaign, pausedJobsCount };
  }

  async resumeCampaign(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (campaign.status !== CampaignStatus.PAUSED) {
      throw new ConflictError("Only paused campaigns can be resumed");
    }

    const mailbox = await this.mailboxes.findOwnedById(
      String(campaign.mailboxId),
      userId
    );
    if (
      !mailbox ||
      mailbox.status !== MailboxStatus.CONNECTED ||
      mailbox.grantStatus !== GrantStatus.VALID
    ) {
      throw new BadRequestError(
        "Connected and valid mailbox is required to resume campaign",
        "MAILBOX_DISCONNECTED"
      );
    }

    const activeProspects = await CampaignProspectModel.find({
      campaignId: campaign._id,
      status: {
        $in: [CampaignProspectStatus.ENROLLED, CampaignProspectStatus.ACTIVE],
      },
    });

    campaign.status = CampaignStatus.ACTIVE;
    await campaign.save();

    const now = new Date();
    const deliveryMode = env.dryRun ? DeliveryMode.DRY_RUN : DeliveryMode.REAL;
    let resumedCount = 0;

    for (const cp of activeProspects) {
      const stepIndex = cp.nextStepIndex || 0;
      if (!campaign.steps[stepIndex]) continue;

      cp.status = CampaignProspectStatus.ACTIVE;
      const dueAt =
        cp.nextSendAt && cp.nextSendAt.getTime() > now.getTime()
          ? cp.nextSendAt
          : now;
      cp.nextSendAt = dueAt;
      await cp.save();

      const idempotencyKey = `${String(campaign._id)}:${String(cp._id)}:step:${stepIndex}`;
      let sendJob = await this.sendJobs.findByIdempotencyKey(idempotencyKey);

      if (sendJob && sendJob.status === SendJobStatus.CANCELLED) {
        sendJob.status = SendJobStatus.SCHEDULED;
        sendJob.dispatchStatus = DispatchStatus.PENDING;
        sendJob.dueAt = dueAt;
        sendJob.cancelledAt = undefined;
        sendJob.lastError = undefined;
        await sendJob.save();
      } else if (!sendJob) {
        sendJob = await SendJobModel.create({
          userId: campaign.userId,
          campaignId: campaign._id,
          campaignProspectId: cp._id,
          prospectId: cp.prospectId,
          mailboxId: mailbox._id,
          stepIndex,
          status: SendJobStatus.SCHEDULED,
          dueAt,
          dispatchStatus: DispatchStatus.PENDING,
          attempts: 0,
          maxAttempts: env.maxSendAttempts,
          deliveryMode,
          idempotencyKey,
        });
      }

      if (
        sendJob.status === SendJobStatus.SCHEDULED ||
        sendJob.status === SendJobStatus.RETRYING
      ) {
        await dispatchSendJob(sendJob);
        resumedCount += 1;
      }
    }

    logger.info("campaign.resumed", {
      campaignId: String(campaign._id),
      resumedCount,
    });

    return { campaign, resumedCount };
  }
}

export const campaignService = new CampaignService();
