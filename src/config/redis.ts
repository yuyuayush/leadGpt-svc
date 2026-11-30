import Redis from "ioredis";
import { env } from "./env";
import { logger } from "../utils/logger";
import { ServiceUnavailableError } from "../utils/errors";

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3000,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });

    redisClient.on("connect", () => {
      logger.info("redis.connected");
    });

    redisClient.on("error", (err) => {
      logger.error("redis.error", { message: err.message });
    });
  }

  return redisClient;
}

export async function ensureRedisReady(): Promise<Redis> {
  const client = getRedisClient();
  if (client.status !== "ready") {
    try {
      await client.ping();
    } catch {
      throw new ServiceUnavailableError(
        "OAuth state store is temporarily unavailable",
        "REDIS_UNAVAILABLE"
      );
    }
  }
  return client;
}

export async function closeRedisClient(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info("redis.disconnected");
  }
}
