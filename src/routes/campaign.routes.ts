import { Router } from "express";
import {
  campaignController,
  CampaignController,
} from "../controllers/campaign.controller";
import {
  prospectController,
  ProspectController,
} from "../controllers/prospect.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { csvUploadMiddleware } from "../middleware/upload.middleware";

export class CampaignRoutes {
  public readonly router: Router;

  constructor(
    private readonly campaigns: CampaignController = campaignController,
    private readonly prospects: ProspectController = prospectController
  ) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.use(requireAuth);

    this.router.post("/", this.campaigns.create);
    this.router.get("/", this.campaigns.list);
    this.router.get("/:campaignId", this.campaigns.getById);
    this.router.patch("/:campaignId", this.campaigns.update);
    this.router.post("/:campaignId/activate", this.campaigns.activate);
    this.router.post("/:campaignId/pause", this.campaigns.pause);
    this.router.post("/:campaignId/resume", this.campaigns.resume);
    this.router.post("/:campaignId/stop", this.campaigns.stop);

    this.router.post(
      "/:campaignId/prospects/import",
      csvUploadMiddleware.single("file"),
      this.prospects.importCsv
    );
    this.router.get(
      "/:campaignId/prospects",
      this.prospects.listByCampaign
    );
  }
}

export const campaignRouter = new CampaignRoutes().router;
