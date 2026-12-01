import { MailboxProvider } from "../constants/enums/mailbox.enums";

export interface OAuthStatePayload {
  userId: string;
  provider: MailboxProvider;
  returnPath: string;
  createdAt: number;
}

export interface NylasTokenExchangeRequest {
  client_id: string;
  client_secret: string;
  grant_type: "authorization_code";
  code: string;
  redirect_uri: string;
}

export interface NylasTokenExchangeResponse {
  grant_id: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  id_token?: string;
}

export interface NylasGrantData {
  id: string;
  email: string;
  provider: string;
  grant_status: "valid" | "invalid" | string;
  name?: string;
  created_at?: number;
  updated_at?: number;
}

export interface NylasGrantResponse {
  request_id?: string;
  data: NylasGrantData;
}

export interface NylasErrorBody {
  request_id?: string;
  error?: {
    type?: string;
    message?: string;
  };
  message?: string;
}

export interface NylasEmailParticipant {
  email: string;
  name?: string;
}

export interface NylasAttachment {
  id: string;
  filename?: string;
  content_type?: string;
  size?: number;
  is_inline?: boolean;
}

export interface NylasMessage {
  id: string;
  grant_id?: string;
  thread_id?: string;
  subject?: string;
  snippet?: string;
  body?: string;
  from?: NylasEmailParticipant[];
  to?: NylasEmailParticipant[];
  cc?: NylasEmailParticipant[];
  bcc?: NylasEmailParticipant[];
  date?: number;
  unread?: boolean;
  starred?: boolean;
  folders?: string[];
  attachments?: NylasAttachment[];
}

export interface NylasListMessagesResponse {
  request_id?: string;
  data: NylasMessage[];
  next_cursor?: string;
}

export interface NylasGetMessageResponse {
  request_id?: string;
  data: NylasMessage;
}

export interface NylasFolder {
  id: string;
  name: string;
  system_folder?: boolean;
  total_count?: number;
  unread_count?: number;
  parent_id?: string;
}

export interface NylasListFoldersResponse {
  request_id?: string;
  data: NylasFolder[];
  next_cursor?: string;
}

export interface NylasCalendar {
  id: string;
  grant_id?: string;
  name: string;
  description?: string;
  is_primary?: boolean;
  read_only?: boolean;
  is_owned_by_user?: boolean;
  timezone?: string;
  hex_color?: string;
}

export interface NylasListCalendarsResponse {
  request_id?: string;
  data: NylasCalendar[];
  next_cursor?: string;
}

export interface NylasEventWhen {
  object?: "timespan" | "datespan" | "date" | string;
  start_time?: number;
  end_time?: number;
  start_timezone?: string;
  end_timezone?: string;
  start_date?: string;
  end_date?: string;
  date?: string;
}

export interface NylasEventParticipant {
  email: string;
  name?: string;
  status?: "yes" | "no" | "maybe" | "noreply" | string;
}

export interface NylasEvent {
  id: string;
  calendar_id: string;
  grant_id?: string;
  title?: string;
  description?: string;
  location?: string;
  status?: "confirmed" | "tentative" | "cancelled" | string;
  when: NylasEventWhen;
  participants?: NylasEventParticipant[];
  conferencing?: {
    provider?: string;
    details?: Record<string, unknown>;
  };
  read_only?: boolean;
  html_link?: string;
}

export interface NylasListEventsResponse {
  request_id?: string;
  data: NylasEvent[];
  next_cursor?: string;
}

export interface NylasEventResponse {
  request_id?: string;
  data: NylasEvent;
}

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

export interface NylasSendMessageResponse {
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

export interface NylasMessageDetailResponse {
  request_id?: string;
  data?: NylasMessageDetail;
}

export interface NylasRequestOptions {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  path: string;
  body?: unknown;
  useBearerAuth?: boolean;
  timeoutMs?: number;
}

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

export interface ListEventsQuery {
  calendarId: string;
  start?: number;
  end?: number;
  limit?: number;
  pageToken?: string;
}

export interface UpsertEventInput {
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  startTime: number;
  endTime: number;
  timezone?: string;
  participants?: NylasEventParticipant[];
  notifyParticipants?: boolean;
  conferencingProvider?: string;
}

export interface StateStore {
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  getAndDelete(key: string): Promise<string | null>;
}

export interface NylasWebhookPayload {
  id?: string;
  specversion?: string;
  type?: string;
  time?: number;
  data?: {
    application_id?: string;
    object?: {
      id?: string;
      grant_id?: string;
      thread_id?: string;
      subject?: string;
      body?: string;
      snippet?: string;
      from?: Array<{ email?: string; name?: string }>;
      to?: Array<{ email?: string; name?: string }>;
      headers?: Array<{ name: string; value: string }>;
      date?: number;
    };
  };
}
