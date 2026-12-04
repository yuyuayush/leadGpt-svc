import { Types } from "mongoose";
import {
  DeliveryMode,
  DispatchStatus,
  EmailProvider,
  SendJobStatus,
} from "../../constants/enums/sendJob.enums";

export interface ISendJob {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  campaignId: Types.ObjectId;
  campaignProspectId: Types.ObjectId;
  prospectId: Types.ObjectId;
  mailboxId: Types.ObjectId;
  stepIndex: number;
  status: SendJobStatus;
  dueAt: Date;
  nextAttemptAt?: Date;
  bullmqJobId?: string;
  dispatchStatus: DispatchStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  processingStartedAt?: Date;
  lockedBy?: string;
  leaseUntil?: Date;
  sentAt?: Date;
  failedAt?: Date;
  cancelledAt?: Date;
  deliveryMode: DeliveryMode;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ISentEmail {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  sendJobId?: Types.ObjectId;
  campaignId: Types.ObjectId;
  campaignProspectId: Types.ObjectId;
  prospectId: Types.ObjectId;
  mailboxId: Types.ObjectId;
  provider: EmailProvider;
  providerMessageId: string;
  providerThreadId?: string;
  inReplyToMessageId?: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  stepIndex: number;
  attemptNumber: number;
  deliveryMode: DeliveryMode;
  sentAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IMailboxDailyQuota {
  _id: Types.ObjectId;
  mailboxId: Types.ObjectId;
  dateKey: string;
  dailyLimit: number;
  reservedCount: number;
  sentCount: number;
  createdAt: Date;
  updatedAt: Date;
}
