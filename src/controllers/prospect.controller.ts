import { NextFunction, Request, Response } from "express";
import {
  prospectService,
  ProspectService,
} from "../services/prospect.service";
import { BadRequestError, UnauthorizedError } from "../utils/errors";

export class ProspectController {
  constructor(private readonly service: ProspectService = prospectService) {}

  importCsv = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      if (!req.file?.buffer) {
        throw new BadRequestError("CSV file is required under field 'file'");
      }

      const summary = await this.service.importProspectsToCampaign(
        req.user.id,
        String(req.params.campaignId),
        req.file.buffer
      );
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  };

  listByCampaign = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const prospects = await this.service.listCampaignProspects(
        req.user.id,
        String(req.params.campaignId)
      );
      res.status(200).json({ prospects });
    } catch (err) {
      next(err);
    }
  };
}

export const prospectController = new ProspectController();
