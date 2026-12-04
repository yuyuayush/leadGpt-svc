import { Types } from "mongoose";
import { env } from "../../config/env";
import { EmailClassificationCategory } from "../../constants/enums/classification.enums";
import { ReplyClassification } from "../../constants/enums/webhook.enums";
import {
  classificationRepository,
  ClassificationRepository,
} from "../../repositories/classification.repository";
import {
  EmailClassificationInput,
  IEmailClassification,
} from "../../types/classification.types";
import { NylasMessageDetail } from "../../types/nylas.types";
import { logger } from "../../utils/logger";
import { CLASSIFICATION_PROMPT_VERSION } from "./classification.prompt";
import {
  emailClassificationService,
  EmailClassificationService,
} from "./email-classification.service";
import { normalizeNylasMessageForClassification } from "./email-normalizer";

export function mapCategoryToReplyClassification(
  category: EmailClassificationCategory
): ReplyClassification {
  switch (category) {
    case EmailClassificationCategory.INTERESTED:
    case EmailClassificationCategory.MEETING_REQUEST:
      return ReplyClassification.INTERESTED;
    case EmailClassificationCategory.NOT_INTERESTED:
    case EmailClassificationCategory.SPAM:
      return ReplyClassification.NOT_INTERESTED;
    case EmailClassificationCategory.OUT_OF_OFFICE:
    case EmailClassificationCategory.AUTOMATED_NOTIFICATION:
      return ReplyClassification.OOO_AUTOMATED;
    default:
      return ReplyClassification.OTHER;
  }
}

export class ClassificationOrchestrator {
  constructor(
    private readonly classifier: EmailClassificationService = emailClassificationService,
    private readonly repository: ClassificationRepository = classificationRepository
  ) {}

  async classifyAndPersist(params: {
    userId?: Types.ObjectId;
    mailboxId: Types.ObjectId;
    grantId: string;
    input: EmailClassificationInput;
    forceReclassify?: boolean;
  }): Promise<{
    record: IEmailClassification | null;
    replyClassification: ReplyClassification;
    skipped: boolean;
  }> {
    const lock = await this.repository.acquireProcessingLock({
      userId: params.userId,
      mailboxId: params.mailboxId,
      grantId: params.grantId,
      providerMessageId: params.input.messageId,
      providerThreadId: params.input.threadId,
      promptVersion: CLASSIFICATION_PROMPT_VERSION,
      model: env.groqModel,
      forceReclassify: params.forceReclassify,
    });

    if ("existing" in lock) {
      logger.info("classification.duplicate_or_in_progress_skipped", {
        mailboxId: String(params.mailboxId),
        messageId: params.input.messageId,
        status: lock.existing?.status,
      });
      return {
        record: lock.existing,
        replyClassification: lock.existing
          ? mapCategoryToReplyClassification(lock.existing.category)
          : ReplyClassification.OTHER,
        skipped: true,
      };
    }

    try {
      const outcome = await this.classifier.classify(params.input);
      const saved = await this.repository.markCompleted({
        mailboxId: params.mailboxId,
        providerMessageId: params.input.messageId,
        result: outcome.result,
        provider: outcome.provider,
        model: outcome.model,
        promptVersion: outcome.promptVersion,
        reviewRequired: outcome.reviewRequired,
        uncertain: outcome.uncertain,
      });

      return {
        record: saved,
        replyClassification: mapCategoryToReplyClassification(
          outcome.result.category
        ),
        skipped: false,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Email classification failed";
      await this.repository.markFailed({
        mailboxId: params.mailboxId,
        providerMessageId: params.input.messageId,
        errorMessage: msg,
      });
      logger.error("classification.orchestrator_failed", {
        mailboxId: String(params.mailboxId),
        messageId: params.input.messageId,
        errorType: err instanceof Error ? err.name : "UnknownError",
      });
      throw err;
    }
  }

  async classifyInboundNylasMessage(params: {
    userId?: Types.ObjectId;
    mailboxId: Types.ObjectId;
    grantId: string;
    detail: NylasMessageDetail;
    fallbackToEmail?: string;
    forceReclassify?: boolean;
  }): Promise<{
    record: IEmailClassification | null;
    replyClassification: ReplyClassification;
    skipped: boolean;
  }> {
    const input = normalizeNylasMessageForClassification(
      params.detail,
      params.fallbackToEmail,
      env.emailClassificationBodyLimit
    );

    return this.classifyAndPersist({
      userId: params.userId,
      mailboxId: params.mailboxId,
      grantId: params.grantId,
      input,
      forceReclassify: params.forceReclassify,
    });
  }
}

export const classificationOrchestrator = new ClassificationOrchestrator();
