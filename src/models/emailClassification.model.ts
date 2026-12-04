import { Model, Schema, model, models } from "mongoose";
import {
  ClassificationProvider,
  ClassificationStatus,
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../constants/enums/classification.enums";
import { IEmailClassification } from "../types/classification.types";

const emailClassificationSchema = new Schema<IEmailClassification>(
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
    grantId: {
      type: String,
      required: true,
      trim: true,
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
    category: {
      type: String,
      enum: Object.values(EmailClassificationCategory),
      default: EmailClassificationCategory.OTHER,
      required: true,
    },
    confidence: {
      type: Number,
      min: 0,
      max: 1,
      default: 0,
      required: true,
    },
    priority: {
      type: String,
      enum: Object.values(EmailPriority),
      default: EmailPriority.LOW,
      required: true,
    },
    needsReply: {
      type: Boolean,
      default: false,
      required: true,
    },
    requiresAction: {
      type: Boolean,
      default: false,
      required: true,
    },
    sentiment: {
      type: String,
      enum: Object.values(EmailSentiment),
      default: EmailSentiment.NEUTRAL,
      required: true,
    },
    summary: {
      type: String,
      default: "",
      trim: true,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
    },
    suggestedAction: {
      type: String,
      default: "",
      trim: true,
    },
    signals: {
      type: [String],
      default: [],
    },
    provider: {
      type: String,
      enum: Object.values(ClassificationProvider),
      default: ClassificationProvider.GROQ,
      required: true,
    },
    model: {
      type: String,
      default: "",
      trim: true,
    },
    promptVersion: {
      type: String,
      default: "v1.0.0",
      trim: true,
    },
    status: {
      type: String,
      enum: Object.values(ClassificationStatus),
      default: ClassificationStatus.PENDING,
      required: true,
    },
    reviewRequired: {
      type: Boolean,
      default: false,
      required: true,
    },
    uncertain: {
      type: Boolean,
      default: false,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      required: true,
    },
    lastError: {
      type: String,
      trim: true,
    },
    classifiedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

emailClassificationSchema.index(
  { mailboxId: 1, providerMessageId: 1 },
  { unique: true }
);
emailClassificationSchema.index({ grantId: 1, providerMessageId: 1 });
emailClassificationSchema.index({
  mailboxId: 1,
  status: 1,
  category: 1,
  priority: 1,
  createdAt: -1,
});
emailClassificationSchema.index({
  mailboxId: 1,
  needsReply: 1,
  requiresAction: 1,
  reviewRequired: 1,
});

export const EmailClassificationModel: Model<IEmailClassification> =
  (models.EmailClassification as Model<IEmailClassification>) ||
  model<IEmailClassification>("EmailClassification", emailClassificationSchema);
