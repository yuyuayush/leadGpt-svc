import { env } from "../config/env";
import { logger } from "../utils/logger";
import { runQueueReconciliation } from "./email/email.reconciliation";
import { startEmailWorker } from "./email/email.worker";
import { startWebhookWorker } from "./webhook/webhook.worker";

export interface RunningWorkers {
  stop: () => Promise<void>;
}

export function startWorkers(): RunningWorkers {
  const emailWorker = startEmailWorker();
  const webhookWorker = startWebhookWorker();

  const reconciliationTimer = setInterval(() => {
    runQueueReconciliation().catch((err) => {
      logger.error("reconciliation.error", {
        message: err instanceof Error ? err.message : "Reconciliation failed",
      });
    });
  }, env.reconciliationIntervalMs);

  logger.info("worker.started", {
    concurrency: env.workerConcurrency,
    dryRun: env.dryRun,
  });

  return {
    stop: async () => {
      clearInterval(reconciliationTimer);
      await Promise.allSettled([emailWorker.close(), webhookWorker.close()]);
    },
  };
}
