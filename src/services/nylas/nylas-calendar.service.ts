import {
  NylasCalendar,
  NylasEvent,
  NylasEventParticipant,
  NylasEventResponse,
  NylasListCalendarsResponse,
  NylasListEventsResponse,
} from "../../types/nylas.types";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  NylasApiError,
} from "../../utils/errors";
import { NylasHttpClient, nylasClient } from "./nylasClient";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function mapCalendarError(err: unknown, mode: "read" | "write"): never {
  if (err instanceof NylasApiError) {
    if (err.providerStatus === 403) {
      throw new ForbiddenError(
        mode === "read"
          ? "Missing calendar read permission (calendar.events.readonly). Please reauthorize this mailbox."
          : "Missing calendar write permission (calendar.events) or calendar is read-only.",
        mode === "read"
          ? "MISSING_CALENDAR_READ_PERMISSION"
          : "MISSING_CALENDAR_WRITE_PERMISSION"
      );
    }
    if (err.providerStatus === 401) {
      throw new BadRequestError(
        "Mailbox grant is invalid or revoked. Please reauthorize your mailbox.",
        "INVALID_GRANT"
      );
    }
    if (err.providerStatus === 404) {
      throw new NotFoundError(
        "Calendar or event not found",
        "CALENDAR_EVENT_NOT_FOUND"
      );
    }
  }
  throw err;
}

function validateEventInput(input: UpsertEventInput): void {
  if (!input.calendarId?.trim()) {
    throw new BadRequestError("calendarId is required");
  }
  if (!input.title?.trim()) {
    throw new BadRequestError("Event title is required");
  }
  if (
    !Number.isFinite(input.startTime) ||
    !Number.isFinite(input.endTime) ||
    input.endTime <= input.startTime
  ) {
    throw new BadRequestError(
      "Event endTime must be strictly after startTime",
      "INVALID_EVENT_DATE_RANGE"
    );
  }
  for (const p of input.participants || []) {
    if (!p.email || !EMAIL_REGEX.test(p.email.trim())) {
      throw new BadRequestError(
        `Invalid participant email: ${p.email}`,
        "INVALID_PARTICIPANT_EMAIL"
      );
    }
  }
}

export async function listGrantCalendars(
  grantId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasCalendar[]> {
  try {
    const res = await client.request<NylasListCalendarsResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/calendars?limit=50`,
      useBearerAuth: true,
    });
    return Array.isArray(res?.data) ? res.data : [];
  } catch (err) {
    mapCalendarError(err, "read");
  }
}

async function assertWritableCalendar(
  grantId: string,
  calendarId: string,
  client: NylasHttpClient
): Promise<void> {
  const calendars = await listGrantCalendars(grantId, client);
  const cal = calendars.find((c) => c.id === calendarId);
  if (!cal) {
    throw new NotFoundError(
      "Calendar does not belong to this connected mailbox",
      "CALENDAR_NOT_FOUND"
    );
  }
  if (cal.read_only) {
    throw new ForbiddenError(
      "Cannot modify events on a read-only calendar",
      "READ_ONLY_CALENDAR"
    );
  }
}

export async function listGrantEvents(
  grantId: string,
  query: ListEventsQuery,
  client: NylasHttpClient = nylasClient
): Promise<{ events: NylasEvent[]; nextCursor: string | null }> {
  if (!query.calendarId?.trim()) {
    throw new BadRequestError("calendar_id is required");
  }

  const params = new URLSearchParams();
  params.set("calendar_id", query.calendarId);
  params.set("expand_recurring", "true");
  params.set(
    "limit",
    String(Math.min(Math.max(1, Number(query.limit || 50)), 100))
  );

  if (query.start) params.set("start", String(query.start));
  if (query.end) params.set("end", String(query.end));
  if (query.pageToken) params.set("page_token", query.pageToken);

  try {
    const res = await client.request<NylasListEventsResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/events?${params.toString()}`,
      useBearerAuth: true,
    });

    return {
      events: Array.isArray(res?.data) ? res.data : [],
      nextCursor: res?.next_cursor || null,
    };
  } catch (err) {
    mapCalendarError(err, "read");
  }
}

export async function getGrantEventById(
  grantId: string,
  eventId: string,
  calendarId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasEvent> {
  if (!calendarId?.trim()) {
    throw new BadRequestError("calendar_id is required");
  }

  const params = new URLSearchParams({ calendar_id: calendarId });
  try {
    const res = await client.request<NylasEventResponse>({
      method: "GET",
      path: `/v3/grants/${encodeURIComponent(grantId)}/events/${encodeURIComponent(eventId)}?${params.toString()}`,
      useBearerAuth: true,
    });
    if (!res?.data?.id) {
      throw new NotFoundError("Event not found", "CALENDAR_EVENT_NOT_FOUND");
    }
    return res.data;
  } catch (err) {
    mapCalendarError(err, "read");
  }
}

export async function createGrantEvent(
  grantId: string,
  input: UpsertEventInput,
  client: NylasHttpClient = nylasClient
): Promise<NylasEvent> {
  validateEventInput(input);
  await assertWritableCalendar(grantId, input.calendarId, client);

  const params = new URLSearchParams({
    calendar_id: input.calendarId,
    notify_participants: String(input.notifyParticipants ?? true),
  });

  const body: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description?.trim() || undefined,
    location: input.location?.trim() || undefined,
    when: {
      start_time: Math.floor(input.startTime),
      end_time: Math.floor(input.endTime),
      ...(input.timezone ? { start_timezone: input.timezone, end_timezone: input.timezone } : {}),
    },
    participants: (input.participants || []).map((p) => ({
      email: p.email.trim(),
      ...(p.name ? { name: p.name.trim() } : {}),
    })),
  };

  if (input.conferencingProvider) {
    body.conferencing = {
      provider: input.conferencingProvider,
      autocreate: {},
    };
  }

  try {
    const res = await client.request<NylasEventResponse>({
      method: "POST",
      path: `/v3/grants/${encodeURIComponent(grantId)}/events?${params.toString()}`,
      body,
      useBearerAuth: true,
    });
    return res.data;
  } catch (err) {
    mapCalendarError(err, "write");
  }
}

export async function updateGrantEvent(
  grantId: string,
  eventId: string,
  input: UpsertEventInput,
  client: NylasHttpClient = nylasClient
): Promise<NylasEvent> {
  validateEventInput(input);
  await assertWritableCalendar(grantId, input.calendarId, client);

  const params = new URLSearchParams({
    calendar_id: input.calendarId,
    notify_participants: String(input.notifyParticipants ?? true),
  });

  const body: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description?.trim() || undefined,
    location: input.location?.trim() || undefined,
    when: {
      start_time: Math.floor(input.startTime),
      end_time: Math.floor(input.endTime),
      ...(input.timezone ? { start_timezone: input.timezone, end_timezone: input.timezone } : {}),
    },
    participants: (input.participants || []).map((p) => ({
      email: p.email.trim(),
      ...(p.name ? { name: p.name.trim() } : {}),
    })),
  };

  try {
    const res = await client.request<NylasEventResponse>({
      method: "PUT",
      path: `/v3/grants/${encodeURIComponent(grantId)}/events/${encodeURIComponent(eventId)}?${params.toString()}`,
      body,
      useBearerAuth: true,
    });
    return res.data;
  } catch (err) {
    mapCalendarError(err, "write");
  }
}

export async function deleteGrantEvent(
  grantId: string,
  eventId: string,
  calendarId: string,
  notifyParticipants = true,
  client: NylasHttpClient = nylasClient
): Promise<void> {
  if (!calendarId?.trim()) {
    throw new BadRequestError("calendar_id is required");
  }
  await assertWritableCalendar(grantId, calendarId, client);

  const params = new URLSearchParams({
    calendar_id: calendarId,
    notify_participants: String(notifyParticipants),
  });

  try {
    await client.request<unknown>({
      method: "DELETE",
      path: `/v3/grants/${encodeURIComponent(grantId)}/events/${encodeURIComponent(eventId)}?${params.toString()}`,
      useBearerAuth: true,
    });
  } catch (err) {
    mapCalendarError(err, "write");
  }
}
