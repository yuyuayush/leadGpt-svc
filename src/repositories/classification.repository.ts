import { Types } from "mongoose";
import {
  ClassificationProvider,
  ClassificationStatus,
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../constants/enums/classification.enums";
import { EmailClassificationModel } from "../models/emailClassification.model";
import {
  ClassificationFilterQuery,
  EmailClassificationResult,
  IEmailClassification,
} from "../types/classification.types";

const STALE_LOCK_MS = 2 * 60 * 1000;

export class ClassificationRepository {
  async findByMessage(
    mailboxId: Types.ObjectId,
    providerMessageId: string
  ): Promise<IEmailClassification | null> {
    return EmailClassificationModel.findOne({
      mailboxId,
      providerMessageId,
    }).lean();
  }

  async findByMessageForUserMailboxes(
    mailboxIds: Types.ObjectId[],
    providerMessageId: string
  ): Promise<IEmailClassification | null> {
    return EmailClassificationModel.findOne({
      mailboxId: { $in: mailboxIds },
      providerMessageId,
    }).lean();
  }

  async findByMailboxIds(query: ClassificationFilterQuery & { mailboxIds: Types.ObjectId[] }) {
    const filter: Record<string, unknown> = {
      mailboxId: { $in: query.mailboxIds },
    };

    if (query.mailboxId) filter.mailboxId = query.mailboxId;
    if (query.category) filter.category = query.category;
    if (query.priority) filter.priority = query.priority;
    if (typeof query.needsReply === "boolean") filter.needsReply = query.needsReply;
    if (typeof query.requiresAction === "boolean") {
      filter.requiresAction = query.requiresAction;
    }
    if (typeof query.reviewRequired === "boolean") {
      filter.reviewRequired = query.reviewRequired;
    }
    if (query.status) filter.status = query.status;

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      EmailClassificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      EmailClassificationModel.countDocuments(filter),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findByMailboxAndMessageIds(
    mailboxIds: Types.ObjectId[],
    providerMessageIds: string[]
  ): Promise<IEmailClassification[]> {
    if (mailboxIds.length === 0 || providerMessageIds.length === 0) return [];
    return EmailClassificationModel.find({
      mailboxId: { $in: mailboxIds },
      providerMessageId: { $in: providerMessageIds },
    }).lean();
  }

  /**
   * Atomically acquires a processing lock for (mailboxId, providerMessageId).
   * Returns:
   * - { acquired: true, doc } when this caller owns the lock and should run classification.
   * - { acquired: false, existing } when already completed or actively being processed by another worker.
   */
  async acquireProcessingLock(params: {
    userId?: Types.ObjectId;
    mailboxId: Types.ObjectId;
    grantId: string;
    providerMessageId: string;
    providerThreadId?: string;
    promptVersion: string;
    model: string;
    forceReclassify?: boolean;
  }): Promise<
    | { acquired: true; doc: IEmailClassification }
    | { acquired: false; existing: IEmailClassification | null }
  > {
    const staleThreshold = new Date(Date.now() - STALE_LOCK_MS);
    const baseFilter: Record<string, unknown> = {
      mailboxId: params.mailboxId,
      providerMessageId: params.providerMessageId,
    };

    const existing = await EmailClassificationModel.findOne(baseFilter).lean();
    if (existing) {
      if (
        existing.status === ClassificationStatus.COMPLETED &&
        !params.forceReclassify
      ) {
        return { acquired: false, existing };
      }

      const eligibleStatuses = params.forceReclassify
        ? [
            ClassificationStatus.PENDING,
            ClassificationStatus.FAILED,
            ClassificationStatus.COMPLETED,
          ]
        : [ClassificationStatus.PENDING, ClassificationStatus.FAILED];

      const claimed = await EmailClassificationModel.findOneAndUpdate(
        {
          _id: existing._id,
          $or: [
            { status: { $in: eligibleStatuses } },
            {
              status: ClassificationStatus.PROCESSING,
              updatedAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            status: ClassificationStatus.PROCESSING,
            grantId: params.grantId,
            providerThreadId: params.providerThreadId,
            promptVersion: params.promptVersion,
            model: params.model,
            lastError: undefined,
          },
          $inc: { attempts: 1 },
        },
        { new: true }
      ).lean();

      if (!claimed) {
        return { acquired: false, existing };
      }
      return { acquired: true, doc: claimed };
    }

    try {
      const created = await EmailClassificationModel.create({
        ...(params.userId ? { userId: params.userId } : {}),
        mailboxId: params.mailboxId,
        grantId: params.grantId,
        providerMessageId: params.providerMessageId,
        providerThreadId: params.providerThreadId,
        category: EmailClassificationCategory.OTHER,
        confidence: 0,
        priority: EmailPriority.LOW,
        needsReply: false,
        requiresAction: false,
        sentiment: EmailSentiment.NEUTRAL,
        summary: "",
        reason: "",
        suggestedAction: "",
        signals: [],
        provider: ClassificationProvider.GROQ,
        model: params.model,
        promptVersion: params.promptVersion,
        status: ClassificationStatus.PROCESSING,
        reviewRequired: false,
        uncertain: false,
        attempts: 1,
      });
      return { acquired: true, doc: created.toObject() };
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: number }).code === 11000
      ) {
        const raced = await EmailClassificationModel.findOne(baseFilter).lean();
        return { acquired: false, existing: raced };
      }
      throw err;
    }
  }

  async markCompleted(params: {
    mailboxId: Types.ObjectId;
    providerMessageId: string;
    result: EmailClassificationResult;
    provider: ClassificationProvider;
    model: string;
    promptVersion: string;
    reviewRequired: boolean;
    uncertain: boolean;
  }): Promise<IEmailClassification | null> {
    return EmailClassificationModel.findOneAndUpdate(
      {
        mailboxId: params.mailboxId,
        providerMessageId: params.providerMessageId,
      },
      {
        $set: {
          category: params.result.category,
          confidence: params.result.confidence,
          priority: params.result.priority,
          needsReply: params.result.needsReply,
          requiresAction: params.result.requiresAction,
          sentiment: params.result.sentiment,
          summary: params.result.summary,
          reason: params.result.reason,
          suggestedAction: params.result.suggestedAction,
          signals: params.result.signals,
          provider: params.provider,
          model: params.model,
          promptVersion: params.promptVersion,
          status: ClassificationStatus.COMPLETED,
          reviewRequired: params.reviewRequired,
          uncertain: params.uncertain,
          classifiedAt: new Date(),
          lastError: undefined,
        },
      },
      { new: true }
    ).lean();
  }

  async markFailed(params: {
    mailboxId: Types.ObjectId;
    providerMessageId: string;
    errorMessage: string;
  }): Promise<void> {
    await EmailClassificationModel.updateOne(
      {
        mailboxId: params.mailboxId,
        providerMessageId: params.providerMessageId,
      },
      {
        $set: {
          status: ClassificationStatus.FAILED,
          lastError: params.errorMessage.slice(0, 300),
        },
      }
    );
  }

  async manualOverride(params: {
    mailboxId: Types.ObjectId;
    providerMessageId: string;
    category: EmailClassificationCategory;
    priority?: EmailPriority;
    needsReply?: boolean;
    requiresAction?: boolean;
    reason?: string;
  }): Promise<IEmailClassification | null> {
    const updateFields: Record<string, unknown> = {
      category: params.category,
      provider: ClassificationProvider.MANUAL,
      status: ClassificationStatus.COMPLETED,
      reviewRequired: false,
      uncertain: false,
      classifiedAt: new Date(),
    };
    if (params.priority) updateFields.priority = params.priority;
    if (typeof params.needsReply === "boolean") {
      updateFields.needsReply = params.needsReply;
    }
    if (typeof params.requiresAction === "boolean") {
      updateFields.requiresAction = params.requiresAction;
    }
    if (params.reason) updateFields.reason = params.reason.trim();

    return EmailClassificationModel.findOneAndUpdate(
      {
        mailboxId: params.mailboxId,
        providerMessageId: params.providerMessageId,
      },
      { $set: updateFields },
      { new: true }
    ).lean();
  }
}

export const classificationRepository = new ClassificationRepository();
