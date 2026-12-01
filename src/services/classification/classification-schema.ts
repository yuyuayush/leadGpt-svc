import {
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../../constants/enums/classification.enums";
import { EmailClassificationResult } from "../../types/classification.types";
import { BadGatewayError } from "../../utils/errors";

const VALID_CATEGORIES = new Set<string>(
  Object.values(EmailClassificationCategory)
);
const VALID_PRIORITIES = new Set<string>(Object.values(EmailPriority));
const VALID_SENTIMENTS = new Set<string>(Object.values(EmailSentiment));

const SIGNAL_PATTERN = /^[a-z0-9_]{2,48}$/;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    throw new BadGatewayError(
      "AI classification response is not valid JSON",
      "INVALID_AI_JSON"
    );
  }
}

export function validateClassificationResult(
  data: unknown
): EmailClassificationResult {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new BadGatewayError(
      "AI classification response must be a JSON object",
      "INVALID_AI_SCHEMA"
    );
  }

  const obj = data as Record<string, unknown>;

  if (typeof obj.category !== "string" || !VALID_CATEGORIES.has(obj.category)) {
    throw new BadGatewayError(
      "Invalid classification category",
      "INVALID_AI_CATEGORY"
    );
  }

  if (
    typeof obj.confidence !== "number" ||
    !Number.isFinite(obj.confidence) ||
    obj.confidence < 0 ||
    obj.confidence > 1
  ) {
    throw new BadGatewayError(
      "Invalid classification confidence score",
      "INVALID_AI_CONFIDENCE"
    );
  }

  if (typeof obj.priority !== "string" || !VALID_PRIORITIES.has(obj.priority)) {
    throw new BadGatewayError(
      "Invalid classification priority",
      "INVALID_AI_PRIORITY"
    );
  }

  if (typeof obj.needsReply !== "boolean") {
    throw new BadGatewayError(
      "Invalid needsReply boolean field",
      "INVALID_AI_NEEDS_REPLY"
    );
  }

  if (typeof obj.requiresAction !== "boolean") {
    throw new BadGatewayError(
      "Invalid requiresAction boolean field",
      "INVALID_AI_REQUIRES_ACTION"
    );
  }

  if (
    typeof obj.sentiment !== "string" ||
    !VALID_SENTIMENTS.has(obj.sentiment)
  ) {
    throw new BadGatewayError(
      "Invalid classification sentiment",
      "INVALID_AI_SENTIMENT"
    );
  }

  if (
    typeof obj.summary !== "string" ||
    !obj.summary.trim() ||
    obj.summary.trim().length > 500
  ) {
    throw new BadGatewayError(
      "Invalid classification summary",
      "INVALID_AI_SUMMARY"
    );
  }

  if (
    typeof obj.reason !== "string" ||
    !obj.reason.trim() ||
    obj.reason.trim().length > 300
  ) {
    throw new BadGatewayError(
      "Invalid classification reason",
      "INVALID_AI_REASON"
    );
  }

  if (
    typeof obj.suggestedAction !== "string" ||
    !obj.suggestedAction.trim() ||
    obj.suggestedAction.trim().length > 300
  ) {
    throw new BadGatewayError(
      "Invalid classification suggestedAction",
      "INVALID_AI_SUGGESTED_ACTION"
    );
  }

  if (!Array.isArray(obj.signals) || obj.signals.length > 10) {
    throw new BadGatewayError(
      "Invalid classification signals array",
      "INVALID_AI_SIGNALS"
    );
  }

  const normalizedSignals: string[] = [];
  for (const sig of obj.signals) {
    if (typeof sig !== "string") {
      throw new BadGatewayError(
        "Signal entries must be strings",
        "INVALID_AI_SIGNALS"
      );
    }
    const clean = sig
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
    if (!SIGNAL_PATTERN.test(clean)) {
      throw new BadGatewayError(
        "Invalid signal format",
        "INVALID_AI_SIGNALS"
      );
    }
    if (!normalizedSignals.includes(clean)) {
      normalizedSignals.push(clean);
    }
  }

  return {
    category: obj.category as EmailClassificationCategory,
    confidence: Number(obj.confidence.toFixed(4)),
    priority: obj.priority as EmailPriority,
    needsReply: obj.needsReply,
    requiresAction: obj.requiresAction,
    sentiment: obj.sentiment as EmailSentiment,
    summary: obj.summary.trim(),
    reason: obj.reason.trim(),
    suggestedAction: obj.suggestedAction.trim(),
    signals: normalizedSignals,
  };
}

export function parseAndValidateClassificationResult(
  rawJson: string
): EmailClassificationResult {
  const parsed = extractJsonObject(rawJson);
  return validateClassificationResult(parsed);
}
