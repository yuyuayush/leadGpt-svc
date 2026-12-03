import { Types } from "mongoose";
import { CampaignProspectStatus } from "../constants/enums/campaign.enums";
import {
  GrantStatus,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import {
  DispatchStatus,
  SendJobStatus,
} from "../constants/enums/sendJob.enums";
import { CampaignProspectModel } from "../models/campaignProspect.model";
import {
  campaignRepository,
  CampaignRepository,
} from "../repositories/campaign.repository";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  sendJobRepository,
  SendJobRepository,
} from "../repositories/sendJob.repository";
import { dispatchSendJob } from "../queues/email/email.producer";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../utils/errors";

export class JobService {
  constructor(
    private readonly campaigns: CampaignRepository = campaignRepository,
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly sendJobs: SendJobRepository = sendJobRepository
  ) {}

  async listSendJobs(userId: string, status?: string) {
    const campaigns = await this.campaigns.findIdsByUserId(userId);
    const validStatus =
      status && Object.values(SendJobStatus).includes(status as SendJobStatus)
        ? (status as SendJobStatus)
        : undefined;

    const jobs = await this.sendJobs.findByCampaignIds(
      campaigns.map((c) => c._id),
      validStatus
    );

    return jobs.map((j) => ({
      ...j,
      id: String(j._id),
    }));
  }

  async getSendJobById(userId: string, jobId: string) {
    if (!Types.ObjectId.isValid(jobId)) {
      throw new BadRequestError("Invalid jobId");
    }

    const campaigns = await this.campaigns.findIdsByUserId(userId);
    const allowedIds = new Set(campaigns.map((c) => String(c._id)));
    const job = await this.sendJobs.findById(jobId);

    if (!job || !allowedIds.has(String(job.campaignId))) {
      throw new NotFoundError("SendJob not found");
    }

    return {
      ...job.toObject(),
      id: String(job._id),
    };
  }

  async retrySendJob(userId: string, jobId: string) {
    if (!Types.ObjectId.isValid(jobId)) {
      throw new BadRequestError("Invalid jobId");
    }

    const job = await this.sendJobs.findById(jobId);
    if (!job) {
      throw new NotFoundError("SendJob not found");
    }

    const campaign = await this.campaigns.findOwnedById(
      String(job.campaignId),
      userId
    );
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    if (
      ![SendJobStatus.FAILED, SendJobStatus.DEAD_LETTER].includes(job.status)
    ) {
      throw new ConflictError(
        `Only failed or dead_letter jobs can be retried safely (current: ${job.status})`
      );
    }

    const [cp, mailbox] = await Promise.all([
      CampaignProspectModel.findById(job.campaignProspectId),
      this.mailboxes.findById(String(job.mailboxId)),
    ]);

    if (
      !cp ||
      ![
        CampaignProspectStatus.ENROLLED,
        CampaignProspectStatus.ACTIVE,
      ].includes(cp.status)
    ) {
      throw new ConflictError("Prospect is no longer eligible for sending");
    }

    if (
      !mailbox ||
      mailbox.status !== MailboxStatus.CONNECTED ||
      mailbox.grantStatus !== GrantStatus.VALID
    ) {
      throw new ConflictError("Mailbox is disconnected or invalid");
    }

    job.status = SendJobStatus.SCHEDULED;
    job.dispatchStatus = DispatchStatus.PENDING;
    job.dueAt = new Date();
    job.attempts = 0;
    job.lastError = undefined;
    job.failedAt = undefined;
    await job.save();

    await dispatchSendJob(job);
    return job;
  }
}

export const jobService = new JobService();
