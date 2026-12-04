import { Model, Schema, model, models } from "mongoose";
import {
  DeliveryMode,
  DispatchStatus,
  SendJobStatus,
} from "../constants/enums/sendJob.enums";
import { ISendJob } from "../types/model/sendJob.types";

const sendJobSchema = new Schema<ISendJob>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    campaignId: {
      type: Schema.Types.ObjectId,
      ref: "Campaign",
      required: true,
    },
    campaignProspectId: {
      type: Schema.Types.ObjectId,
      ref: "CampaignProspect",
      required: true,
    },
    prospectId: {
      type: Schema.Types.ObjectId,
      ref: "Prospect",
      required: true,
    },
    mailboxId: {
      type: Schema.Types.ObjectId,
      ref: "Mailbox",
      required: true,
    },
    stepIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: Object.values(SendJobStatus),
      default: SendJobStatus.SCHEDULED,
      required: true,
    },
    dueAt: {
      type: Date,
      required: true,
    },
    nextAttemptAt: {
      type: Date,
    },
    bullmqJobId: {
      type: String,
      trim: true,
    },
    dispatchStatus: {
      type: String,
      enum: Object.values(DispatchStatus),
      default: DispatchStatus.PENDING,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    maxAttempts: {
      type: Number,
      default: 5,
      min: 1,
      required: true,
    },
    lastError: {
      type: String,
    },
    processingStartedAt: {
      type: Date,
    },
    lockedBy: {
      type: String,
      trim: true,
    },
    leaseUntil: {
      type: Date,
    },
    sentAt: {
      type: Date,
    },
    failedAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    deliveryMode: {
      type: String,
      enum: Object.values(DeliveryMode),
      default: DeliveryMode.REAL,
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

sendJobSchema.index({ idempotencyKey: 1 }, { unique: true });
sendJobSchema.index({ status: 1, dueAt: 1 });
sendJobSchema.index({ mailboxId: 1, status: 1, dueAt: 1 });
sendJobSchema.index({ campaignProspectId: 1, status: 1 });
sendJobSchema.index({ dispatchStatus: 1, status: 1, dueAt: 1 });
sendJobSchema.index({ status: 1, leaseUntil: 1 });

export const SendJobModel: Model<ISendJob> =
  (models.SendJob as Model<ISendJob>) ||
  model<ISendJob>("SendJob", sendJobSchema);
