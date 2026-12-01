import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import {
  ingestNylasWebhook,
  verifyNylasSignature,
} from "../services/webhook/webhook.service";
import { NylasWebhookPayload } from "../types/nylas.types";
import { logger } from "../utils/logger";

export class WebhookController {
  handshake = async (req: Request, res: Response): Promise<void> => {
    const challenge =
      typeof req.query.challenge === "string" ? req.query.challenge : "";
    if (!challenge) {
      res.status(400).send("Missing challenge parameter");
      return;
    }
    res.status(200).type("text/plain").send(challenge);
  };

  handleEvent = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rawBody = req.body as Buffer;
      const signature = req.headers["x-nylas-signature"];
      const sigStr = Array.isArray(signature) ? signature[0] : signature;

      if (!env.nylasWebhookSecret && env.nodeEnv === "production") {
        logger.error("webhook.missing_secret_in_production");
        res.status(500).json({ error: "Webhook secret is not configured" });
        return;
      }

      if (env.nylasWebhookSecret) {
        const valid = verifyNylasSignature(rawBody, sigStr);
        if (!valid) {
          logger.warn("webhook.invalid_signature");
          res.status(401).json({ error: "Invalid webhook signature" });
          return;
        }
      }

      const payload = JSON.parse(
        rawBody.toString("utf8")
      ) as NylasWebhookPayload;
      if (!payload?.type) {
        res.status(400).json({ error: "Invalid webhook payload" });
        return;
      }

      const result = await ingestNylasWebhook(payload);
      res.status(200).json({ received: true, ...result });
    } catch (err) {
      next(err);
    }
  };
}

export const webhookController = new WebhookController();
