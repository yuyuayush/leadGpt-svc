import { NextFunction, Request, Response } from "express";
import { inboxService, InboxService } from "../services/inbox.service";
import { UnauthorizedError } from "../utils/errors";

export class InboxController {
  constructor(private readonly service: InboxService = inboxService) {}

  listReplies = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const classification =
        typeof req.query.classification === "string"
          ? req.query.classification
          : undefined;
      const replies = await this.service.listInboxReplies(
        req.user.id,
        classification
      );
      res.status(200).json({ replies });
    } catch (err) {
      next(err);
    }
  };

  getReply = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const reply = await this.service.getInboxReplyById(
        req.user.id,
        String(req.params.replyId)
      );
      res.status(200).json({ reply });
    } catch (err) {
      next(err);
    }
  };

  syncReplies = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const result = await this.service.syncRepliesFromNylas(req.user.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}

export const inboxController = new InboxController();
