import { Model, Schema, model, models } from "mongoose";
import {
  GrantStatus,
  MailboxProvider,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import { IMailbox } from "../types/model/mailbox.types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UTC_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function getTodayUtcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Mailbox stores Nylas OAuth-connected sender accounts.
 *
 * UTC Day-Boundary Quota Strategy:
 * - `quotaDate` records the active quota window as a UTC date string (`YYYY-MM-DD`).
 * - Before sending, the sending service compares `quotaDate` against `new Date().toISOString().slice(0, 10)`.
 * - If the UTC date has rolled over, `dailySentCount` is atomically reset to `0` and `quotaDate` is updated
 *   to the new UTC date before checking `dailySentCount < dailySendLimit`.
 * - Global Nylas API keys and raw OAuth access tokens/secrets are never persisted in this collection.
 */
const mailboxSchema = new Schema<IMailbox>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    provider: {
      type: String,
      enum: Object.values(MailboxProvider),
      required: true,
    },
    grantId: {
      type: String,
      required: true,
      trim: true,
    },
    emailAddress: {
      type: String,
      required: true,
      trim: true,
      match: [EMAIL_REGEX, "Invalid mailbox email address format"],
    },
    emailAddressNormalized: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Invalid normalized mailbox email address format"],
    },
    name: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: Object.values(MailboxStatus),
      default: MailboxStatus.CONNECTED,
      required: true,
    },
    grantStatus: {
      type: String,
      enum: Object.values(GrantStatus),
      default: GrantStatus.VALID,
      required: true,
    },
    connectedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    disconnectedAt: {
      type: Date,
    },
    dailySendLimit: {
      type: Number,
      default: 20,
      min: 1,
      required: true,
    },
    dailySentCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    quotaDate: {
      type: String,
      default: getTodayUtcDateString,
      match: [UTC_DATE_REGEX, "quotaDate must be in YYYY-MM-DD UTC format"],
      required: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

mailboxSchema.pre("validate", function normalizeMailboxEmail() {
  if (
    this.emailAddress &&
    (!this.emailAddressNormalized || this.isModified("emailAddress"))
  ) {
    this.emailAddressNormalized = this.emailAddress.trim().toLowerCase();
  }
});

mailboxSchema.index({ grantId: 1 }, { unique: true });
mailboxSchema.index(
  { userId: 1, emailAddressNormalized: 1 },
  { unique: true }
);
mailboxSchema.index({ userId: 1, status: 1 });

export const MailboxModel: Model<IMailbox> =
  (models.Mailbox as Model<IMailbox>) ||
  model<IMailbox>("Mailbox", mailboxSchema);
