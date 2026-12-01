import { Types } from "mongoose";
import {
  GrantStatus,
  MailboxProvider,
  MailboxStatus,
} from "../../constants/enums/mailbox.enums";

export interface IMailbox {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  provider: MailboxProvider;
  grantId: string;
  emailAddress: string;
  emailAddressNormalized: string;
  name?: string;
  status: MailboxStatus;
  grantStatus: GrantStatus;
  connectedAt: Date;
  disconnectedAt?: Date;
  dailySendLimit: number;
  dailySentCount: number;
  /** UTC date string in YYYY-MM-DD format used for daily quota resets. */
  quotaDate: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertMailboxInput {
  userId: string;
  grantId: string;
  emailAddress: string;
  name?: string;
  provider: MailboxProvider;
  grantStatus: GrantStatus;
}
