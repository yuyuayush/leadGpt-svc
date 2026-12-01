import { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import {
  ClassificationStatus,
  EmailClassificationCategory,
  EmailPriority,
} from "../constants/enums/classification.enums";
import { InboundReplyModel } from "../models/inboundReply.model";
import {
  classificationRepository,
  ClassificationRepository,
} from "../repositories/classification.repository";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  classificationOrchestrator,
  ClassificationOrchestrator,
  mapCategoryToReplyClassification,
} from "../services/classification/classification-orchestrator.service";
import { fetchNylasMessage } from "../services/nylas/nylasEmail.service";
import { IEmailClassification } from "../types/classification.types";
import {
  BadRequestError,
  NotFoundError,
  UnauthorizedError,
} from "../utils/errors";

function sanitizeClassificationForResponse(doc: IEmailClassification) {
  return {
    id: String(doc._id),
    mailboxId: String(doc.mailboxId),
    providerMessageId: doc.providerMessageId,
    providerThreadId: doc.providerThreadId,
    category: doc.category,
    confidence: doc.confidence,
    priority: doc.priority,
    needsReply: doc.needsReply,
    requiresAction: doc.requiresAction,
    sentiment: doc.sentiment,
    summary: doc.summary,
    reason: doc.reason,
    suggestedAction: doc.suggestedAction,
    signals: doc.signals,
    provider: doc.provider,
    model: doc.model,
    promptVersion: doc.promptVersion,
    status: doc.status,
    reviewRequired: doc.reviewRequired,
    uncertain: doc.uncertain,
    classifiedAt: doc.classifiedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class ClassificationController {
  constructor(
    private readonly repository: ClassificationRepository = classificationRepository,
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly orchestrator: ClassificationOrchestrator = classificationOrchestrator
  ) {}

  listByMailbox = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();

      const userMailboxes = await this.mailboxes.findIdsByUserId(req.user.id);
      const mailboxIds = userMailboxes.map((m) => m._id);

      let filterMailboxId: Types.ObjectId | undefined;
      if (typeof req.query.mailboxId === "string" && req.query.mailboxId) {
        if (!Types.ObjectId.isValid(req.query.mailboxId)) {
          throw new BadRequestError("Invalid mailboxId");
        }
        const ownsMailbox = mailboxIds.some(
          (id) => String(id) === req.query.mailboxId
        );
        if (!ownsMailbox) {
          throw new NotFoundError("Mailbox not found");
        }
        filterMailboxId = new Types.ObjectId(req.query.mailboxId);
      }

      const category =
        typeof req.query.category === "string" &&
        Object.values(EmailClassificationCategory).includes(
          req.query.category as EmailClassificationCategory
        )
          ? (req.query.category as EmailClassificationCategory)
          : undefined;

      const priority =
        typeof req.query.priority === "string" &&
        Object.values(EmailPriority).includes(
          req.query.priority as EmailPriority
        )
          ? (req.query.priority as EmailPriority)
          : undefined;

      const status =
        typeof req.query.status === "string" &&
        Object.values(ClassificationStatus).includes(
          req.query.status as ClassificationStatus
        )
          ? (req.query.status as ClassificationStatus)
          : undefined;

      const parseBool = (val: unknown): boolean | undefined => {
        if (val === "true") return true;
        if (val === "false") return false;
        return undefined;
      };

      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const result = await this.repository.findByMailboxIds({
        mailboxIds,
        mailboxId: filterMailboxId,
        category,
        priority,
        status,
        needsReply: parseBool(req.query.needsReply),
        requiresAction: parseBool(req.query.requiresAction),
        reviewRequired: parseBool(req.query.reviewRequired),
        page: Number.isFinite(page) ? page : 1,
        limit: Number.isFinite(limit) ? limit : 20,
      });

      res.status(200).json({
        classifications: result.items.map(sanitizeClassificationForResponse),
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  };

  getByMessageId = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const messageId = String(req.params.messageId || "").trim();
      if (!messageId) throw new BadRequestError("messageId is required");

      const userMailboxes = await this.mailboxes.findIdsByUserId(req.user.id);
      const mailboxIds = userMailboxes.map((m) => m._id);

      const record = await this.repository.findByMessageForUserMailboxes(
        mailboxIds,
        messageId
      );
      if (!record) {
        throw new NotFoundError("Classification not found for message");
      }

      res.status(200).json({
        classification: sanitizeClassificationForResponse(record),
      });
    } catch (err) {
      next(err);
    }
  };

  reclassifyMessage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const messageId = String(req.params.messageId || "").trim();
      if (!messageId) throw new BadRequestError("messageId is required");

      const userMailboxes = await this.mailboxes.findIdsByUserId(req.user.id);
      const mailboxIds = userMailboxes.map((m) => m._id);

      const existing = await this.repository.findByMessageForUserMailboxes(
        mailboxIds,
        messageId
      );
      if (!existing) {
        throw new NotFoundError("Classification not found for message");
      }

      const detail = await fetchNylasMessage(existing.grantId, messageId);
      if (!detail) {
        throw new NotFoundError("Message could not be fetched from provider");
      }

      const outcome = await this.orchestrator.classifyInboundNylasMessage({
        mailboxId: existing.mailboxId,
        grantId: existing.grantId,
        detail,
        forceReclassify: true,
      });

      if (outcome.record) {
        await InboundReplyModel.updateOne(
          {
            mailboxId: existing.mailboxId,
            providerMessageId: messageId,
          },
          { $set: { classification: outcome.replyClassification } }
        );
      }

      res.status(200).json({
        classification: outcome.record
          ? sanitizeClassificationForResponse(outcome.record)
          : null,
      });
    } catch (err) {
      next(err);
    }
  };

  updateManualClassification = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const messageId = String(req.params.messageId || "").trim();
      if (!messageId) throw new BadRequestError("messageId is required");

      const { category, priority, needsReply, requiresAction, reason } =
        (req.body ?? {}) as Record<string, unknown>;

      if (
        typeof category !== "string" ||
        !Object.values(EmailClassificationCategory).includes(
          category as EmailClassificationCategory
        )
      ) {
        throw new BadRequestError("Valid classification category is required");
      }

      if (
        priority !== undefined &&
        (typeof priority !== "string" ||
          !Object.values(EmailPriority).includes(priority as EmailPriority))
      ) {
        throw new BadRequestError("Invalid priority value");
      }

      const userMailboxes = await this.mailboxes.findIdsByUserId(req.user.id);
      const mailboxIds = userMailboxes.map((m) => m._id);

      const existing = await this.repository.findByMessageForUserMailboxes(
        mailboxIds,
        messageId
      );
      if (!existing) {
        throw new NotFoundError("Classification not found for message");
      }

      const updated = await this.repository.manualOverride({
        mailboxId: existing.mailboxId,
        providerMessageId: messageId,
        category: category as EmailClassificationCategory,
        priority: priority as EmailPriority | undefined,
        needsReply: typeof needsReply === "boolean" ? needsReply : undefined,
        requiresAction:
          typeof requiresAction === "boolean" ? requiresAction : undefined,
        reason: typeof reason === "string" ? reason : undefined,
      });

      if (updated) {
        await InboundReplyModel.updateOne(
          {
            mailboxId: existing.mailboxId,
            providerMessageId: messageId,
          },
          {
            $set: {
              classification: mapCategoryToReplyClassification(updated.category),
            },
          }
        );
      }

      res.status(200).json({
        classification: updated
          ? sanitizeClassificationForResponse(updated)
          : null,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const classificationController = new ClassificationController();
