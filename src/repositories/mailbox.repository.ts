import { Types } from "mongoose";
import {
  GrantStatus,
  MailboxProvider,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import { MailboxModel } from "../models/mailbox.model";

export class MailboxRepository {
  async findById(mailboxId: string) {
    return MailboxModel.findById(mailboxId);
  }

  async findByGrantId(grantId: string) {
    return MailboxModel.findOne({ grantId });
  }

  async findByUserId(userId: string) {
    return MailboxModel.find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  async findIdsByUserId(userId: string) {
    return MailboxModel.find({ userId: new Types.ObjectId(userId) })
      .select("_id")
      .lean();
  }

  async findConnectedValidByUserId(userId: string) {
    return MailboxModel.find({
      userId: new Types.ObjectId(userId),
      status: MailboxStatus.CONNECTED,
      grantStatus: GrantStatus.VALID,
    }).lean();
  }

  async findOwnedById(mailboxId: string, userId: string) {
    return MailboxModel.findOne({
      _id: new Types.ObjectId(mailboxId),
      userId: new Types.ObjectId(userId),
    });
  }

  async upsertConnected(data: {
    userId: string;
    grantId: string;
    provider: MailboxProvider;
    emailAddress: string;
    emailAddressNormalized: string;
    name?: string;
    grantStatus: GrantStatus;
  }) {
    return MailboxModel.findOneAndUpdate(
      {
        userId: new Types.ObjectId(data.userId),
        emailAddressNormalized: data.emailAddressNormalized,
      },
      {
        $set: {
          grantId: data.grantId,
          provider: data.provider,
          emailAddress: data.emailAddress,
          emailAddressNormalized: data.emailAddressNormalized,
          name: data.name,
          status: MailboxStatus.CONNECTED,
          grantStatus: data.grantStatus,
          connectedAt: new Date(),
        },
        $unset: { disconnectedAt: 1 },
        $setOnInsert: {
          dailySendLimit: 20,
          dailySentCount: 0,
          quotaDate: new Date().toISOString().slice(0, 10),
        },
      },
      { new: true, upsert: true, runValidators: true }
    );
  }

  async markGrantInvalid(grantId: string) {
    return MailboxModel.updateOne(
      { grantId },
      {
        $set: {
          grantStatus: GrantStatus.INVALID,
          status: MailboxStatus.ERROR,
        },
      }
    );
  }
}

export const mailboxRepository = new MailboxRepository();
