export type AiMessageRole = "system" | "user" | "assistant";

export interface AiChatMessage {
  role: AiMessageRole;
  content: string;
}

export interface AiCompletionOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface AiCompletionResult {
  content: string;
  model: string;
  provider: string;
}

export interface AiClient {
  readonly providerName: string;
  readonly defaultModel: string;
  complete(
    messages: AiChatMessage[],
    options?: AiCompletionOptions
  ): Promise<AiCompletionResult>;
  completeText(
    systemPrompt: string,
    userPrompt: string,
    options?: AiCompletionOptions
  ): Promise<AiCompletionResult>;
}

export interface GroqClientConfig {
  apiKey?: string;
  model: string;
  timeoutMs: number;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export type EmailDraftMode = "reply" | "campaign";

export type EmailDraftTone =
  | "professional"
  | "friendly"
  | "concise"
  | "persuasive";

export interface GenerateEmailDraftInput {
  prompt: string;
  mode: EmailDraftMode;
  tone?: EmailDraftTone;
  context?: {
    recipientEmail?: string;
    recipientName?: string;
    originalSubject?: string;
    originalMessage?: string;
    stepNumber?: number;
  };
}

export interface GeneratedEmailDraft {
  subject?: string;
  body: string;
  model: string;
  provider: string;
}
