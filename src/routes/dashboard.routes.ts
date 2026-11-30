import { Router } from "express";
import {
  dashboardController,
  DashboardController,
} from "../controllers/dashboard.controller";
import { requireAuth } from "../middleware/auth.middleware";

export class DashboardRoutes {
  public readonly router: Router;

  constructor(
    private readonly controller: DashboardController = dashboardController
  ) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.get("/stats", requireAuth, this.controller.getStats);
  }
}

export const dashboardRouter = new DashboardRoutes().router;
