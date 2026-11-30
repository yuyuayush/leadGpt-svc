import { Router } from "express";
import {
  mailboxCalendarController,
  MailboxCalendarController,
} from "../controllers/mailbox-calendar.controller";
import {
  mailboxEmailController,
  MailboxEmailController,
} from "../controllers/mailbox-email.controller";
import {
  mailboxController,
  MailboxController,
} from "../controllers/mailbox.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { oauthRateLimiter } from "../middleware/rateLimit.middleware";

export class MailboxRoutes {
  public readonly router: Router;

  constructor(
    private readonly controller: MailboxController = mailboxController,
    private readonly emailController: MailboxEmailController = mailboxEmailController,
    private readonly calendarController: MailboxCalendarController = mailboxCalendarController
  ) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    // Nylas Hosted OAuth
    this.router.get(
      "/nylas/connect",
      oauthRateLimiter,
      requireAuth,
      this.controller.connect
    );
    this.router.get(
      "/nylas/callback",
      oauthRateLimiter,
      this.controller.nylasCallback
    );

    // Mailbox management
    this.router.get("/", requireAuth, this.controller.list);
    this.router.get("/:mailboxId", requireAuth, this.controller.getById);
    this.router.delete("/:mailboxId", requireAuth, this.controller.disconnect);
    this.router.get(
      "/:mailboxId/status",
      requireAuth,
      this.controller.verifyConnection
    );
    this.router.get(
      "/:mailboxId/connection-status",
      requireAuth,
      this.controller.verifyConnection
    );

    // Live Nylas Email Inbox
    this.router.get(
      "/:mailboxId/folders",
      requireAuth,
      this.emailController.listFolders
    );
    this.router.get(
      "/:mailboxId/messages/search",
      requireAuth,
      this.emailController.searchMessages
    );
    this.router.get(
      "/:mailboxId/messages",
      requireAuth,
      this.emailController.listMessages
    );
    this.router.get(
      "/:mailboxId/messages/:messageId",
      requireAuth,
      this.emailController.getMessage
    );

    // Live Nylas Calendar & Events
    this.router.get(
      "/:mailboxId/calendars",
      requireAuth,
      this.calendarController.listCalendars
    );
    this.router.get(
      "/:mailboxId/events",
      requireAuth,
      this.calendarController.listEvents
    );
    this.router.get(
      "/:mailboxId/events/:eventId",
      requireAuth,
      this.calendarController.getEvent
    );
    this.router.post(
      "/:mailboxId/events",
      requireAuth,
      this.calendarController.createEvent
    );
    this.router.put(
      "/:mailboxId/events/:eventId",
      requireAuth,
      this.calendarController.updateEvent
    );
    this.router.delete(
      "/:mailboxId/events/:eventId",
      requireAuth,
      this.calendarController.deleteEvent
    );
  }
}

export const mailboxRouter = new MailboxRoutes().router;
