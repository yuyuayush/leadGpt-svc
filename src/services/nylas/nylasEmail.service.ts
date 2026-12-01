import {
  NylasMessageDetail,
  NylasMessageDetailResponse,
  NylasSendMessageResponse,
  SendNylasMessageInput,
  SendNylasMessageResult,
} from "../../types/nylas.types";
import { BadGatewayError } from "../../utils/errors";
import { NylasHttpClient, nylasClient } from "./nylasClient";

export async function sendNylasMessage(
  input: SendNylasMessageInput,
  client: NylasHttpClient = nylasClient
): Promise<SendNylasMessageResult> {
  
  const payload: Record<string, unknown> = {
    to: [
      {
        email: input.toEmail,
        ...(input.toName ? { name: input.toName } : {}),
      },
    ],
    subject: input.subject,
    body: input.bodyHtml,
  };

  if (input.replyToMessageId) {
    payload.reply_to_message_id = input.replyToMessageId;
  }

  const response = await client.request<NylasSendMessageResponse>({
    method: "POST",
    path: `/v3/grants/${encodeURIComponent(input.grantId)}/messages/send`,
    body: payload,
    useBearerAuth: true,
  });

  const messageId = response?.data?.id;
  if (!messageId) {
    throw new BadGatewayError(
      "Nylas send message response did not include message id",
      "NYLAS_SEND_INVALID_RESPONSE"
    );
  }

  return {
    providerMessageId: messageId,
    providerThreadId: response.data?.thread_id,
    fromEmail: response.data?.from?.[0]?.email,
  };
}

export async function fetchNylasMessage(
  grantId: string,
  messageId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasMessageDetail | null> {
  const response = await client.request<NylasMessageDetailResponse>({
    method: "GET",
    path: `/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(messageId)}`,
    useBearerAuth: true,
  });

  return response?.data ?? null;
}
