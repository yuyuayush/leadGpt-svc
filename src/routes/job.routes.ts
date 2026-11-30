import { Router } from "express";
import { jobController, JobController } from "../controllers/job.controller";
import { requireAuth } from "../middleware/auth.middleware";

export class JobRoutes {
  public readonly router: Router;

  constructor(private readonly controller: JobController = jobController) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.use(requireAuth);
    this.router.get("/", this.controller.listJobs);
    this.router.get("/:id", this.controller.getJob);
    this.router.post("/:id/retry", this.controller.retryJob);
  }
}

export const jobRouter = new JobRoutes().router;
