import { NextFunction, Request, Response } from "express";
import { jobService, JobService } from "../services/job.service";
import { UnauthorizedError } from "../utils/errors";

export class JobController {
  constructor(private readonly service: JobService = jobService) {}

  listJobs = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const status =
        typeof req.query.status === "string" ? req.query.status : undefined;
      const jobs = await this.service.listSendJobs(req.user.id, status);
      res.status(200).json({ jobs });
    } catch (err) {
      next(err);
    }
  };

  getJob = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const job = await this.service.getSendJobById(
        req.user.id,
        String(req.params.id)
      );
      res.status(200).json({ job });
    } catch (err) {
      next(err);
    }
  };

  retryJob = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const job = await this.service.retrySendJob(
        req.user.id,
        String(req.params.id)
      );
      res.status(200).json({ job });
    } catch (err) {
      next(err);
    }
  };
}

export const jobController = new JobController();
