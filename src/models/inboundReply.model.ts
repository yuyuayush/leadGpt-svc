import { Model, Schema, model, models } from "mongoose";
import {
  InboundMatchStatus,
  ReplyClassification,
} from "../constants/enums/webhook.enums";
import { IInboundReply } from "../types/model/webhook.types";

const inboundReplySchema = new Schema<IInboundReply>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    mailboxId: {
      type: Schema.Types.ObjectId,
      ref: "Mailbox",
      required: true,
    },
    campaignId: {
      type: Schema.Types.ObjectId,
      ref: "Campaign",
    },
    campaignProspectId: {
      type: Schema.Types.ObjectId,
      ref: "CampaignProspect",
    },
    prospectId: {
      type: Schema.Types.ObjectId,
      ref: "Prospect",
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
      trim: true,
    },
    bodyText: {
      type: String,
    },
    classification: {
      type: String,
      enum: Object.values(ReplyClassification),
    },
    matchStatus: {
      type: String,
      enum: Object.values(InboundMatchStatus),
      default: InboundMatchStatus.UNMATCHED,
      required: true,
    },
    receivedAt: {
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

inboundReplySchema.index(
  { mailboxId: 1, providerMessageId: 1 },
  { unique: true }
);
inboundReplySchema.index({ mailboxId: 1, providerThreadId: 1 });
inboundReplySchema.index({ campaignId: 1, matchStatus: 1, receivedAt: -1 });

export const InboundReplyModel: Model<IInboundReply> =
  (models.InboundReply as Model<IInboundReply>) ||
  model<IInboundReply>("InboundReply", inboundReplySchema);
