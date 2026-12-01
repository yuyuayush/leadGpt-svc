import { Router } from "express";
import {
  classificationController,
  ClassificationController,
} from "../controllers/classification.controller";
import { requireAuth } from "../middleware/auth.middleware";

export class ClassificationRoutes {
  public readonly router: Router;

  constructor(
    private readonly controller: ClassificationController = classificationController
  ) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.use(requireAuth);
    this.router.get("/", this.controller.listByMailbox);
    this.router.get("/messages/:messageId", this.controller.getByMessageId);
    this.router.post(
      "/messages/:messageId/reclassify",
      this.controller.reclassifyMessage
    );
    this.router.patch(
      "/messages/:messageId",
      this.controller.updateManualClassification
    );
  }
}

export const classificationRouter = new ClassificationRoutes().router;
