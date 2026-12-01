import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import {
  ClassificationProvider,
  ClassificationStatus,
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../../src/constants/enums/classification.enums";
import { ReplyClassification } from "../../src/constants/enums/webhook.enums";
import { ClassificationRepository } from "../../src/repositories/classification.repository";
import { ClassificationOrchestrator } from "../../src/services/classification/classification-orchestrator.service";
import { EmailClassificationService } from "../../src/services/classification/email-classification.service";
import { GroqProvider } from "../../src/services/classification/groq.provider";
import { RuleFallbackClassifier } from "../../src/services/classification/rule-fallback.classifier";
import { IEmailClassification } from "../../src/types/classification.types";

const SAMPLE_AI_RESPONSE = JSON.stringify({
  category: EmailClassificationCategory.MEETING_REQUEST,
  confidence: 0.93,
  priority: EmailPriority.MEDIUM,
  needsReply: true,
  requiresAction: true,
  sentiment: EmailSentiment.POSITIVE,
  summary: "Prospect wants to schedule a quick call on Thursday.",
  reason: "Explicitly asked to set up a Thursday call.",
  suggestedAction: "Reply with Thursday time slots.",
  signals: ["meeting_requested", "response_expected"],
});

test("Integration: Successful Groq classification via mocked HTTP fetch", async () => {
  const provider = new GroqProvider({
    apiKey: "test-key",
    model: "llama-3.3-70b-versatile",
    timeoutMs: 5000,
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: SAMPLE_AI_RESPONSE } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      ),
  });

  const service = new EmailClassificationService(
    provider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 1, fallbackToRules: true }
  );

  const outcome = await service.classify({
    messageId: "msg_groq_ok",
    subject: "Re: Intro",
    from: { name: "Sarah", email: "sarah@acme.com" },
    bodyText: "Sounds good — can we do a quick call Thursday?",
  });

  assert.equal(outcome.provider, ClassificationProvider.GROQ);
  assert.equal(
    outcome.result.category,
    EmailClassificationCategory.MEETING_REQUEST
  );
  assert.equal(outcome.reviewRequired, false);
});

test("Integration: Rate limit 429 retries and succeeds on second attempt", async () => {
  let calls = 0;
  const provider = new GroqProvider({
    apiKey: "test-key",
    model: "llama-3.3-70b-versatile",
    fetchFn: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({}), { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: SAMPLE_AI_RESPONSE } }],
        }),
        { status: 200 }
      );
    },
  });

  const service = new EmailClassificationService(
    provider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 2, fallbackToRules: true }
  );

  const outcome = await service.classify({
    messageId: "msg_retry_ok",
    subject: "Re: Intro",
    from: { email: "sarah@acme.com" },
    bodyText: "Can we do a quick call Thursday?",
  });

  assert.equal(calls, 2);
  assert.equal(outcome.provider, ClassificationProvider.GROQ);
});

test("Integration: Timeout falls back to rules when fallbackToRules=true and throws when false", async () => {
  const timeoutProvider = new GroqProvider({
    apiKey: "test-key",
    model: "llama-3.3-70b-versatile",
    fetchFn: async () => {
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    },
  });

  const withFallback = new EmailClassificationService(
    timeoutProvider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 1, fallbackToRules: true }
  );
  const fallbackOutcome = await withFallback.classify({
    messageId: "msg_timeout_fb",
    subject: "Out of Office",
    from: { email: "lead@acme.com" },
    bodyText: "I am out of office until Monday.",
  });
  assert.equal(fallbackOutcome.provider, ClassificationProvider.RULES);
  assert.equal(
    fallbackOutcome.result.category,
    EmailClassificationCategory.OUT_OF_OFFICE
  );

  const withoutFallback = new EmailClassificationService(
    timeoutProvider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 1, fallbackToRules: false }
  );
  await assert.rejects(
    () =>
      withoutFallback.classify({
        messageId: "msg_timeout_err",
        subject: "Out of Office",
        from: { email: "lead@acme.com" },
        bodyText: "I am out of office until Monday.",
      }),
    /timed out/
  );
});

test("Integration: Auth failure (401) does not retry unnecessarily", async () => {
  let calls = 0;
  const authProvider = new GroqProvider({
    apiKey: "bad-key",
    model: "llama-3.3-70b-versatile",
    fetchFn: async () => {
      calls += 1;
      return new Response(JSON.stringify({}), { status: 401 });
    },
  });

  const service = new EmailClassificationService(
    authProvider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 3, fallbackToRules: false }
  );

  await assert.rejects(() =>
    service.classify({
      messageId: "msg_auth_fail",
      subject: "Hello",
      from: { email: "lead@acme.com" },
      bodyText: "Interested in pricing.",
    })
  );
  assert.equal(calls, 1);
});

test("Integration: Invalid AI JSON retries and falls back to rules", async () => {
  let calls = 0;
  const badJsonProvider = new GroqProvider({
    apiKey: "test-key",
    model: "llama-3.3-70b-versatile",
    fetchFn: async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "{bad json" } }] }),
        { status: 200 }
      );
    },
  });

  const service = new EmailClassificationService(
    badJsonProvider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 1, fallbackToRules: true }
  );

  const outcome = await service.classify({
    messageId: "msg_bad_json",
    subject: "Pricing",
    from: { email: "lead@acme.com" },
    bodyText: "Thanks, please send more info about pricing.",
  });

  assert.equal(calls, 2);
  assert.equal(outcome.provider, ClassificationProvider.RULES);
  assert.equal(
    outcome.result.category,
    EmailClassificationCategory.INTERESTED
  );
});

test("Integration: Orchestrator handles persistence, duplicate lock, failure marking, and reclassification", async () => {
  const store = new Map<string, IEmailClassification>();
  const fakeRepo = {
    async acquireProcessingLock(params: {
      mailboxId: Types.ObjectId;
      grantId: string;
      providerMessageId: string;
      providerThreadId?: string;
      promptVersion: string;
      model: string;
      forceReclassify?: boolean;
    }) {
      const key = `${String(params.mailboxId)}:${params.providerMessageId}`;
      const existing = store.get(key) || null;
      if (
        existing &&
        (existing.status === ClassificationStatus.PROCESSING ||
          (existing.status === ClassificationStatus.COMPLETED &&
            !params.forceReclassify))
      ) {
        return { acquired: false as const, existing };
      }
      const doc: IEmailClassification = {
        _id: existing?._id || new Types.ObjectId(),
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
        attempts: (existing?.attempts || 0) + 1,
        createdAt: existing?.createdAt || new Date(),
        updatedAt: new Date(),
      };
      store.set(key, doc);
      return { acquired: true as const, doc };
    },
    async markCompleted(params: {
      mailboxId: Types.ObjectId;
      providerMessageId: string;
      result: IEmailClassification;
      provider: ClassificationProvider;
      model: string;
      promptVersion: string;
      reviewRequired: boolean;
      uncertain: boolean;
    }) {
      const key = `${String(params.mailboxId)}:${params.providerMessageId}`;
      const existing = store.get(key)!;
      const updated: IEmailClassification = {
        ...existing,
        ...params.result,
        provider: params.provider,
        model: params.model,
        promptVersion: params.promptVersion,
        status: ClassificationStatus.COMPLETED,
        reviewRequired: params.reviewRequired,
        uncertain: params.uncertain,
        classifiedAt: new Date(),
        updatedAt: new Date(),
      };
      store.set(key, updated);
      return updated;
    },
    async markFailed(params: {
      mailboxId: Types.ObjectId;
      providerMessageId: string;
      errorMessage: string;
    }) {
      const key = `${String(params.mailboxId)}:${params.providerMessageId}`;
      const existing = store.get(key)!;
      store.set(key, {
        ...existing,
        status: ClassificationStatus.FAILED,
        lastError: params.errorMessage,
      });
    },
  } as unknown as ClassificationRepository;

  const provider = new GroqProvider({
    apiKey: "test-key",
    model: "llama-3.3-70b-versatile",
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: SAMPLE_AI_RESPONSE } }],
        }),
        { status: 200 }
      ),
  });

  const service = new EmailClassificationService(
    provider,
    new RuleFallbackClassifier(),
    { enabled: true, maxRetries: 1, fallbackToRules: false }
  );
  const orchestrator = new ClassificationOrchestrator(service, fakeRepo);

  const mailboxId = new Types.ObjectId();
  const first = await orchestrator.classifyInboundNylasMessage({
    mailboxId,
    grantId: "grant_123",
    detail: {
      id: "msg_orch_1",
      thread_id: "thr_1",
      subject: "Quick call",
      body: "Can we do a quick call Thursday?",
      from: [{ email: "lead@acme.com", name: "Lead" }],
    },
  });

  assert.equal(first.skipped, false);
  assert.equal(first.replyClassification, ReplyClassification.INTERESTED);
  assert.equal(first.record?.status, ClassificationStatus.COMPLETED);

  // Duplicate delivery is idempotently skipped
  const duplicate = await orchestrator.classifyInboundNylasMessage({
    mailboxId,
    grantId: "grant_123",
    detail: {
      id: "msg_orch_1",
      thread_id: "thr_1",
      subject: "Quick call",
      body: "Can we do a quick call Thursday?",
      from: [{ email: "lead@acme.com", name: "Lead" }],
    },
  });
  assert.equal(duplicate.skipped, true);

  // Explicit reclassification runs again
  const reclass = await orchestrator.classifyInboundNylasMessage({
    mailboxId,
    grantId: "grant_123",
    detail: {
      id: "msg_orch_1",
      thread_id: "thr_1",
      subject: "Quick call",
      body: "Can we do a quick call Thursday?",
      from: [{ email: "lead@acme.com", name: "Lead" }],
    },
    forceReclassify: true,
  });
  assert.equal(reclass.skipped, false);
  assert.equal(reclass.record?.attempts, 2);
});
