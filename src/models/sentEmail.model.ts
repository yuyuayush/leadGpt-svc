import { Model, Schema, model, models } from "mongoose";
import {
  DeliveryMode,
  EmailProvider,
} from "../constants/enums/sendJob.enums";
import { ISentEmail } from "../types/model/sendJob.types";

const sentEmailSchema = new Schema<ISentEmail>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    sendJobId: {
      type: Schema.Types.ObjectId,
      ref: "SendJob",
      required: false,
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
    provider: {
      type: String,
      enum: Object.values(EmailProvider),
      default: EmailProvider.NYLAS,
      required: true,
    },
    providerMessageId: {
      type: String,
      required: true,
      trim: true,
    },
    providerThreadId: {
      type: String,
      trim: true,
    },
    inReplyToMessageId: {
      type: String,
      trim: true,
    },
    from: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    to: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    subject: {
      type: String,
      required: true,
    },
    body: {
      type: String,
      required: true,
    },
    stepIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    deliveryMode: {
      type: String,
      enum: Object.values(DeliveryMode),
      default: DeliveryMode.REAL,
      required: true,
    },
    sentAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

sentEmailSchema.index(
  { mailboxId: 1, providerMessageId: 1 },
  { unique: true }
);
sentEmailSchema.index({ mailboxId: 1, providerThreadId: 1 });
sentEmailSchema.index({ sendJobId: 1 });
sentEmailSchema.index({ campaignProspectId: 1, sentAt: -1 });

export const SentEmailModel: Model<ISentEmail> =
  (models.SentEmail as Model<ISentEmail>) ||
  model<ISentEmail>("SentEmail", sentEmailSchema);
