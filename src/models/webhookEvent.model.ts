import { Model, Schema, model, models } from "mongoose";
import {
  WebhookEventStatus,
  WebhookProvider,
} from "../constants/enums/webhook.enums";
import { IWebhookEvent } from "../types/model/webhook.types";

const webhookEventSchema = new Schema<IWebhookEvent>(
  {
    provider: {
      type: String,
      enum: Object.values(WebhookProvider),
      default: WebhookProvider.NYLAS,
      required: true,
    },
    providerEventKey: {
      type: String,
      required: true,
      trim: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
    },
    grantId: {
      type: String,
      trim: true,
    },
    payload: {
      type: Schema.Types.Mixed,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(WebhookEventStatus),
      default: WebhookEventStatus.RECEIVED,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    lastError: {
      type: String,
    },
    processedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

webhookEventSchema.index(
  { provider: 1, providerEventKey: 1 },
  { unique: true }
);
webhookEventSchema.index({ status: 1, createdAt: 1 });
webhookEventSchema.index({ grantId: 1, eventType: 1 });

export const WebhookEventModel: Model<IWebhookEvent> =
  (models.WebhookEvent as Model<IWebhookEvent>) ||
  model<IWebhookEvent>("WebhookEvent", webhookEventSchema);
