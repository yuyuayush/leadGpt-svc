import {
  DispatchStatus,
  SendJobStatus,
} from "../constants/enums/sendJob.enums";
import { SendJobModel } from "../models/sendJob.model";
import { emailQueue } from "../queues/email.queue";
import { buildSendBullmqJobId } from "../queues/queue.constants";
import { logger } from "../utils/logger";
import { dispatchPendingSendJobs, dispatchSendJob } from "./queue-dispatcher";

/**
 * Reconciles MongoDB authoritative SendJob records with BullMQ/Redis:
 * 1. Dispatches any SendJobs still marked `dispatchStatus: "pending"`.
 * 2. Restores `queued` SendJobs that are missing from Redis.
 * 3. Marks expired `processing` leases (`leaseUntil < now`) as `unknown` so
 *    ambiguous provider outcomes are never blindly retried into duplicate sends.
 */
export async function runQueueReconciliation(): Promise<{
  dispatchedPending: number;
  restoredMissing: number;
  expiredLeases: number;
}> {
  const dispatchedPending = await dispatchPendingSendJobs(100);

  let restoredMissing = 0;
  const queuedJobs = await SendJobModel.find({
    status: SendJobStatus.QUEUED,
    dispatchStatus: DispatchStatus.DISPATCHED,
  }).limit(100);

  for (const job of queuedJobs) {
    const bullId = job.bullmqJobId || buildSendBullmqJobId(String(job._id));
    try {
      const existing = await emailQueue.getJob(bullId);
      if (!existing) {
        const ok = await dispatchSendJob(job);
        if (ok) restoredMissing += 1;
      }
    } catch (err) {
      logger.warn("reconciliation.check_job_failed", {
        sendJobId: String(job._id),
        message: err instanceof Error ? err.message : "Check failed",
      });
    }
  }

  const now = new Date();
  const expiredResult = await SendJobModel.updateMany(
    {
      status: SendJobStatus.PROCESSING,
      leaseUntil: { $lt: now },
    },
    {
      $set: {
        status: SendJobStatus.UNKNOWN,
        lastError:
          "Worker lease expired during processing; outcome with provider is uncertain and requires manual review.",
      },
    }
  );

  const expiredLeases = expiredResult.modifiedCount;

  if (dispatchedPending > 0 || restoredMissing > 0 || expiredLeases > 0) {
    logger.info("reconciliation.completed", {
      dispatchedPending,
      restoredMissing,
      expiredLeases,
    });
  }

  return { dispatchedPending, restoredMissing, expiredLeases };
}
