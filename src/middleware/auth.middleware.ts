import { NextFunction, Request, Response } from "express";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { UserStatus } from "../constants/enums/user.enums";
import { UserModel } from "../models/user.model";
import { JwtPayload } from "../types/model/user.types";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

export const AUTH_COOKIE_NAME = "chronotask_token";
export const REFRESH_COOKIE_NAME = "chronotask_refresh_token";

function getCookieBaseOptions() {
  const isHttps =
    env.backendUrl.startsWith("https://") ||
    env.frontendUrl.startsWith("https://");
  let isCrossOrigin = false;
  try {
    isCrossOrigin =
      new URL(env.frontendUrl).hostname !== new URL(env.backendUrl).hostname;
  } catch {
    isCrossOrigin = false;
  }

  return {
    httpOnly: true,
    sameSite: isHttps && isCrossOrigin ? ("none" as const) : ("lax" as const),
    secure: isHttps,
    path: "/",
  };
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken?: string
): void {
  const baseOptions = getCookieBaseOptions();

  res.cookie(AUTH_COOKIE_NAME, accessToken, {
    ...baseOptions,
    maxAge: 15 * 60 * 1000, // 15 minutes
  });

  if (refreshToken) {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...baseOptions,
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    });
  }
}

export function clearAuthCookies(res: Response): void {
  const baseOptions = getCookieBaseOptions();

  res.clearCookie(AUTH_COOKIE_NAME, baseOptions);
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions);
}

function extractAccessToken(req: Request): string | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }

  return null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const accessToken = extractAccessToken(req);
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

    let decoded: JwtPayload | null = null;
    let shouldRefreshAccessCookie = false;

    if (accessToken) {
      try {
        decoded = jwt.verify(accessToken, env.jwtSecret) as JwtPayload;
      } catch {
        decoded = null;
      }
    }

    if (!decoded && typeof refreshToken === "string" && refreshToken.trim()) {
      try {
        decoded = jwt.verify(
          refreshToken.trim(),
          env.jwtRefreshSecret
        ) as JwtPayload;
        shouldRefreshAccessCookie = true;
      } catch {
        decoded = null;
      }
    }

    if (!decoded?.sub) {
      throw new UnauthorizedError("Invalid or expired session token");
    }

    const user = await UserModel.findById(decoded.sub).lean();
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedError("Operator account is unavailable");
    }

    if (
      env.allowedOperatorEmail &&
      user.email.toLowerCase() !== env.allowedOperatorEmail
    ) {
      throw new ForbiddenError(
        "Operator is not authorized for this application",
        "OPERATOR_FORBIDDEN"
      );
    }

    if (shouldRefreshAccessCookie) {
      const newAccessToken = jwt.sign(
        { sub: String(user._id), email: user.email, type: "access" },
        env.jwtSecret,
        { expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"] }
      );
      setAuthCookies(res, newAccessToken);
    }

    req.user = {
      id: String(user._id),
      email: user.email,
      name: user.name,
    };

    next();
  } catch (err) {
    next(err);
  }
}
