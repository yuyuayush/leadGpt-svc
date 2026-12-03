import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/error.middleware";
import { AiRoutes } from "./routes/ai.routes";
import { AuthRoutes } from "./routes/auth.routes";
import { CampaignRoutes } from "./routes/campaign.routes";
import { ClassificationRoutes } from "./routes/classification.routes";
import { DashboardRoutes } from "./routes/dashboard.routes";
import { InboxRoutes } from "./routes/inbox.routes";
import { JobRoutes } from "./routes/job.routes";
import { MailboxRoutes } from "./routes/mailbox.routes";
import { WebhookRoutes } from "./routes/webhook.routes";
import { register } from "./config/metrics";
import { metricsMiddleware } from "./middleware/metrics.middleware";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());

  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );

  // Mount webhooks before express.json() so raw Buffer is preserved for HMAC verification
  app.use("/api/v1/webhooks", new WebhookRoutes().router);

  app.use(express.json());
  app.use(cookieParser());
  app.use(metricsMiddleware);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "chronotask-backend" });
  });
  app.get("/metrics", async (_req, res, next) => {
    try {
      res.set("Content-Type", register.contentType);
      res.end(await register.metrics());
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/v1/ai", new AiRoutes().router);
  app.use("/api/v1/auth", new AuthRoutes().router);
  app.use("/api/v1/mailboxes", new MailboxRoutes().router);
  app.use("/api/v1/campaigns", new CampaignRoutes().router);
  app.use("/api/v1/dashboard", new DashboardRoutes().router);
  app.use("/api/v1/inbox", new InboxRoutes().router);
  app.use("/api/v1/classifications", new ClassificationRoutes().router);
  app.use("/api/v1/jobs", new JobRoutes().router);

  app.use(errorHandler);

  return app;
}
