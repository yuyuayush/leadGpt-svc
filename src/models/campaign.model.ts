import { Model, Schema, model, models } from "mongoose";
import { CampaignStatus } from "../constants/enums/campaign.enums";
import { ICampaign, ICampaignStep } from "../types/model/campaign.types";

const campaignStepSchema = new Schema<ICampaignStep>(
  {
    stepNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    body: {
      type: String,
      required: true,
    },
    delayAfterPreviousMinutes: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    _id: false,
    strict: true,
  }
);

function validateCampaignSteps(steps: ICampaignStep[]): boolean {
  if (!Array.isArray(steps) || steps.length < 2) {
    return false;
  }

  for (let i = 0; i < steps.length; i += 1) {
    if (steps[i].stepNumber !== i + 1) {
      return false;
    }
  }

  return steps[0].delayAfterPreviousMinutes === 0;
}

const campaignSchema = new Schema<ICampaign>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    mailboxId: {
      type: Schema.Types.ObjectId,
      ref: "Mailbox",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: Object.values(CampaignStatus),
      default: CampaignStatus.DRAFT,
      required: true,
    },
    steps: {
      type: [campaignStepSchema],
      required: true,
      validate: {
        validator: validateCampaignSteps,
        message:
          "Campaign must have at least 2 sequential steps (1, 2, ...) and step 1 must have 0 initial delay",
      },
    },
    activatedAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

campaignSchema.index({ userId: 1, status: 1 });
campaignSchema.index({ mailboxId: 1, status: 1 });

export const CampaignModel: Model<ICampaign> =
  (models.Campaign as Model<ICampaign>) ||
  model<ICampaign>("Campaign", campaignSchema);
