import { connectDatabase, disconnectDatabase } from "./config/db";
import { env } from "./config/env";
import { closeRedisClient } from "./config/redis";
import { runQueueReconciliation } from "./queues/email/email.reconciliation";
import { startEmailWorker } from "./queues/email/email.worker";
import { startWebhookWorker } from "./queues/webhook/webhook.worker";
import { logger } from "./utils/logger";

async function bootstrapWorker(): Promise<void> {
  await connectDatabase();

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

  const shutdown = async () => {
    logger.info("worker.shutting_down");
    clearInterval(reconciliationTimer);
    await Promise.allSettled([emailWorker.close(), webhookWorker.close()]);
    await closeRedisClient().catch(() => undefined);
    await disconnectDatabase().catch(() => undefined);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrapWorker().catch((err) => {
  logger.error("worker.fatal_startup_error", {
    message: err instanceof Error ? err.message : "Worker startup failed",
  });
  process.exit(1);
});
