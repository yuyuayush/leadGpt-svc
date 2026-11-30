import { Model, Schema, model, models } from "mongoose";
import { IMailboxDailyQuota } from "../types/model/sendJob.types";

const UTC_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const mailboxDailyQuotaSchema = new Schema<IMailboxDailyQuota>(
  {
    mailboxId: {
      type: Schema.Types.ObjectId,
      ref: "Mailbox",
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      match: [UTC_DATE_REGEX, "dateKey must be in YYYY-MM-DD UTC format"],
    },
    dailyLimit: {
      type: Number,
      required: true,
      min: 1,
      default: 20,
    },
    reservedCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    sentCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

mailboxDailyQuotaSchema.index({ mailboxId: 1, dateKey: 1 }, { unique: true });

export const MailboxDailyQuotaModel: Model<IMailboxDailyQuota> =
  (models.MailboxDailyQuota as Model<IMailboxDailyQuota>) ||
  model<IMailboxDailyQuota>("MailboxDailyQuota", mailboxDailyQuotaSchema);
