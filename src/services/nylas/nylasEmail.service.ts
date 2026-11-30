import { BadGatewayError } from "../../utils/errors";
import { NylasHttpClient, nylasClient } from "./nylasClient";

export interface SendNylasMessageInput {
  grantId: string;
  toEmail: string;
  toName?: string;
  subject: string;
  bodyHtml: string;
  replyToMessageId?: string;
}

export interface SendNylasMessageResult {
  providerMessageId: string;
  providerThreadId?: string;
  fromEmail?: string;
}

interface NylasSendMessageResponse {
  request_id?: string;
  data?: {
    id?: string;
    thread_id?: string;
    from?: Array<{ email?: string; name?: string }>;
  };
}

export interface NylasMessageDetail {
  id: string;
  thread_id?: string;
  subject?: string;
  body?: string;
  snippet?: string;
  from?: Array<{ email?: string; name?: string }>;
  to?: Array<{ email?: string; name?: string }>;
  headers?: Array<{ name: string; value: string }>;
  date?: number;
}

interface NylasGetMessageResponse {
  request_id?: string;
  data?: NylasMessageDetail;
}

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
  const response = await client.request<NylasGetMessageResponse>({
    method: "GET",
    path: `/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(messageId)}`,
    useBearerAuth: true,
  });

  return response?.data ?? null;
}
