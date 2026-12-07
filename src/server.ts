import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/db";
import { env } from "./config/env";
import { startNgrokTunnel, stopNgrokTunnel } from "./config/ngrok";
import { closeRedisClient, getRedisClient } from "./config/redis";
import { RunningWorkers, startWorkers } from "./queues/workers.bootstrap";
import { logger } from "./utils/logger";

async function bootstrap(): Promise<void> {
  logger.info("server.env_config", {
    nodeEnv: env.nodeEnv,
    port: env.port,
    frontendUrl: env.frontendUrl,
    backendUrl: env.backendUrl,
    nylasCallbackUrl: env.nylasCallbackUrl,
    dryRun: env.dryRun,
    groqModel: env.groqModel,
    hasGroqKey: Boolean(env.groqApiKey),
    hasNylasApiKey: Boolean(env.nylasApiKey),
    mongoScheme: env.mongodbUri.split("://")[0] || "unknown",
  });

  await connectDatabase();
  getRedisClient();

  const runWorkersInApi = process.env.RUN_WORKERS_IN_API !== "false";
  const workers: RunningWorkers | null = runWorkersInApi ? startWorkers() : null;

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info("server.started", {
      port: env.port,
      nodeEnv: env.nodeEnv,
      workersEmbedded: runWorkersInApi,
    });
    void startNgrokTunnel();
  });

  const shutdown = async () => {
    logger.info("server.shutting_down");
    server.close(async () => {
      if (workers) {
        await workers.stop().catch(() => undefined);
      }
      await stopNgrokTunnel().catch(() => undefined);
      await closeRedisClient().catch(() => undefined);
      await disconnectDatabase().catch(() => undefined);
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  logger.error("server.fatal_startup_error", {
    message: err instanceof Error ? err.message : "Unknown startup error",
  });
  process.exit(1);
});
