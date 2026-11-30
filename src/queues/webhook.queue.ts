import { Queue } from "bullmq";
import { bullmqConnection } from "../config/bullmq";
import { NYLAS_WEBHOOK_QUEUE } from "./queue.constants";

export interface ProcessWebhookJobPayload {
  webhookEventId: string;
}

export const webhookQueue = new Queue<ProcessWebhookJobPayload>(
  NYLAS_WEBHOOK_QUEUE,
  {
    connection: bullmqConnection,
    defaultJobOptions: {
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 2000,
      },
      removeOnComplete: 500,
      removeOnFail: 1000,
    },
  }
);
