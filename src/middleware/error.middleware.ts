import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  // Handle Mongoose duplicate key error
  if (
    err &&
    typeof err === "object" &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({
      error: {
        code: "DUPLICATE_RESOURCE",
        message: "A conflicting record already exists.",
      },
    });
    return;
  }

  // Handle Mongoose validation error
  if (
    err &&
    typeof err === "object" &&
    "name" in err &&
    (err as { name?: string }).name === "ValidationError"
  ) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: (err as Error).message,
      },
    });
    return;
  }

  logger.error("http.unhandled_error", {
    message: err instanceof Error ? err.message : "Unknown error",
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected internal error occurred.",
    },
  });
}
