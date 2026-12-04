import crypto from "crypto";
import { env } from "../../config/env";
import {
  CampaignProspectStatus,
  StopReason,
} from "../../constants/enums/campaign.enums";
import {
  GrantStatus,
  MailboxStatus,
} from "../../constants/enums/mailbox.enums";
import {
  InboundMatchStatus,
  ReplyClassification,
  WebhookEventStatus,
  WebhookProvider,
} from "../../constants/enums/webhook.enums";
import { CampaignProspectModel } from "../../models/campaignProspect.model";
import { InboundReplyModel } from "../../models/inboundReply.model";
import { MailboxModel } from "../../models/mailbox.model";
import { ProspectModel } from "../../models/prospect.model";
import { SentEmailModel } from "../../models/sentEmail.model";
import { WebhookEventModel } from "../../models/webhookEvent.model";
import { cancelRemainingSendJobsForProspect } from "../../queues/email/email.producer";
import { buildWebhookBullmqJobId } from "../../queues/queue.constants";
import { webhookQueue } from "../../queues/webhook/webhook.queue";
import { NylasWebhookPayload } from "../../types/nylas.types";
import { logger } from "../../utils/logger";
import { classificationOrchestrator } from "../classification/classification-orchestrator.service";
import { fetchNylasMessage } from "../nylas/nylasEmail.service";

export function verifyNylasSignature(
  rawBody: Buffer,
  signatureHeader?: string,
  secret = env.nylasWebhookSecret
): boolean {
  if (!secret || !signatureHeader) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const sigBuf = Buffer.from(signatureHeader.trim().toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf8");

  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export function extractWebhookEventKey(payload: NylasWebhookPayload): string {
  if (payload.id && typeof payload.id === "string") {
    return payload.id;
  }
  const objectId = payload.data?.object?.id || "unknown";
  const eventType = payload.type || "unknown";
  const time = payload.time || 0;
  return `${eventType}:${objectId}:${time}`;
}

export async function ingestNylasWebhook(payload: NylasWebhookPayload): Promise<{
  webhookEventId: string;
  duplicate: boolean;
}> {
  const providerEventKey = extractWebhookEventKey(payload);
  const eventType = payload.type || "unknown";
  const grantId = payload.data?.object?.grant_id;

  let eventDoc;
  try {
    eventDoc = await WebhookEventModel.create({
      provider: WebhookProvider.NYLAS,
      providerEventKey,
      eventType,
      grantId,
      payload,
      status: WebhookEventStatus.RECEIVED,
      attempts: 0,
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      logger.info("webhook.duplicate_ignored", { providerEventKey, eventType });
      return { webhookEventId: providerEventKey, duplicate: true };
    }
    throw err;
  }

  const webhookEventId = String(eventDoc._id);
  await webhookQueue.add(
    "process-nylas-webhook",
    { webhookEventId },
    { jobId: buildWebhookBullmqJobId(webhookEventId) }
  );

  logger.info("webhook.ingested", { webhookEventId, eventType, grantId });
  return { webhookEventId, duplicate: false };
}

export async function processWebhookEvent(webhookEventId: string): Promise<void> {
  const eventDoc = await WebhookEventModel.findById(webhookEventId);
  if (!eventDoc || eventDoc.status === WebhookEventStatus.PROCESSED) {
    return;
  }

  eventDoc.status = WebhookEventStatus.PROCESSING;
  eventDoc.attempts += 1;
  await eventDoc.save();

  try {
    const payload = eventDoc.payload as unknown as NylasWebhookPayload;
    const eventType = eventDoc.eventType;
    const obj = payload.data?.object;

    if (eventType === "grant.expired" && eventDoc.grantId) {
      await MailboxModel.updateOne(
        { grantId: eventDoc.grantId },
        {
          $set: {
            grantStatus: GrantStatus.INVALID,
            status: MailboxStatus.ERROR,
          },
        }
      );
    } else if (eventType === "message.created" && obj?.id) {
      let resolvedGrantId = obj.grant_id;
      if (!resolvedGrantId && obj.to?.[0]?.email) {
        const toNormalized = obj.to[0].email.trim().toLowerCase();
        const mb = await MailboxModel.findOne({
          emailAddressNormalized: toNormalized,
        })
          .select("grantId")
          .lean();
        resolvedGrantId = mb?.grantId;
      }
      if (resolvedGrantId) {
        await handleInboundMessageCreated(resolvedGrantId, obj);
      } else {
        logger.warn("webhook.missing_grant_and_mailbox", {
          messageId: obj.id,
        });
      }
    }

    eventDoc.status = WebhookEventStatus.PROCESSED;
    eventDoc.processedAt = new Date();
    await eventDoc.save();
  } catch (err) {
    eventDoc.status = WebhookEventStatus.FAILED;
    eventDoc.lastError =
      err instanceof Error ? err.message : "Webhook processing failed";
    await eventDoc.save();
    throw err;
  }
}

export async function handleInboundMessageCreated(
  grantId: string,
  rawObj: NonNullable<NonNullable<NylasWebhookPayload["data"]>["object"]>
): Promise<void> {

  const mailbox = await MailboxModel.findOne({ grantId });

  if (!mailbox) {
    logger.warn("webhook.unknown_grant", { grantId });
    return;
  }

  const messageId = rawObj.id!;
  let detail = rawObj;

  if (!detail.body && !detail.snippet) {
    try {
      const fetched = await fetchNylasMessage(grantId, messageId);
      if (fetched) {
        detail = { ...detail, ...fetched };
      }
    } catch (err) {
      logger.warn("webhook.fetch_message_failed", {
        grantId,
        messageId,
        message: err instanceof Error ? err.message : "Fetch failed",
      });
    }
  }

  const fromEmail = (detail.from?.[0]?.email || "").trim().toLowerCase();
  const toEmail = (
    detail.to?.[0]?.email || mailbox.emailAddressNormalized
  )
    .trim()
    .toLowerCase();

  // Ignore messages sent by the mailbox itself
  if (!fromEmail || fromEmail === mailbox.emailAddressNormalized) {
    return;
  }

  const bodyText = (detail.body || detail.snippet || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const subject = detail.subject || "";
  const threadId = detail.thread_id;

  // Match against SentEmail by strong identifiers:
  // 1) Same mailbox + providerThreadId
  // 2) Same mailbox + recipient email matching sender
  let matchedByThread = false;
  let matchedSentEmail = threadId
    ? await SentEmailModel.findOne({
      mailboxId: mailbox._id,
      providerThreadId: threadId,
    }).sort({ sentAt: -1 })
    : null;

  if (matchedSentEmail) {
    matchedByThread = true;
  } else {
    matchedSentEmail = await SentEmailModel.findOne({
      mailboxId: mailbox._id,
      to: fromEmail,
    }).sort({ sentAt: -1 });
  }

  let matchStatus = InboundMatchStatus.UNMATCHED;
  let campaignId = matchedSentEmail?.campaignId;
  let campaignProspectId = matchedSentEmail?.campaignProspectId;
  let prospectId = matchedSentEmail?.prospectId;

  if (matchedSentEmail && campaignProspectId) {
    const prospect = await ProspectModel.findById(prospectId);
    if (
      prospect &&
      (matchedByThread || prospect.emailNormalized === fromEmail)
    ) {
      matchStatus = InboundMatchStatus.MATCHED;

      // IMPORTANT: Stop sequence BEFORE classification
      const cp = await CampaignProspectModel.findOneAndUpdate(
        {
          _id: campaignProspectId,
          status: {
            $in: [
              CampaignProspectStatus.ENROLLED,
              CampaignProspectStatus.ACTIVE,
              CampaignProspectStatus.COMPLETED,
            ],
          },
        },
        {
          $set: {
            status: CampaignProspectStatus.REPLIED,
            repliedAt: new Date(),
            stoppedAt: new Date(),
            stopReason: StopReason.PROSPECT_REPLY,
          },
        },
        { new: true }
      );

      if (cp) {
        await cancelRemainingSendJobsForProspect(cp._id);
      }
    } else {
      campaignId = undefined;
      campaignProspectId = undefined;
      prospectId = undefined;
    }
  }

  // Classify reply independently via Groq AI + rules fallback; fallback to OTHER on failure
  let classification = ReplyClassification.OTHER;
  try {
    const outcome = await classificationOrchestrator.classifyInboundNylasMessage({
      userId: mailbox.userId,
      mailboxId: mailbox._id,
      grantId,
      detail: { ...detail, id: messageId },
      fallbackToEmail: toEmail,
    });
    classification = outcome.replyClassification;
  } catch (err) {
    logger.warn("webhook.classification_failed", {
      messageId,
      message: err instanceof Error ? err.message : "Classification failed",
    });
  }

  try {
    await InboundReplyModel.create({
      userId: mailbox.userId,
      mailboxId: mailbox._id,
      campaignId,
      campaignProspectId,
      prospectId,
      providerMessageId: messageId,
      providerThreadId: threadId,
      from: fromEmail,
      to: toEmail,
      subject,
      bodyText,
      classification,
      matchStatus,
      receivedAt: detail.date ? new Date(detail.date * 1000) : new Date(),
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      logger.info("webhook.duplicate_inbound_reply_ignored", {
        mailboxId: String(mailbox._id),
        messageId,
      });
      return;
    }
    throw err;
  }
}
