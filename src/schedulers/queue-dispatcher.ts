import { Types } from "mongoose";
import {
  DispatchStatus,
  SendJobStatus,
} from "../constants/enums/sendJob.enums";
import { SendJobModel } from "../models/sendJob.model";
import { ISendJob } from "../types/model/sendJob.types";
import { logger } from "../utils/logger";
import { emailQueue } from "../queues/email.queue";
import { buildSendBullmqJobId } from "../queues/queue.constants";

export async function dispatchSendJob(sendJob: ISendJob): Promise<boolean> {
  const sendJobId = String(sendJob._id);
  const bullmqJobId = buildSendBullmqJobId(sendJobId);
  const delay = Math.max(0, sendJob.dueAt.getTime() - Date.now());

  try {
    await emailQueue.add(
      "send-email",
      { sendJobId },
      {
        jobId: bullmqJobId,
        delay,
      }
    );

    await SendJobModel.updateOne(
      {
        _id: sendJob._id,
        status: { $in: [SendJobStatus.SCHEDULED, SendJobStatus.RETRYING] },
      },
      {
        $set: {
          dispatchStatus: DispatchStatus.DISPATCHED,
          status: SendJobStatus.QUEUED,
          bullmqJobId,
        },
      }
    );

    logger.info("queue.send_job_dispatched", {
      sendJobId,
      bullmqJobId,
      delayMs: delay,
    });
    return true;
  } catch (err) {
    logger.error("queue.send_job_dispatch_failed", {
      sendJobId,
      message: err instanceof Error ? err.message : "Dispatch failed",
    });
    return false;
  }
}

export async function dispatchPendingSendJobs(limit = 100): Promise<number> {
  const pendingJobs = await SendJobModel.find({
    dispatchStatus: DispatchStatus.PENDING,
    status: { $in: [SendJobStatus.SCHEDULED, SendJobStatus.RETRYING] },
  })
    .sort({ dueAt: 1 })
    .limit(limit);

  let dispatched = 0;
  for (const job of pendingJobs) {
    const ok = await dispatchSendJob(job);
    if (ok) dispatched += 1;
  }
  return dispatched;
}

export async function cancelRemainingSendJobsForProspect(
  campaignProspectId: Types.ObjectId | string
): Promise<number> {
  const cpId =
    typeof campaignProspectId === "string"
      ? new Types.ObjectId(campaignProspectId)
      : campaignProspectId;

  const cancellableStatuses = [
    SendJobStatus.SCHEDULED,
    SendJobStatus.QUEUED,
    SendJobStatus.RETRYING,
  ];

  const jobsToCancel = await SendJobModel.find({
    campaignProspectId: cpId,
    status: { $in: cancellableStatuses },
  });

  if (jobsToCancel.length === 0) {
    return 0;
  }

  const now = new Date();
  const result = await SendJobModel.updateMany(
    {
      _id: { $in: jobsToCancel.map((j) => j._id) },
      status: { $in: cancellableStatuses },
    },
    {
      $set: {
        status: SendJobStatus.CANCELLED,
        cancelledAt: now,
      },
    }
  );

  // Best-effort removal from BullMQ delayed/waiting queue
  for (const job of jobsToCancel) {
    const bullId = job.bullmqJobId || buildSendBullmqJobId(String(job._id));
    try {
      const bullJob = await emailQueue.getJob(bullId);
      if (bullJob) {
        await bullJob.remove();
      }
    } catch (err) {
      logger.warn("queue.remove_cancelled_job_failed", {
        sendJobId: String(job._id),
        bullmqJobId: bullId,
        message: err instanceof Error ? err.message : "Remove failed",
      });
    }
  }

  logger.info("queue.cancelled_prospect_jobs", {
    campaignProspectId: String(cpId),
    cancelledCount: result.modifiedCount,
  });

  return result.modifiedCount;
}

export async function cancelRemainingSendJobsForCampaign(
  campaignId: Types.ObjectId | string
): Promise<number> {
  const cId =
    typeof campaignId === "string"
      ? new Types.ObjectId(campaignId)
      : campaignId;

  const cancellableStatuses = [
    SendJobStatus.SCHEDULED,
    SendJobStatus.QUEUED,
    SendJobStatus.RETRYING,
  ];

  const jobsToCancel = await SendJobModel.find({
    campaignId: cId,
    status: { $in: cancellableStatuses },
  });

  if (jobsToCancel.length === 0) {
    return 0;
  }

  const now = new Date();
  const result = await SendJobModel.updateMany(
    {
      _id: { $in: jobsToCancel.map((j) => j._id) },
      status: { $in: cancellableStatuses },
    },
    {
      $set: {
        status: SendJobStatus.CANCELLED,
        cancelledAt: now,
        lastError: "Campaign stopped manually by operator",
      },
    }
  );

  for (const job of jobsToCancel) {
    const bullId = job.bullmqJobId || buildSendBullmqJobId(String(job._id));
    try {
      const bullJob = await emailQueue.getJob(bullId);
      if (bullJob) {
        await bullJob.remove();
      }
    } catch (err) {
      logger.warn("queue.remove_cancelled_campaign_job_failed", {
        sendJobId: String(job._id),
        bullmqJobId: bullId,
        message: err instanceof Error ? err.message : "Remove failed",
      });
    }
  }

  logger.info("queue.cancelled_campaign_jobs", {
    campaignId: String(cId),
    cancelledCount: result.modifiedCount,
  });

  return result.modifiedCount;
}
