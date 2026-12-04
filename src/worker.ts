import { connectDatabase, disconnectDatabase } from "./config/db";
import { closeRedisClient } from "./config/redis";
import { startWorkers } from "./queues/workers.bootstrap";
import { logger } from "./utils/logger";

async function bootstrapWorker(): Promise<void> {
  await connectDatabase();
  const workers = startWorkers();

  const shutdown = async () => {
    logger.info("worker.shutting_down");
    await workers.stop();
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
