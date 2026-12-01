import { Router } from "express";
import {
  inboxController,
  InboxController,
} from "../controllers/inbox.controller";
import { requireAuth } from "../middleware/auth.middleware";

export class InboxRoutes {
  public readonly router: Router;

  constructor(private readonly controller: InboxController = inboxController) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.use(requireAuth);
    this.router.get("/", this.controller.listReplies);
    this.router.post("/sync", this.controller.syncReplies);
    this.router.get("/:replyId", this.controller.getReply);
    this.router.post("/:replyId/reply", this.controller.replyToMessage);
    this.router.patch(
      "/:replyId/classification",
      this.controller.updateClassification
    );
  }
}

export const inboxRouter = new InboxRoutes().router;
