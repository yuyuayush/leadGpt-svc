import express, { Router } from "express";
import {
  webhookController,
  WebhookController,
} from "../controllers/webhook.controller";

export class WebhookRoutes {
  public readonly router: Router;

  constructor(
    private readonly controller: WebhookController = webhookController
  ) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.get("/nylas", this.controller.handshake);
    this.router.post(
      "/nylas",
      express.raw({ type: "application/json" }),
      this.controller.handleEvent
    );
  }
}

export const webhookRouter = new WebhookRoutes().router;
