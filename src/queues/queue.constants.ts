export const OUTREACH_SEND_QUEUE = "outreach-send-queue";
export const NYLAS_WEBHOOK_QUEUE = "nylas-webhook-queue";

export function buildSendBullmqJobId(sendJobId: string): string {
  // BullMQ job IDs must not contain colons
  return `send_${sendJobId}`;
}

export function buildWebhookBullmqJobId(webhookEventId: string): string {
  return `wh_${webhookEventId}`;
}
