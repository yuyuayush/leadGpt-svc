import {
  NylasFolder,
  NylasGetMessageResponse,
  NylasListFoldersResponse,
  NylasListMessagesResponse,
  NylasMessage,
} from "../../types/nylas.types";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  NylasApiError,
} from "../../utils/errors";
import { NylasHttpClient, nylasClient } from "./nylasClient";

export interface ListMessagesQuery {
  limit?: number;
  pageToken?: string;
  inFolder?: string;
  unread?: boolean;
  subject?: string;
  from?: string;
  to?: string;
  receivedAfter?: number;
  receivedBefore?: number;
}

function mapMessageProviderError(err: unknown): never {
  if (err instanceof NylasApiError) {
    if (err.providerStatus === 403) {
      throw new ForbiddenError(
        "Missing Gmail read permission (gmail.readonly). Please reauthorize this mailbox with email read scopes.",
        "MISSING_GMAIL_READ_PERMISSION"
      );
    }
    if (err.providerStatus === 401) {
      throw new BadRequestError(
        "Mailbox grant is invalid or revoked. Please reauthorize your mailbox.",
        "INVALID_GRANT"
      );
    }
    if (err.providerStatus === 404) {
      throw new NotFoundError("Message or grant not found", "MESSAGE_NOT_FOUND");
    }
  }
  throw err;
}

export async function listGrantMessages(
  grantId: string,
  query: ListMessagesQuery = {},
  client: NylasHttpClient = nylasClient
): Promise<{ messages: NylasMessage[]; nextCursor: string | null }> {
  const params = new URLSearchParams();
  const limit = Math.min(Math.max(1, Number(query.limit || 20)), 50);
  params.set("limit", String(limit));

  if (query.pageToken) params.set("page_token", query.pageToken);
  if (query.inFolder) params.set("in", query.inFolder);
  if (typeof query.unread === "boolean") {
    params.set("unread", String(query.unread));
  }
  if (query.subject) params.set("subject", query.subject);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.receivedAfter) {
    params.set("received_after", String(query.receivedAfter));
  }
  if (query.receivedBefore) {
    params.set("received_before", String(query.receivedBefore));
  }

  try {
    const res = await client.request<NylasListMessagesResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/messages?${params.toString()}`,
      useBearerAuth: true,
    });

    return {
      messages: Array.isArray(res?.data) ? res.data : [],
      nextCursor: res?.next_cursor || null,
    };
  } catch (err) {
    mapMessageProviderError(err);
  }
}

export async function getGrantMessageById(
  grantId: string,
  messageId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasMessage> {
  try {
    const res = await client.request<NylasGetMessageResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(messageId)}`,
      useBearerAuth: true,
    });

    if (!res?.data?.id) {
      throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    }

    return res.data;
  } catch (err) {
    mapMessageProviderError(err);
  }
}

export async function listGrantFolders(
  grantId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasFolder[]> {
  try {
    const res = await client.request<NylasListFoldersResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/folders?limit=50`,
      useBearerAuth: true,
    });

    return Array.isArray(res?.data) ? res.data : [];
  } catch (err) {
    mapMessageProviderError(err);
  }
}
