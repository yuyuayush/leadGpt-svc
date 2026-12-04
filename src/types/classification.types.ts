import { Types } from "mongoose";
import {
  ClassificationProvider,
  ClassificationStatus,
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../constants/enums/classification.enums";

export interface EmailClassificationSender {
  name?: string;
  email: string;
}

export interface EmailClassificationHeader {
  name: string;
  value: string;
}

export interface EmailClassificationInput {
  messageId: string;
  threadId?: string;
  subject: string;
  from: EmailClassificationSender;
  to?: string[];
  cc?: string[];
  receivedAt?: Date | string;
  bodyText: string;
  headers?: EmailClassificationHeader[];
}

export interface EmailClassificationResult {
  category: EmailClassificationCategory;
  confidence: number;
  priority: EmailPriority;
  needsReply: boolean;
  requiresAction: boolean;
  sentiment: EmailSentiment;
  summary: string;
  reason: string;
  suggestedAction: string;
  signals: string[];
}

export interface EmailClassificationOutcome {
  result: EmailClassificationResult;
  provider: ClassificationProvider;
  model: string;
  promptVersion: string;
  reviewRequired: boolean;
  uncertain: boolean;
}

export interface IEmailClassification {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  mailboxId: Types.ObjectId;
  grantId: string;
  providerMessageId: string;
  providerThreadId?: string;
  category: EmailClassificationCategory;
  confidence: number;
  priority: EmailPriority;
  needsReply: boolean;
  requiresAction: boolean;
  sentiment: EmailSentiment;
  summary: string;
  reason: string;
  suggestedAction: string;
  signals: string[];
  provider: ClassificationProvider;
  model: string;
  promptVersion: string;
  status: ClassificationStatus;
  reviewRequired: boolean;
  uncertain: boolean;
  attempts: number;
  lastError?: string;
  classifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface AiClassificationProvider {
  readonly providerName: ClassificationProvider;
  readonly modelName: string;
  classifyEmail(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ rawContent: string; model: string }>;
}

export interface ClassificationFilterQuery {
  mailboxId?: Types.ObjectId;
  category?: EmailClassificationCategory;
  priority?: EmailPriority;
  needsReply?: boolean;
  requiresAction?: boolean;
  reviewRequired?: boolean;
  status?: ClassificationStatus;
  page?: number;
  limit?: number;
}

export interface GroqChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

export interface GroqProviderConfig {
  apiKey?: string;
  model: string;
  timeoutMs: number;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface EmailClassificationServiceConfig {
  enabled: boolean;
  maxRetries: number;
  fallbackToRules: boolean;
  bodyLimit: number;
  acceptConfidence: number;
  reviewConfidence: number;
}
