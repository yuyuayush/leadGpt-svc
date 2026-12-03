import { Router } from "express";
import { aiController, AiController } from "../controllers/ai.controller";
import { requireAuth } from "../middleware/auth.middleware";

export class AiRoutes {
  public readonly router: Router;

  constructor(private readonly controller: AiController = aiController) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.use(requireAuth);
    this.router.post("/email-draft", this.controller.generateEmailDraft);
  }
}

export const aiRouter = new AiRoutes().router;
