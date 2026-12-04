import { Types } from "mongoose";
import {
  InboundMatchStatus,
  ReplyClassification,
  WebhookEventStatus,
  WebhookProvider,
} from "../../constants/enums/webhook.enums";

export interface IInboundReply {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  mailboxId: Types.ObjectId;
  campaignId?: Types.ObjectId;
  campaignProspectId?: Types.ObjectId;
  prospectId?: Types.ObjectId;
  providerMessageId: string;
  providerThreadId?: string;
  from: string;
  to: string;
  subject?: string;
  bodyText?: string;
  classification?: ReplyClassification;
  matchStatus: InboundMatchStatus;
  receivedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClassificationInput {
  subject?: string;
  bodyText?: string;
  headers?: Array<{ name: string; value: string }>;
}

export interface IWebhookEvent {
  _id: Types.ObjectId;
  provider: WebhookProvider;
  providerEventKey: string;
  eventType: string;
  grantId?: string;
  payload: Record<string, unknown>;
  status: WebhookEventStatus;
  attempts: number;
  lastError?: string;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClassificationInput {
  subject?: string;
  bodyText?: string;
  headers?: Array<{ name: string; value: string }>;
}
