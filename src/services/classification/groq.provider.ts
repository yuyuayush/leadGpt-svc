import { env } from "../../config/env";
import { ClassificationProvider } from "../../constants/enums/classification.enums";
import {
  AiClassificationProvider,
  GroqChatCompletionResponse,
  GroqProviderConfig,
} from "../../types/classification.types";
import { GroqProviderError } from "../../utils/errors";

const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";


export class GroqProvider implements AiClassificationProvider {
  public readonly providerName = ClassificationProvider.GROQ;
  public readonly modelName: string;

  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config?: Partial<GroqProviderConfig>) {
    this.apiKey = config?.apiKey ?? env.groqApiKey;
    this.modelName = config?.model ?? env.groqModel;
    this.timeoutMs = config?.timeoutMs ?? env.groqTimeoutMs;
    this.baseUrl = (config?.baseUrl ?? DEFAULT_GROQ_BASE_URL).replace(/\/$/, "");
    this.fetchFn = config?.fetchFn ?? fetch;
  }

  async classifyEmail(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ rawContent: string; model: string }> {
    this.assertConfigured();

    const response = await this.postChatCompletion(systemPrompt, userPrompt);

    if (!response.ok) {
      throw this.mapHttpError(response.status);
    }

    const body = await this.parseJsonSafe(response);
    const content = body?.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
      throw new GroqProviderError(
        "Groq returned an empty classification response",
        502,
        "GROQ_EMPTY_RESPONSE",
        true
      );
    }

    return {
      rawContent: content.trim(),
      model: this.modelName,
    };
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new GroqProviderError(
        "GROQ_API_KEY is not configured",
        401,
        "GROQ_MISSING_API_KEY",
        false
      );
    }
    if (!this.modelName) {
      throw new GroqProviderError(
        "GROQ_MODEL is not configured",
        400,
        "GROQ_MISSING_MODEL",
        false
      );
    }
  }

  private async postChatCompletion(
    systemPrompt: string,
    userPrompt: string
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
          model: this.modelName,
          temperature: 0.1, // Low temperature keeps classification deterministic
          max_tokens: 512,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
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
        "Groq rejected classification request or model configuration",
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

export const groqProvider = new GroqProvider();
