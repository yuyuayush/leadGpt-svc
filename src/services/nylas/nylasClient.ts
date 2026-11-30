import { nylasConfig } from "../../config/nylas";
import { NylasErrorBody } from "../../types/nylas.types";
import { NylasApiError } from "../../utils/errors";
import { logger } from "../../utils/logger";

export interface NylasRequestOptions {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  path: string;
  body?: unknown;
  useBearerAuth?: boolean;
  timeoutMs?: number;
}

export class NylasHttpClient {
  private readonly baseUri: string;
  private readonly apiKey: string;
  private readonly defaultTimeoutMs: number;

  constructor(
    baseUri = nylasConfig.apiUri,
    apiKey = nylasConfig.apiKey,
    defaultTimeoutMs = nylasConfig.requestTimeoutMs
  ) {
    this.baseUri = baseUri.replace(/\/$/, "");
    this.apiKey = apiKey;
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  public async request<T>(options: NylasRequestOptions): Promise<T> {
    const url = new URL(options.path, `${this.baseUri}/`);
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (options.useBearerAuth !== false) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    let bodyString: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      bodyString = JSON.stringify(options.body);
    }

    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    let response: Response;

    try {
      response = await fetch(url.toString(), {
        method: options.method,
        headers,
        body: bodyString,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      logger.error("nylas.http_network_error", {
        method: options.method,
        path: options.path,
        isTimeout,
        message: err instanceof Error ? err.message : "Network failure",
      });
      throw new NylasApiError(
        isTimeout
          ? "Nylas API request timed out"
          : "Unable to reach Nylas API",
        503,
        isTimeout ? "NYLAS_TIMEOUT" : "NYLAS_UNREACHABLE",
        true
      );
    }

    const rawText = await response.text();
    let parsed: unknown = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { message: rawText };
      }
    }

    if (!response.ok) {
      const errBody = parsed as NylasErrorBody;
      const providerMessage =
        errBody?.error?.message ||
        errBody?.message ||
        `Nylas API returned status ${response.status}`;
      const isTransient = response.status >= 500 || response.status === 429;

      logger.warn("nylas.http_error", {
        method: options.method,
        path: options.path,
        status: response.status,
        errorType: errBody?.error?.type,
      });

      throw new NylasApiError(
        providerMessage,
        response.status,
        errBody?.error?.type?.toUpperCase() || "NYLAS_API_ERROR",
        isTransient
      );
    }

    return parsed as T;
  }
}

export const nylasClient = new NylasHttpClient();
