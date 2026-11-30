import { Types } from "mongoose";
import { DeliveryMode, SendJobStatus } from "../constants/enums/sendJob.enums";
import { SendJobModel } from "../models/sendJob.model";
import { SentEmailModel } from "../models/sentEmail.model";

export class SendJobRepository {
  async findById(id: string) {
    return SendJobModel.findById(id);
  }

  async findByIdempotencyKey(idempotencyKey: string) {
    return SendJobModel.findOne({ idempotencyKey });
  }

  async findByCampaignIds(
    campaignIds: Types.ObjectId[],
    status?: SendJobStatus
  ) {
    const filter: Record<string, unknown> = {
      campaignId: { $in: campaignIds },
    };
    if (status) {
      filter.status = status;
    }
    return SendJobModel.find(filter)
      .populate("campaignId", "name")
      .populate("prospectId", "email firstName lastName")
      .populate("mailboxId", "emailAddress")
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
  }

  async countFailedByCampaignIds(campaignIds: Types.ObjectId[]) {
    return SendJobModel.countDocuments({
      campaignId: { $in: campaignIds },
      status: { $in: [SendJobStatus.FAILED, SendJobStatus.DEAD_LETTER] },
    });
  }
}

export class SentEmailRepository {
  async findMatchByThread(mailboxId: Types.ObjectId, threadId: string) {
    return SentEmailModel.findOne({
      mailboxId,
      providerThreadId: threadId,
    }).sort({ sentAt: -1 });
  }

  async findMatchByRecipient(mailboxId: Types.ObjectId, toEmail: string) {
    return SentEmailModel.findOne({
      mailboxId,
      to: toEmail,
    }).sort({ sentAt: -1 });
  }

  async countByCampaignIdsAndMode(
    campaignIds: Types.ObjectId[],
    deliveryMode: DeliveryMode
  ) {
    return SentEmailModel.countDocuments({
      campaignId: { $in: campaignIds },
      deliveryMode,
    });
  }

  async aggregateDailyRealSends(campaignIds: Types.ObjectId[], since: Date) {
    return SentEmailModel.aggregate([
      {
        $match: {
          campaignId: { $in: campaignIds },
          deliveryMode: DeliveryMode.REAL,
          sentAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$sentAt" },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
  }
}

export const sendJobRepository = new SendJobRepository();
export const sentEmailRepository = new SentEmailRepository();
