import { Types } from "mongoose";
import { env } from "../config/env";
import {
  CampaignProspectStatus,
  CampaignStatus,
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
import { dispatchSendJob } from "../schedulers/queue-dispatcher";
import { ICampaignStep } from "../types/model/campaign.types";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../utils/errors";
import { validateTemplateVariables } from "../utils/email-template";
import { logger } from "../utils/logger";

export interface CreateCampaignInput {
  mailboxId: string;
  name: string;
  description?: string;
  steps: ICampaignStep[];
}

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
}

export const campaignService = new CampaignService();
