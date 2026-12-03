import { NextFunction, Request, Response } from "express";
import { requestCounter, requestDuration } from "../config/metrics";

export const metricsMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.path === "/metrics") {
    next();
    return;
  }

  const startTime = process.hrtime.bigint();

  res.on("finish", () => {
    const duration = Number(process.hrtime.bigint() - startTime) / 1e9;
    const route = req.route?.path
      ? `${req.baseUrl || ""}${req.route.path}`
      : req.path;

    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };

    requestCounter.inc(labels);
    requestDuration.observe(labels, duration);
  });

  next();
};
