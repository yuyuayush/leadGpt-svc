import { NextFunction, Request, Response } from "express";
import {
  campaignService,
  CampaignService,
} from "../services/campaign.service";
import { UnauthorizedError } from "../utils/errors";

export class CampaignController {
  constructor(private readonly service: CampaignService = campaignService) {}

  create = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const campaign = await this.service.createCampaign(req.user.id, req.body);
      res.status(201).json({ campaign });
    } catch (err) {
      next(err);
    }
  };

  list = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const campaigns = await this.service.listCampaigns(req.user.id);
      res.status(200).json({ campaigns });
    } catch (err) {
      next(err);
    }
  };

  getById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const campaign = await this.service.getCampaignById(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json({ campaign });
    } catch (err) {
      next(err);
    }
  };

  update = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const campaign = await this.service.updateCampaign(
        req.user.id,
        String(req.params.campaignId),
        req.body
      );
      res.status(200).json({ campaign });
    } catch (err) {
      next(err);
    }
  };

  activate = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const result = await this.service.activateCampaign(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  stop = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const result = await this.service.stopCampaign(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  pause = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const result = await this.service.pauseCampaign(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  resume = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const result = await this.service.resumeCampaign(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}

export const campaignController = new CampaignController();
