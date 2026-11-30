import { Job, Worker } from "bullmq";
import { bullmqConnection } from "../config/bullmq";
import { NYLAS_WEBHOOK_QUEUE } from "../queues/queue.constants";
import { ProcessWebhookJobPayload } from "../queues/webhook.queue";
import { processWebhookEvent } from "../services/webhook/webhook.service";
import { logger } from "../utils/logger";

export function startWebhookWorker(): Worker<ProcessWebhookJobPayload> {
  const worker = new Worker<ProcessWebhookJobPayload>(
    NYLAS_WEBHOOK_QUEUE,
    async (job: Job<ProcessWebhookJobPayload>) => {
      await processWebhookEvent(job.data.webhookEventId);
    },
    {
      connection: bullmqConnection,
      concurrency: 5,
    }
  );

  worker.on("completed", (job) => {
    logger.info("worker.webhook_job_completed", {
      bullmqJobId: job.id,
      webhookEventId: job.data.webhookEventId,
    });
  });

  worker.on("failed", (job, err) => {
    logger.error("worker.webhook_job_failed", {
      bullmqJobId: job?.id,
      webhookEventId: job?.data?.webhookEventId,
      message: err.message,
    });
  });

  return worker;
}
