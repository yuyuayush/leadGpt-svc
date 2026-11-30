import { Types } from "mongoose";
import { ReplyClassification } from "../constants/enums/webhook.enums";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  inboundReplyRepository,
  InboundReplyRepository,
} from "../repositories/webhook.repository";
import { BadRequestError, NotFoundError } from "../utils/errors";
import { listGrantMessages } from "./nylas/nylas-message.service";
import { handleInboundMessageCreated } from "./webhook/webhook.service";

export class InboxService {
  constructor(
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly inboundReplies: InboundReplyRepository = inboundReplyRepository
  ) {}

  async listInboxReplies(userId: string, classification?: string) {
    const mailboxes = await this.mailboxes.findIdsByUserId(userId);
    const mailboxIds = mailboxes.map((m) => m._id);

    const validClassification =
      classification &&
      Object.values(ReplyClassification).includes(
        classification as ReplyClassification
      )
        ? (classification as ReplyClassification)
        : undefined;

    const replies = await this.inboundReplies.findMatchedByMailboxes(
      mailboxIds,
      validClassification
    );

    return replies.map((r) => ({
      ...r,
      id: String(r._id),
    }));
  }

  async getInboxReplyById(userId: string, replyId: string) {
    if (!Types.ObjectId.isValid(replyId)) {
      throw new BadRequestError("Invalid replyId");
    }

    const mailboxes = await this.mailboxes.findIdsByUserId(userId);
    const mailboxIds = mailboxes.map((m) => m._id);

    const reply = await this.inboundReplies.findMatchedById(
      replyId,
      mailboxIds
    );
    if (!reply) {
      throw new NotFoundError("Inbound reply not found");
    }

    return {
      ...reply,
      id: String(reply._id),
    };
  }

  async syncRepliesFromNylas(userId: string): Promise<{
    checkedMailboxes: number;
    syncedMessages: number;
  }> {
    const mailboxes = await this.mailboxes.findConnectedValidByUserId(userId);

    let syncedMessages = 0;
    for (const mb of mailboxes) {
      const { messages } = await listGrantMessages(mb.grantId, { limit: 25 });
      for (const msg of messages) {
        await handleInboundMessageCreated(mb.grantId, {
          id: msg.id,
          grant_id: mb.grantId,
          thread_id: msg.thread_id,
          subject: msg.subject,
          body: msg.body,
          snippet: msg.snippet,
          from: msg.from,
          to: msg.to,
          date: msg.date,
        });
        syncedMessages += 1;
      }
    }

    return {
      checkedMailboxes: mailboxes.length,
      syncedMessages,
    };
  }
}

export const inboxService = new InboxService();
