import { Types } from "mongoose";
import {
  CampaignProspectStatus,
  CampaignStatus,
  StopReason,
} from "../../constants/enums/campaign.enums";

export interface ICampaignStep {
  stepNumber: number;
  subject: string;
  body: string;
  delayAfterPreviousMinutes: number;
}

export interface ICampaign {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  mailboxId: Types.ObjectId;
  name: string;
  description?: string;
  status: CampaignStatus;
  steps: ICampaignStep[];
  activatedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCampaignInput {
  mailboxId: string;
  name: string;
  description?: string;
  steps: ICampaignStep[];
}

export interface ICampaignProspect {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  campaignId: Types.ObjectId;
  prospectId: Types.ObjectId;
  status: CampaignProspectStatus;
  nextStepIndex: number;
  enrolledAt: Date;
  lastSentAt?: Date;
  nextSendAt?: Date;
  repliedAt?: Date;
  stoppedAt?: Date;
  stopReason?: StopReason | string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCampaignInput {
  mailboxId: string;
  name: string;
  description?: string;
  steps: ICampaignStep[];
}
