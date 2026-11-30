import { NextFunction, Request, Response } from "express";
import { mailboxService, MailboxService } from "../services/mailbox.service";
import {
  createGrantEvent,
  deleteGrantEvent,
  getGrantEventById,
  listGrantCalendars,
  listGrantEvents,
  updateGrantEvent,
} from "../services/nylas/nylas-calendar.service";
import { BadRequestError, UnauthorizedError } from "../utils/errors";

export class MailboxCalendarController {
  constructor(private readonly mailboxes: MailboxService = mailboxService) {}

  listCalendars = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const calendars = await listGrantCalendars(mailbox.grantId);
      res.status(200).json({
        mailboxEmail: mailbox.emailAddress,
        calendars,
      });
    } catch (err) {
      next(err);
    }
  };

  listEvents = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const calendarId =
        typeof req.query.calendar_id === "string" ? req.query.calendar_id : "";
      if (!calendarId) {
        throw new BadRequestError("calendar_id query parameter is required");
      }

      const start = req.query.start ? Number(req.query.start) : undefined;
      const end = req.query.end ? Number(req.query.end) : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const pageToken =
        typeof req.query.page_token === "string"
          ? req.query.page_token
          : undefined;

      const result = await listGrantEvents(mailbox.grantId, {
        calendarId,
        start,
        end,
        limit,
        pageToken,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  getEvent = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const calendarId =
        typeof req.query.calendar_id === "string" ? req.query.calendar_id : "";
      const event = await getGrantEventById(
        mailbox.grantId,
        String(req.params.eventId),
        calendarId
      );
      res.status(200).json({ event });
    } catch (err) {
      next(err);
    }
  };

  createEvent = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const event = await createGrantEvent(mailbox.grantId, req.body);
      res.status(201).json({ event });
    } catch (err) {
      next(err);
    }
  };

  updateEvent = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const event = await updateGrantEvent(
        mailbox.grantId,
        String(req.params.eventId),
        req.body
      );
      res.status(200).json({ event });
    } catch (err) {
      next(err);
    }
  };

  deleteEvent = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const mailbox = await this.mailboxes.requireConnectedOwnedMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      const calendarId =
        typeof req.query.calendar_id === "string" ? req.query.calendar_id : "";
      const notifyParticipants = req.query.notify_participants !== "false";

      await deleteGrantEvent(
        mailbox.grantId,
        String(req.params.eventId),
        calendarId,
        notifyParticipants
      );
      res.status(200).json({ deleted: true });
    } catch (err) {
      next(err);
    }
  };
}

export const mailboxCalendarController = new MailboxCalendarController();
