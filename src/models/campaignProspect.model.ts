import { Model, Schema, model, models } from "mongoose";
import {
  CampaignProspectStatus,
  StopReason,
} from "../constants/enums/campaign.enums";
import { ICampaignProspect } from "../types/model/campaign.types";

const campaignProspectSchema = new Schema<ICampaignProspect>(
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
    prospectId: {
      type: Schema.Types.ObjectId,
      ref: "Prospect",
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(CampaignProspectStatus),
      default: CampaignProspectStatus.ENROLLED,
      required: true,
    },
    nextStepIndex: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    enrolledAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    lastSentAt: {
      type: Date,
    },
    nextSendAt: {
      type: Date,
    },
    repliedAt: {
      type: Date,
    },
    stoppedAt: {
      type: Date,
    },
    stopReason: {
      type: String,
      enum: Object.values(StopReason),
      trim: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

campaignProspectSchema.index(
  { campaignId: 1, prospectId: 1 },
  { unique: true }
);
campaignProspectSchema.index({ campaignId: 1, status: 1, nextSendAt: 1 });

export const CampaignProspectModel: Model<ICampaignProspect> =
  (models.CampaignProspect as Model<ICampaignProspect>) ||
  model<ICampaignProspect>("CampaignProspect", campaignProspectSchema);
