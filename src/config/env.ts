import dotenv from "dotenv";
import { AppEnv } from "../types/common.types";

dotenv.config();

function assertValidUrl(value: string, name: string): string {
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Invalid protocol");
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`Invalid URL in environment variable ${name}: ${value}`);
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function buildRedisUrl(): string {
  if (process.env.REDIS_URL?.trim()) {
    return process.env.REDIS_URL.trim();
  }
  const host = process.env.REDIS_HOST?.trim() || "127.0.0.1";
  const port = process.env.REDIS_PORT?.trim() || "6379";
  return `redis://${host}:${port}`;
}

export function loadEnv(): AppEnv {
  const nodeEnv = process.env.NODE_ENV || "development";
  const isTest = nodeEnv === "test" || Boolean(process.env.NODE_TEST_CONTEXT);

  const port = Number(process.env.PORT || 4000);
  if (!Number.isFinite(port) || port <= 0) {
    throw new Error(`Invalid PORT: ${process.env.PORT}`);
  }

  const rawMongoUri = (process.env.MONGODB_URI || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const mongodbUri = rawMongoUri || "mongodb://localhost:27017/chronotask";
  
  const redisUrl = buildRedisUrl();
  const frontendUrl = assertValidUrl(
    process.env.FRONTEND_URL?.trim() || "http://localhost:3000",
    "FRONTEND_URL"
  );
  const backendUrl = assertValidUrl(
    process.env.BACKEND_URL?.trim() || `http://localhost:${port}`,
    "BACKEND_URL"
  );

  const jwtSecret = isTest
    ? process.env.JWT_SECRET?.trim() || "test-jwt-secret-change-in-prod"
    : requireEnv("JWT_SECRET");

  const nylasApiUri = assertValidUrl(
    process.env.NYLAS_API_URI?.trim() || "https://api.us.nylas.com",
    "NYLAS_API_URI"
  );
  const nylasClientId = isTest
    ? process.env.NYLAS_CLIENT_ID?.trim() || "test-client-id"
    : requireEnv("NYLAS_CLIENT_ID");
  const nylasApiKey = isTest
    ? process.env.NYLAS_API_KEY?.trim() || "test-api-key"
    : requireEnv("NYLAS_API_KEY");
  const nylasCallbackUrl = assertValidUrl(
    isTest
      ? process.env.NYLAS_CALLBACK_URL?.trim() ||
          `${backendUrl}/api/v1/mailboxes/nylas/callback`
      : requireEnv("NYLAS_CALLBACK_URL"),
    "NYLAS_CALLBACK_URL"
  );

  const allowedOperatorEmail = process.env.ALLOWED_OPERATOR_EMAIL
    ?.trim()
    .toLowerCase();
  const operatorEmail = (
    process.env.OPERATOR_EMAIL?.trim() ||
    allowedOperatorEmail ||
    "operator@example.com"
  ).toLowerCase();
  const operatorPassword =
    process.env.OPERATOR_PASSWORD?.trim() || "ChangeMe123!";
  const operatorName =
    process.env.OPERATOR_NAME?.trim() || "Leadgpt Operator";

  return {
    nodeEnv,
    port,
    mongodbUri,
    redisUrl,
    frontendUrl,
    backendUrl,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || "15m",
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET?.trim() || `${jwtSecret}_refresh`,
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN?.trim() || "30d",
    allowedOperatorEmail: allowedOperatorEmail || undefined,
    operatorEmail,
    operatorPassword,
    operatorName,
    nylasApiUri,
    nylasClientId,
    nylasApiKey,
    nylasCallbackUrl,
    nylasWebhookSecret: process.env.NYLAS_WEBHOOK_SECRET?.trim() || undefined,
    nylasRequestTimeoutMs: Number(process.env.NYLAS_REQUEST_TIMEOUT_MS || 10000),
    dryRun: process.env.DRY_RUN === "true",
    workerConcurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY || 3)),
    maxSendAttempts: Math.max(1, Number(process.env.MAX_SEND_ATTEMPTS || 5)),
    leaseDurationMs: Math.max(10000, Number(process.env.LEASE_DURATION_MS || 60000)),
    reconciliationIntervalMs: Math.max(
      10000,
      Number(process.env.RECONCILIATION_INTERVAL_MS || 30000)
    ),
    groqApiKey: process.env.GROQ_API_KEY?.trim() || undefined,
    groqModel: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b",
    groqTimeoutMs: Math.max(
      1000,
      Number(process.env.GROQ_TIMEOUT_MS || 15000)
    ),
    emailClassificationEnabled:
      process.env.EMAIL_CLASSIFICATION_ENABLED !== "false",
    emailClassificationMaxRetries: Math.max(
      0,
      Number(process.env.EMAIL_CLASSIFICATION_MAX_RETRIES || 2)
    ),
    emailClassificationFallbackToRules:
      process.env.EMAIL_CLASSIFICATION_FALLBACK_TO_RULES !== "false",
    emailClassificationBodyLimit: Math.max(
      500,
      Number(process.env.EMAIL_CLASSIFICATION_BODY_LIMIT || 4000)
    ),
    emailClassificationAcceptConfidence: Math.min(
      1,
      Math.max(
        0,
        Number(process.env.EMAIL_CLASSIFICATION_ACCEPT_CONFIDENCE || 0.8)
      )
    ),
    emailClassificationReviewConfidence: Math.min(
      1,
      Math.max(
        0,
        Number(process.env.EMAIL_CLASSIFICATION_REVIEW_CONFIDENCE || 0.6)
      )
    ),
  };
}

export const env = loadEnv();
