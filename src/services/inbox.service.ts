import { Types } from "mongoose";
import { env } from "../config/env";
import {
  GrantStatus,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import { DeliveryMode, EmailProvider } from "../constants/enums/sendJob.enums";
import { ReplyClassification } from "../constants/enums/webhook.enums";
import { InboundReplyModel } from "../models/inboundReply.model";
import { SentEmailModel } from "../models/sentEmail.model";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  inboundReplyRepository,
  InboundReplyRepository,
} from "../repositories/webhook.repository";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../utils/errors";
import { logger } from "../utils/logger";
import { listGrantMessages } from "./nylas/nylas-message.service";
import { sendNylasMessage } from "./nylas/nylasEmail.service";
import {
  confirmQuotaSent,
  releaseQuotaReservation,
  reserveDailyQuotaSlot,
} from "./quota/quota.service";
import { handleInboundMessageCreated } from "./webhook/webhook.service";

function escapeAndFormatHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  return escaped.replace(/\n/g, "<br/>");
}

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

    const cpIds = replies
      .map((r) => r.campaignProspectId)
      .filter((id): id is Types.ObjectId => Boolean(id));

    const manualReplies = cpIds.length
      ? await SentEmailModel.find({
          campaignProspectId: { $in: cpIds },
          inReplyToMessageId: { $exists: true },
        })
          .sort({ sentAt: 1 })
          .lean()
      : [];

    const sentByCp = new Map<string, typeof manualReplies>();
    for (const sent of manualReplies) {
      const key = String(sent.campaignProspectId);
      const list = sentByCp.get(key) || [];
      list.push(sent);
      sentByCp.set(key, list);
    }

    return replies.map((r) => ({
      ...r,
      id: String(r._id),
      sentReplies: r.campaignProspectId
        ? (sentByCp.get(String(r.campaignProspectId)) || []).map((s) => ({
            id: String(s._id),
            from: s.from,
            to: s.to,
            subject: s.subject,
            body: s.body,
            deliveryMode: s.deliveryMode,
            sentAt: s.sentAt,
          }))
        : [],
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

  async updateReplyClassification(
    userId: string,
    replyId: string,
    classification: string
  ) {
    if (!Types.ObjectId.isValid(replyId)) {
      throw new BadRequestError("Invalid replyId");
    }

    if (
      !Object.values(ReplyClassification).includes(
        classification as ReplyClassification
      )
    ) {
      throw new BadRequestError("Invalid classification value");
    }

    const mailboxes = await this.mailboxes.findIdsByUserId(userId);
    const mailboxIds = mailboxes.map((m) => m._id);

    const updated = await InboundReplyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(replyId),
        mailboxId: { $in: mailboxIds },
      },
      { $set: { classification: classification as ReplyClassification } },
      { new: true }
    ).lean();

    if (!updated) {
      throw new NotFoundError("Inbound reply not found");
    }

    return {
      id: String(updated._id),
      classification: updated.classification,
    };
  }

  async replyToInboundMessage(
    userId: string,
    replyId: string,
    input: { body: string; subject?: string }
  ) {
    if (!Types.ObjectId.isValid(replyId)) {
      throw new BadRequestError("Invalid replyId");
    }

    const bodyText = (input.body || "").trim();
    if (!bodyText) {
      throw new BadRequestError("Reply message body is required");
    }

    const mailboxes = await this.mailboxes.findIdsByUserId(userId);
    const mailboxIds = mailboxes.map((m) => m._id);
    const reply = await this.inboundReplies.findMatchedById(
      replyId,
      mailboxIds
    );

    if (!reply || !reply.campaignId || !reply.campaignProspectId || !reply.prospectId) {
      throw new NotFoundError("Matched campaign reply not found");
    }

    const mailbox = await this.mailboxes.findOwnedById(
      String(
        (reply.mailboxId as unknown as { _id?: Types.ObjectId })?._id ||
          reply.mailboxId
      ),
      userId
    );

    if (
      !mailbox ||
      mailbox.status !== MailboxStatus.CONNECTED ||
      mailbox.grantStatus !== GrantStatus.VALID
    ) {
      throw new ConflictError(
        "Connected and valid mailbox is required to send a reply",
        "MAILBOX_DISCONNECTED"
      );
    }

    const baseSubject = (input.subject || reply.subject || "Re: Your message").trim();
    const subject = /^re:/i.test(baseSubject)
      ? baseSubject
      : `Re: ${baseSubject}`;
    const bodyHtml = escapeAndFormatHtml(bodyText);

    if (env.dryRun) {
      const simulated = await SentEmailModel.create({
        userId: mailbox.userId,
        campaignId: reply.campaignId,
        campaignProspectId: reply.campaignProspectId,
        prospectId: reply.prospectId,
        mailboxId: mailbox._id,
        provider: EmailProvider.NYLAS,
        providerMessageId: `dryrun_reply_${Date.now()}`,
        providerThreadId: reply.providerThreadId,
        inReplyToMessageId: reply.providerMessageId,
        from: mailbox.emailAddressNormalized,
        to: reply.from,
        subject,
        body: bodyHtml,
        stepIndex: 0,
        attemptNumber: 1,
        deliveryMode: DeliveryMode.DRY_RUN,
        sentAt: new Date(),
      });

      logger.info("inbox.reply_simulated", {
        replyId,
        to: reply.from,
      });

      return { sentEmail: simulated, deliveryMode: DeliveryMode.DRY_RUN };
    }

    const quota = await reserveDailyQuotaSlot(
      mailbox._id,
      mailbox.dailySendLimit
    );
    if (!quota.reserved) {
      throw new ConflictError(
        "Daily mailbox send quota exhausted for today (UTC)",
        "QUOTA_EXHAUSTED"
      );
    }

    let sendResult;
    try {
      sendResult = await sendNylasMessage({
        grantId: mailbox.grantId,
        toEmail: reply.from,
        subject,
        bodyHtml,
        replyToMessageId: reply.providerMessageId,
      });
    } catch (err) {
      await releaseQuotaReservation(mailbox._id, quota.dateKey);
      throw err;
    }

    await confirmQuotaSent(mailbox._id, quota.dateKey);

    const sentEmail = await SentEmailModel.create({
      userId: mailbox.userId,
      campaignId: reply.campaignId,
      campaignProspectId: reply.campaignProspectId,
      prospectId: reply.prospectId,
      mailboxId: mailbox._id,
      provider: EmailProvider.NYLAS,
      providerMessageId: sendResult.providerMessageId,
      providerThreadId: sendResult.providerThreadId || reply.providerThreadId,
      inReplyToMessageId: reply.providerMessageId,
      from: sendResult.fromEmail || mailbox.emailAddressNormalized,
      to: reply.from,
      subject,
      body: bodyHtml,
      stepIndex: 0,
      attemptNumber: 1,
      deliveryMode: DeliveryMode.REAL,
      sentAt: new Date(),
    });

    logger.info("inbox.reply_sent", {
      replyId,
      providerMessageId: sendResult.providerMessageId,
      to: reply.from,
    });

    return { sentEmail, deliveryMode: DeliveryMode.REAL };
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
