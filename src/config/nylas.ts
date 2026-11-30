import { env } from "./env";
import { MailboxProvider } from "../constants/enums/mailbox.enums";

export const nylasConfig = {
  apiUri: env.nylasApiUri,
  clientId: env.nylasClientId,
  apiKey: env.nylasApiKey,
  callbackUrl: env.nylasCallbackUrl,
  requestTimeoutMs: env.nylasRequestTimeoutMs,
  allowedProviders: [MailboxProvider.GOOGLE] as readonly MailboxProvider[],
  oauthStateTtlSeconds: 600,
  approvedReturnPaths: ["/settings/mailboxes"] as readonly string[],
} as const;
