import { NextFunction, Request, Response } from "express";
import {
  emailDraftService,
  EmailDraftService,
} from "../services/ai/email-draft.service";
import { UnauthorizedError } from "../utils/errors";

export class AiController {
  constructor(private readonly drafts: EmailDraftService = emailDraftService) {}

  generateEmailDraft = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const draft = await this.drafts.generateDraft(req.body ?? {});
      res.status(200).json({ draft });
    } catch (err) {
      next(err);
    }
  };
}

export const aiController = new AiController();
