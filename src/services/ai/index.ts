import { AiClient } from "../../types/ai.types";
import { EmailDraftService, emailDraftService } from "./email-draft.service";
import { GroqAiClient, groqAiClient } from "./groq.client";

export { EmailDraftService, emailDraftService, GroqAiClient, groqAiClient };
export const aiClient: AiClient = groqAiClient;
