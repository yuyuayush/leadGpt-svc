import { NextFunction, Request, Response } from "express";
import { mailboxService, MailboxService } from "../services/mailbox.service";
import {
  getGrantMessageById,
  listGrantFolders,
  listGrantMessages,
} from "../services/nylas/nylas-message.service";
import { ListMessagesQuery } from "../types/nylas.types";
import { BadRequestError, UnauthorizedError } from "../utils/errors";

export class MailboxEmailController {
  constructor(private readonly mailboxes: MailboxService = mailboxService) {}

  private parseListMessagesQuery(req: Request): ListMessagesQuery {
    const limitRaw = req.query.limit ? Number(req.query.limit) : 20;
    if (!Number.isFinite(limitRaw) || limitRaw < 1 || limitRaw > 50) {
      throw new BadRequestError("limit must be between 1 and 50");
    }

    const unread =
      req.query.unread === "true"
        ? true
        : req.query.unread === "false"
        ? false
        : undefined;

    const receivedAfter = req.query.received_after
      ? Number(req.query.received_after)
      : undefined;
    const receivedBefore = req.query.received_before
      ? Number(req.query.received_before)
      : undefined;

    if (receivedAfter !== undefined && !Number.isFinite(receivedAfter)) {
      throw new BadRequestError(
        "received_after must be a valid Unix timestamp"
      );
    }
    if (receivedBefore !== undefined && !Number.isFinite(receivedBefore)) {
      throw new BadRequestError(
        "received_before must be a valid Unix timestamp"
      );
    }

    return {
      limit: limitRaw,
      pageToken:
        typeof req.query.page_token === "string"
          ? req.query.page_token
          : undefined,
      inFolder: typeof req.query.in === "string" ? req.query.in : undefined,
      unread,
      subject:
        typeof req.query.subject === "string" ? req.query.subject : undefined,
      from: typeof req.query.from === "string" ? req.query.from : undefined,
      to: typeof req.query.to === "string" ? req.query.to : undefined,
      receivedAfter,
      receivedBefore,
    };
  }

  listMessages = async (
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
      const query = this.parseListMessagesQuery(req);
      const result = await listGrantMessages(mailbox.grantId, query);
      res.status(200).json({
        mailboxEmail: mailbox.emailAddress,
        messages: result.messages,
        nextCursor: result.nextCursor,
      });
    } catch (err) {
      next(err);
    }
  };

  searchMessages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    return this.listMessages(req, res, next);
  };

  getMessage = async (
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
      const message = await getGrantMessageById(
        mailbox.grantId,
        String(req.params.messageId)
      );
      res.status(200).json({ message });
    } catch (err) {
      next(err);
    }
  };

  listFolders = async (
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
      const folders = await listGrantFolders(mailbox.grantId);
      res.status(200).json({ folders });
    } catch (err) {
      next(err);
    }
  };
}

export const mailboxEmailController = new MailboxEmailController();
