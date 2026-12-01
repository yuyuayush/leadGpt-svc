import { Types } from "mongoose";
import {
  InboundMatchStatus,
  ReplyClassification,
} from "../constants/enums/webhook.enums";
import { InboundReplyModel } from "../models/inboundReply.model";
import { WebhookEventModel } from "../models/webhookEvent.model";

export class InboundReplyRepository {

  async findMatchedByMailboxes(
    mailboxIds: Types.ObjectId[],
    classification?: ReplyClassification
  ) {
    const filter: Record<string, unknown> = {
      mailboxId: { $in: mailboxIds },
      matchStatus: InboundMatchStatus.MATCHED,
      campaignId: { $ne: null },
    };
    if (classification) {
      filter.classification = classification;
    }

    return await InboundReplyModel.find(filter)
      .populate("mailboxId", "emailAddress provider")
      .populate("campaignId", "name")
      .populate("prospectId", "firstName lastName email company")
      .sort({ receivedAt: -1 })
      .limit(100)
      .lean();
  
  }

  async findMatchedById(replyId: string, mailboxIds: Types.ObjectId[]) {
    return InboundReplyModel.findOne({
      _id: new Types.ObjectId(replyId),
      mailboxId: { $in: mailboxIds },
      matchStatus: InboundMatchStatus.MATCHED,
    })
      .populate("mailboxId", "emailAddress provider")
      .populate("campaignId", "name")
      .populate("prospectId", "firstName lastName email company")
      .lean();
  }

  async countMatched(
    mailboxIds: Types.ObjectId[],
    classification?: ReplyClassification
  ) {
    return InboundReplyModel.countDocuments({
      mailboxId: { $in: mailboxIds },
      matchStatus: InboundMatchStatus.MATCHED,
      ...(classification ? { classification } : {}),
    });
  }

  async findRecentMatched(mailboxIds: Types.ObjectId[], limit = 5) {
    return InboundReplyModel.find({
      mailboxId: { $in: mailboxIds },
      matchStatus: InboundMatchStatus.MATCHED,
    })
      .populate("campaignId", "name")
      .sort({ receivedAt: -1 })
      .limit(limit)
      .lean();
  }
}

export class WebhookEventRepository {
  async findById(id: string) {
    return WebhookEventModel.findById(id);
  }
}

export const inboundReplyRepository = new InboundReplyRepository();
export const webhookEventRepository = new WebhookEventRepository();
