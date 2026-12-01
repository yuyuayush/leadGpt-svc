import { nylasConfig } from "../../config/nylas";
import {
  GrantStatus,
  MailboxProvider,
} from "../../constants/enums/mailbox.enums";
import {
  NylasGrantData,
  NylasGrantResponse,
  NylasTokenExchangeRequest,
  NylasTokenExchangeResponse,
  StateStore,
} from "../../types/nylas.types";
import {
  BadGatewayError,
  BadRequestError,
  NylasApiError,
} from "../../utils/errors";
import { logger } from "../../utils/logger";
import { NylasHttpClient, nylasClient } from "./nylasClient";
import { createOAuthState } from "./oauthState.service";

export function validateProvider(providerInput?: string): MailboxProvider {
  const normalized = (providerInput || "").trim().toLowerCase();
  if (
    !nylasConfig.allowedProviders.includes(normalized as MailboxProvider)
  ) {
    throw new BadRequestError(
      `Unsupported OAuth provider. Allowed providers: ${nylasConfig.allowedProviders.join(", ")}`,
      "UNSUPPORTED_PROVIDER"
    );
  }
  return normalized as MailboxProvider;
}

export async function generateAuthorizationUrl(
  userId: string,
  providerInput?: string,
  returnPath?: string,
  stateStore?: StateStore
): Promise<{ authorizationUrl: string; provider: MailboxProvider }> {
  const provider = validateProvider(providerInput);
  const state = await createOAuthState(userId, provider, returnPath, stateStore);

  const authUrl = new URL("/v3/connect/auth", `${nylasConfig.apiUri}/`);
  const params = new URLSearchParams({
    client_id: nylasConfig.clientId,
    redirect_uri: nylasConfig.callbackUrl,
    response_type: "code",
    provider,
    state,
  });
  authUrl.search = params.toString();

  logger.info("oauth.initiation", { userId, provider });

  return {
    authorizationUrl: authUrl.toString(),
    provider,
  };
}

export async function exchangeCodeForGrant(
  code: string,
  client: NylasHttpClient = nylasClient
): Promise<{ grantId: string }> {
  if (!code || !code.trim()) {
    throw new BadRequestError(
      "Missing authorization code",
      "MISSING_AUTH_CODE"
    );
  }

  const payload: NylasTokenExchangeRequest = {
    client_id: nylasConfig.clientId,
    client_secret: nylasConfig.apiKey,
    grant_type: "authorization_code",
    code: code.trim(),
    redirect_uri: nylasConfig.callbackUrl,
  };

  const response = await client.request<NylasTokenExchangeResponse>({
    method: "POST",
    path: "/v3/connect/token",
    body: payload,
    useBearerAuth: false,
  });

  if (!response?.grant_id || typeof response.grant_id !== "string") {
    logger.error("oauth.token_exchange_invalid_response");
    throw new BadGatewayError(
      "Nylas token exchange response did not include a valid grant_id",
      "INVALID_TOKEN_RESPONSE"
    );
  }

  logger.info("oauth.token_exchange_success", { grantId: response.grant_id });
  return { grantId: response.grant_id };
}

export async function verifyAndFetchGrant(
  grantId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasGrantData> {
  const response = await client.request<NylasGrantResponse>({
    method: "GET",
    path: `/v3/grants/${encodeURIComponent(grantId)}`,
    useBearerAuth: true,
  });

  const grant = response?.data;
  if (!grant || !grant.id || !grant.email) {
    logger.error("nylas.grant_verification_incomplete", { grantId });
    throw new BadGatewayError(
      "Nylas grant response is missing required fields",
      "GRANT_VERIFICATION_FAILED"
    );
  }

  if (grant.grant_status !== GrantStatus.VALID) {
    logger.warn("nylas.grant_invalid_status", {
      grantId: grant.id,
      grantStatus: grant.grant_status,
    });
    throw new BadRequestError(
      "Connected Nylas grant is not valid",
      "INVALID_GRANT"
    );
  }

  logger.info("nylas.grant_verified", {
    grantId: grant.id,
    provider: grant.provider,
    grantStatus: grant.grant_status,
  });

  return grant;
}

export async function fetchGrantRaw(
  grantId: string,
  client: NylasHttpClient = nylasClient
): Promise<NylasGrantData> {
  const response = await client.request<NylasGrantResponse>({
    method: "GET",
    path: `/v3/grants/${encodeURIComponent(grantId)}`,
    useBearerAuth: true,
  });

  if (!response?.data?.id) {
    throw new BadGatewayError(
      "Nylas grant response is incomplete",
      "GRANT_VERIFICATION_FAILED"
    );
  }
  return response.data;
}

export async function revokeNylasGrant(
  grantId: string,
  client: NylasHttpClient = nylasClient
): Promise<{ revokedRemote: boolean }> {
  try {
    await client.request<unknown>({
      method: "DELETE",
      path: `/v3/grants/${encodeURIComponent(grantId)}`,
      useBearerAuth: true,
    });
    logger.info("nylas.grant_revoked", { grantId });
    return { revokedRemote: true };
  } catch (err) {
    if (err instanceof NylasApiError && err.providerStatus === 404) {
      logger.warn("nylas.grant_already_deleted", { grantId });
      return { revokedRemote: false };
    }
    throw err;
  }
}
