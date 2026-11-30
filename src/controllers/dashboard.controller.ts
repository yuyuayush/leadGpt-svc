import { NextFunction, Request, Response } from "express";
import {
  dashboardService,
  DashboardService,
} from "../services/dashboard.service";
import { UnauthorizedError } from "../utils/errors";

export class DashboardController {
  constructor(private readonly service: DashboardService = dashboardService) {}

  getStats = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const data = await this.service.getDashboardStats(req.user.id);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };
}

export const dashboardController = new DashboardController();
