const REDACTED_KEYS = new Set([
  "apikey",
  "api_key",
  "nylasapikey",
  "client_secret",
  "clientsecret",
  "authorization",
  "code",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "password",
  "passwordhash",
  "jwt_secret",
  "jwtsecret",
  "cookie",
]);

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value && typeof value === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        sanitized[k] = "[REDACTED]";
      } else {
        sanitized[k] = sanitizeValue(v);
      }
    }
    return sanitized;
  }
  return value;
}

type LogLevel = "info" | "warn" | "error" | "debug";

function writeLog(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(meta ? { meta: sanitizeValue(meta) } : {}),
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) =>
    writeLog("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) =>
    writeLog("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) =>
    writeLog("error", event, meta),
  debug: (event: string, meta?: Record<string, unknown>) =>
    writeLog("debug", event, meta),
};
