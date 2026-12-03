import { ClassificationProvider } from "../../constants/enums/classification.enums";
import {
  AiClassificationProvider,
  GroqProviderConfig,
} from "../../types/classification.types";
import { GroqAiClient } from "../ai/groq.client";

/**
 * Classification-specific adapter over the shared GroqAiClient.
 */
export class GroqProvider implements AiClassificationProvider {
  public readonly providerName = ClassificationProvider.GROQ;
  public readonly modelName: string;

  private readonly client: GroqAiClient;

  constructor(config?: Partial<GroqProviderConfig>) {
    this.client = new GroqAiClient(config);
    this.modelName = this.client.defaultModel;
  }

  async classifyEmail(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ rawContent: string; model: string }> {
    const result = await this.client.completeText(systemPrompt, userPrompt, {
      temperature: 0.1,
      maxTokens: 512,
      jsonMode: true,
    });

    return {
      rawContent: result.content,
      model: result.model,
    };
  }
}

export const groqProvider = new GroqProvider();
