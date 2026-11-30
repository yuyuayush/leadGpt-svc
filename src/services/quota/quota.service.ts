import { Types } from "mongoose";
import { MailboxModel } from "../../models/mailbox.model";
import { MailboxDailyQuotaModel } from "../../models/mailboxDailyQuota.model";
import { getUtcDateKey } from "../../utils/date";

export async function reserveDailyQuotaSlot(
  mailboxId: Types.ObjectId | string,
  dailyLimit: number,
  now = new Date()
): Promise<{ reserved: boolean; dateKey: string }> {
  const mId =
    typeof mailboxId === "string" ? new Types.ObjectId(mailboxId) : mailboxId;
  const dateKey = getUtcDateKey(now);

  // Ensure the daily quota document exists for this mailbox + UTC date
  await MailboxDailyQuotaModel.updateOne(
    { mailboxId: mId, dateKey },
    {
      $setOnInsert: {
        mailboxId: mId,
        dateKey,
        dailyLimit,
        reservedCount: 0,
        sentCount: 0,
      },
    },
    { upsert: true }
  );

  // Atomically reserve a slot only if (reservedCount + sentCount) < dailyLimit
  const updated = await MailboxDailyQuotaModel.findOneAndUpdate(
    {
      mailboxId: mId,
      dateKey,
      $expr: {
        $lt: [{ $add: ["$reservedCount", "$sentCount"] }, "$dailyLimit"],
      },
    },
    {
      $inc: { reservedCount: 1 },
    },
    { new: true }
  );

  return {
    reserved: Boolean(updated),
    dateKey,
  };
}

export async function confirmQuotaSent(
  mailboxId: Types.ObjectId | string,
  dateKey: string
): Promise<void> {
  const mId =
    typeof mailboxId === "string" ? new Types.ObjectId(mailboxId) : mailboxId;

  const quota = await MailboxDailyQuotaModel.findOneAndUpdate(
    {
      mailboxId: mId,
      dateKey,
      reservedCount: { $gt: 0 },
    },
    {
      $inc: { reservedCount: -1, sentCount: 1 },
    },
    { new: true }
  );

  if (quota) {
    await MailboxModel.updateOne(
      { _id: mId },
      {
        $set: {
          dailySentCount: quota.sentCount,
          quotaDate: dateKey,
        },
      }
    );
  }
}

export async function releaseQuotaReservation(
  mailboxId: Types.ObjectId | string,
  dateKey: string
): Promise<void> {
  const mId =
    typeof mailboxId === "string" ? new Types.ObjectId(mailboxId) : mailboxId;

  await MailboxDailyQuotaModel.updateOne(
    {
      mailboxId: mId,
      dateKey,
      reservedCount: { $gt: 0 },
    },
    {
      $inc: { reservedCount: -1 },
    }
  );
}
