import { env } from "../../config/env";
import {
  EmailClassificationHeader,
  EmailClassificationInput,
} from "../../types/classification.types";
import { NylasMessageDetail } from "../../types/nylas.types";

const MAX_DEFAULT_BODY_CHARS = env.emailClassificationBodyLimit || 4000;

export function stripHtmlSafely(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function stripQuotedReplyHistory(text: string): string {
  if (!text) return "";

  const markers = [
    /\r?\nOn\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[^\n]*wrote:\s*[\s\S]*$/i,
    /\r?\n-{2,}\s*Original Message\s*-{2,}[\s\S]*$/i,
    /\r?\nFrom:\s*[^\n]+\r?\nSent:\s*[^\n]+[\s\S]*$/i,
  ];

  let cleaned = text;
  for (const marker of markers) {
    const match = cleaned.match(marker);
    if (match && match.index !== undefined && match.index > 0) {
      cleaned = cleaned.slice(0, match.index);
    }
  }

  // Drop leading '>' quoted lines while preserving non-quoted reply content
  const lines = cleaned
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith(">"));

  return lines.join("\n").trim();
}

export function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function truncateBody(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars).trimEnd()}...`;
}

export function normalizeEmailInput(
  input: EmailClassificationInput,
  maxBodyChars = MAX_DEFAULT_BODY_CHARS
): EmailClassificationInput {
  const fromEmail =
    typeof input.from?.email === "string" && input.from.email.includes("@")
      ? input.from.email.trim().toLowerCase()
      : "unknown@unknown.invalid";

  const fromName =
    typeof input.from?.name === "string" && input.from.name.trim()
      ? normalizeWhitespace(input.from.name)
      : undefined;

  const subject = normalizeWhitespace(stripHtmlSafely(input.subject || "")) || "(no subject)";
  const stripped = stripHtmlSafely(input.bodyText || "");
  const unquoted = stripQuotedReplyHistory(stripped);
  const normalizedBody = normalizeWhitespace(unquoted || stripped);
  const bodyText = truncateBody(normalizedBody, maxBodyChars);

  return {
    messageId: input.messageId.trim(),
    threadId: input.threadId?.trim() || undefined,
    subject,
    from: {
      email: fromEmail,
      ...(fromName ? { name: fromName } : {}),
    },
    to: (input.to || [])
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    cc: (input.cc || [])
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    receivedAt: input.receivedAt,
    bodyText,
    headers: input.headers,
  };
}

export function normalizeNylasMessageForClassification(
  detail: NylasMessageDetail & { cc?: Array<{ email?: string; name?: string }> },
  fallbackToEmail?: string,
  maxBodyChars = MAX_DEFAULT_BODY_CHARS
): EmailClassificationInput {
  const fromParticipant = detail.from?.[0];
  const fromEmail = (fromParticipant?.email || "unknown@unknown.invalid")
    .trim()
    .toLowerCase();
  const fromName = fromParticipant?.name?.trim() || undefined;

  const toList = (detail.to || [])
    .map((p) => (p.email || "").trim().toLowerCase())
    .filter(Boolean);
  if (toList.length === 0 && fallbackToEmail) {
    toList.push(fallbackToEmail.trim().toLowerCase());
  }

  const ccList = (detail.cc || [])
    .map((p) => (p.email || "").trim().toLowerCase())
    .filter(Boolean);

  const rawBody = detail.body || detail.snippet || "";
  const headers: EmailClassificationHeader[] | undefined = detail.headers;

  return normalizeEmailInput(
    {
      messageId: detail.id,
      threadId: detail.thread_id,
      subject: detail.subject || "",
      from: {
        email: fromEmail,
        ...(fromName ? { name: fromName } : {}),
      },
      to: toList,
      cc: ccList,
      receivedAt: detail.date ? new Date(detail.date * 1000) : undefined,
      bodyText: rawBody,
      headers,
    },
    maxBodyChars
  );
}
