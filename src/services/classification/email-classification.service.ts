import { env } from "../../config/env";
import {
  ClassificationProvider,
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../../constants/enums/classification.enums";
import {
  AiClassificationProvider,
  EmailClassificationInput,
  EmailClassificationOutcome,
  EmailClassificationResult,
  EmailClassificationServiceConfig,
} from "../../types/classification.types";
import { GroqProviderError } from "../../utils/errors";
import { logger } from "../../utils/logger";
import {
  buildClassificationUserPrompt,
  CLASSIFICATION_PROMPT_VERSION,
  CLASSIFICATION_SYSTEM_PROMPT,
} from "./classification.prompt";
import { parseAndValidateClassificationResult } from "./classification-schema";
import { normalizeEmailInput } from "./email-normalizer";
import { groqProvider } from "./groq.provider";
import {
  RuleFallbackClassifier,
  ruleFallbackClassifier,
} from "./rule-fallback.classifier";

export class EmailClassificationService {
  private readonly config: EmailClassificationServiceConfig;

  constructor(
    private readonly provider: AiClassificationProvider = groqProvider,
    private readonly fallbackClassifier: RuleFallbackClassifier = ruleFallbackClassifier,
    config?: Partial<EmailClassificationServiceConfig>
  ) {
    this.config = {
      enabled: config?.enabled ?? env.emailClassificationEnabled,
      maxRetries: config?.maxRetries ?? env.emailClassificationMaxRetries,
      fallbackToRules:
        config?.fallbackToRules ?? env.emailClassificationFallbackToRules,
      bodyLimit: config?.bodyLimit ?? env.emailClassificationBodyLimit,
      acceptConfidence:
        config?.acceptConfidence ?? env.emailClassificationAcceptConfidence,
      reviewConfidence:
        config?.reviewConfidence ?? env.emailClassificationReviewConfidence,
    };
  }

  applyConfidencePolicy(result: EmailClassificationResult): {
    result: EmailClassificationResult;
    reviewRequired: boolean;
    uncertain: boolean;
  } {
    if (result.confidence >= this.config.acceptConfidence) {
      return { result, reviewRequired: false, uncertain: false };
    }

    if (result.confidence >= this.config.reviewConfidence) {
      return { result, reviewRequired: true, uncertain: false };
    }

    // Below review threshold: preserve raw confidence, mark uncertain + other for manual review
    return {
      result: {
        ...result,
        category: EmailClassificationCategory.OTHER,
      },
      reviewRequired: true,
      uncertain: true,
    };
  }

  async classify(
    rawInput: EmailClassificationInput
  ): Promise<EmailClassificationOutcome> {
    
    const normalized = normalizeEmailInput(rawInput, this.config.bodyLimit);

    if (!normalized.bodyText && normalized.subject === "(no subject)") {
      return {
        result: {
          category: EmailClassificationCategory.OTHER,
          confidence: 0.5,
          priority: EmailPriority.LOW,
          needsReply: false,
          requiresAction: false,
          sentiment: EmailSentiment.NEUTRAL,
          summary: "Email has no subject or body text to classify.",
          reason: "Empty email content.",
          suggestedAction: "Inspect message manually if needed.",
          signals: ["empty_email"],
        },
        provider: ClassificationProvider.RULES,
        model: "rules-v1",
        promptVersion: CLASSIFICATION_PROMPT_VERSION,
        reviewRequired: true,
        uncertain: true,
      };
    }

    if (!this.config.enabled) {
      const fallback = this.fallbackClassifier.classify(normalized);
      const policy = this.applyConfidencePolicy(fallback);
      return {
        result: policy.result,
        provider: ClassificationProvider.RULES,
        model: "rules-v1",
        promptVersion: CLASSIFICATION_PROMPT_VERSION,
        reviewRequired: policy.reviewRequired,
        uncertain: policy.uncertain,
      };
    }

    const userPrompt = buildClassificationUserPrompt(normalized);
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
      const startedAt = Date.now();
      try {
        const aiOutput = await this.provider.classifyEmail(
          CLASSIFICATION_SYSTEM_PROMPT,
          userPrompt
        );
        const validated = parseAndValidateClassificationResult(
          aiOutput.rawContent
        );
        const policy = this.applyConfidencePolicy(validated);

        logger.info("classification.completed", {
          messageId: normalized.messageId,
          provider: this.provider.providerName,
          model: aiOutput.model,
          durationMs: Date.now() - startedAt,
          category: policy.result.category,
          confidence: policy.result.confidence,
          reviewRequired: policy.reviewRequired,
          retryCount: attempt,
        });

        return {
          result: policy.result,
          provider: this.provider.providerName,
          model: aiOutput.model,
          promptVersion: CLASSIFICATION_PROMPT_VERSION,
          reviewRequired: policy.reviewRequired,
          uncertain: policy.uncertain,
        };
      } catch (err) {
        lastError = err;
        const isRetryable =
          err instanceof GroqProviderError ? err.isRetryable : true;

        logger.warn("classification.attempt_failed", {
          messageId: normalized.messageId,
          provider: this.provider.providerName,
          model: this.provider.modelName,
          durationMs: Date.now() - startedAt,
          retryCount: attempt,
          isRetryable,
          errorType: err instanceof Error ? err.name : "UnknownError",
        });

        if (!isRetryable || attempt >= this.config.maxRetries) {
          break;
        }
      }
    }

    if (this.config.fallbackToRules) {
      const fallback = this.fallbackClassifier.classify(normalized);
      const policy = this.applyConfidencePolicy(fallback);
      logger.warn("classification.fallback_used", {
        messageId: normalized.messageId,
        category: policy.result.category,
        confidence: policy.result.confidence,
      });
      return {
        result: policy.result,
        provider: ClassificationProvider.RULES,
        model: "rules-v1",
        promptVersion: CLASSIFICATION_PROMPT_VERSION,
        reviewRequired: policy.reviewRequired,
        uncertain: policy.uncertain,
      };
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Email classification failed");
  }
}

export const emailClassificationService = new EmailClassificationService();
