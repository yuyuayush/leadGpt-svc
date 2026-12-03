import { Queue } from "bullmq";
import { bullmqConnection } from "../../config/bullmq";
import { env } from "../../config/env";
import { SendEmailJobPayload } from "../../types/queue.types";
import { OUTREACH_SEND_QUEUE } from "../queue.constants";

export const emailQueue = new Queue<SendEmailJobPayload>(OUTREACH_SEND_QUEUE, {
  connection: bullmqConnection,
  defaultJobOptions: {
    attempts: env.maxSendAttempts,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: 500,
    removeOnFail: 1000,
  },
});
