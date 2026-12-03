import { env } from "../../config/env";
import {
  AiChatMessage,
  AiClient,
  AiCompletionOptions,
  AiCompletionResult,
  GroqClientConfig,
} from "../../types/ai.types";
import { GroqChatCompletionResponse } from "../../types/classification.types";
import { GroqProviderError } from "../../utils/errors";

const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";


export class GroqAiClient implements AiClient {
  public readonly providerName = "groq";
  public readonly defaultModel: string;

  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config?: Partial<GroqClientConfig>) {
    this.apiKey = config?.apiKey ?? env.groqApiKey;
    this.defaultModel = config?.model ?? env.groqModel;
    this.timeoutMs = config?.timeoutMs ?? env.groqTimeoutMs;
    this.baseUrl = (config?.baseUrl ?? DEFAULT_GROQ_BASE_URL).replace(/\/$/, "");
    this.fetchFn = config?.fetchFn ?? fetch;
  }

  async completeText(
    systemPrompt: string,
    userPrompt: string,
    options?: AiCompletionOptions
  ): Promise<AiCompletionResult> {
    return this.complete(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      options
    );
  }

  async complete(
    messages: AiChatMessage[],
    options?: AiCompletionOptions
  ): Promise<AiCompletionResult> {
    const model = options?.model ?? this.defaultModel;
    this.assertConfigured(model);

    const response = await this.postChatCompletion(messages, model, options);

    if (!response.ok) {
      throw this.mapHttpError(response.status);
    }

    const body = await this.parseJsonSafe(response);
    const content = body?.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
      throw new GroqProviderError(
        "Groq returned an empty response",
        502,
        "GROQ_EMPTY_RESPONSE",
        true
      );
    }

    return {
      content: content.trim(),
      model,
      provider: this.providerName,
    };
  }

  private assertConfigured(model: string): void {
    if (!this.apiKey) {
      throw new GroqProviderError(
        "GROQ_API_KEY is not configured",
        401,
        "GROQ_MISSING_API_KEY",
        false
      );
    }
    if (!model) {
      throw new GroqProviderError(
        "GROQ_MODEL is not configured",
        400,
        "GROQ_MISSING_MODEL",
        false
      );
    }
  }

  private async postChatCompletion(
    messages: AiChatMessage[],
    model: string,
    options?: AiCompletionOptions
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      return await this.fetchFn(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: options?.temperature ?? 0.2,
          max_tokens: options?.maxTokens ?? 1024,
          ...(options?.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new GroqProviderError(
          "Groq API request timed out",
          504,
          "GROQ_TIMEOUT",
          true
        );
      }
      throw new GroqProviderError(
        "Groq API network request failed",
        503,
        "GROQ_NETWORK_ERROR",
        true
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async parseJsonSafe(
    response: Response
  ): Promise<GroqChatCompletionResponse | null> {
    try {
      return (await response.json()) as GroqChatCompletionResponse;
    } catch {
      return null;
    }
  }

  private mapHttpError(status: number): GroqProviderError {
    if (status === 401 || status === 403) {
      return new GroqProviderError(
        "Groq authentication failed",
        status,
        "GROQ_AUTH_FAILED",
        false
      );
    }
    if (status === 429) {
      return new GroqProviderError(
        "Groq rate limit exceeded",
        429,
        "GROQ_RATE_LIMIT",
        true
      );
    }
    if (status === 400 || status === 404 || status === 422) {
      return new GroqProviderError(
        "Groq rejected request or model configuration",
        status,
        "GROQ_INVALID_REQUEST",
        false
      );
    }
    return new GroqProviderError(
      "Groq upstream provider error",
      status,
      "GROQ_UPSTREAM_ERROR",
      status >= 500
    );
  }
}

export const groqAiClient = new GroqAiClient();
