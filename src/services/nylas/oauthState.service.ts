import crypto from "crypto";
import { nylasConfig } from "../../config/nylas";
import { ensureRedisReady } from "../../config/redis";
import { MailboxProvider } from "../../constants/enums/mailbox.enums";
import { OAuthStatePayload } from "../../types/nylas.types";
import {
  BadRequestError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../../utils/errors";
import { logger } from "../../utils/logger";

const STATE_KEY_PREFIX = "nylas:oauth:state:";

const ATOMIC_GETDEL_LUA = `
local val = redis.call("GET", KEYS[1])
if val then
  redis.call("DEL", KEYS[1])
end
return val
`;

export interface StateStore {
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  getAndDelete(key: string): Promise<string | null>;
}

const defaultRedisStateStore: StateStore = {
  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    const redis = await ensureRedisReady();
    await redis.set(key, value, "EX", ttlSeconds);
  },
  async getAndDelete(key: string): Promise<string | null> {
    const redis = await ensureRedisReady();
    if (typeof redis.getdel === "function") {
      try {
        return await redis.getdel(key);
      } catch {
        // Fallback to Lua script for older Redis servers (< 6.2)
      }
    }
    const result = await redis.eval(ATOMIC_GETDEL_LUA, 1, key);
    return typeof result === "string" ? result : null;
  },
};

export function validateApprovedReturnPath(returnPath?: string): string {
  if (!returnPath) {
    return nylasConfig.approvedReturnPaths[0];
  }
  const trimmed = returnPath.trim();
  if (!nylasConfig.approvedReturnPaths.includes(trimmed)) {
    throw new BadRequestError(
      "Unapproved OAuth return destination",
      "INVALID_RETURN_PATH"
    );
  }
  return trimmed;
}

export async function createOAuthState(
  userId: string,
  provider: MailboxProvider,
  returnPath?: string,
  store: StateStore = defaultRedisStateStore
): Promise<string> {
  const approvedPath = validateApprovedReturnPath(returnPath);
  const state = crypto.randomBytes(32).toString("base64url");
  const payload: OAuthStatePayload = {
    userId,
    provider,
    returnPath: approvedPath,
    createdAt: Date.now(),
  };

  try {
    await store.set(
      `${STATE_KEY_PREFIX}${state}`,
      JSON.stringify(payload),
      nylasConfig.oauthStateTtlSeconds
    );
  } catch (err) {
    if (err instanceof ServiceUnavailableError) throw err;
    logger.error("oauth.state_store_write_failed", {
      message: err instanceof Error ? err.message : "Redis write failed",
    });
    throw new ServiceUnavailableError(
      "OAuth state store is temporarily unavailable",
      "REDIS_UNAVAILABLE"
    );
  }

  return state;
}

export async function consumeOAuthState(
  state: string,
  store: StateStore = defaultRedisStateStore
): Promise<OAuthStatePayload> {
  if (!state || typeof state !== "string" || state.length < 16) {
    logger.warn("oauth.state_validation_failed", { reason: "malformed_state" });
    throw new UnauthorizedError(
      "Invalid or missing OAuth state",
      "INVALID_OAUTH_STATE"
    );
  }

  let raw: string | null;
  try {
    raw = await store.getAndDelete(`${STATE_KEY_PREFIX}${state}`);
  } catch (err) {
    if (err instanceof ServiceUnavailableError) throw err;
    logger.error("oauth.state_store_read_failed", {
      message: err instanceof Error ? err.message : "Redis read failed",
    });
    throw new ServiceUnavailableError(
      "OAuth state store is temporarily unavailable",
      "REDIS_UNAVAILABLE"
    );
  }

  if (!raw) {
    logger.warn("oauth.state_validation_failed", {
      reason: "missing_expired_or_reused",
    });
    throw new UnauthorizedError(
      "OAuth state is expired, unknown, or already used",
      "EXPIRED_OR_REUSED_STATE"
    );
  }

  try {
    const parsed = JSON.parse(raw) as OAuthStatePayload;
    if (!parsed.userId || !parsed.provider) {
      throw new Error("Incomplete OAuth state payload");
    }
    return parsed;
  } catch {
    logger.warn("oauth.state_validation_failed", { reason: "corrupt_payload" });
    throw new UnauthorizedError(
      "OAuth state payload is invalid",
      "INVALID_OAUTH_STATE"
    );
  }
}
