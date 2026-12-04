import { NextFunction, Request, Response } from "express";
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
} from "../middleware/auth.middleware";
import { authService, AuthService } from "../services/auth.service";
import { BadRequestError } from "../utils/errors";
import { logger } from "../utils/logger";

export class AuthController {
  constructor(private readonly service: AuthService = authService) {}

  signup = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { name, email, password } = req.body ?? {};
      if (
        typeof name !== "string" ||
        typeof email !== "string" ||
        typeof password !== "string"
      ) {
        throw new BadRequestError("Name, email, and password must be strings");
      }

      const result = await this.service.registerUser(name, email, password);
      setAuthCookies(res, result.accessToken, result.refreshToken);

      res.status(201).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  };

  login = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { email, password } = req.body ?? {};
      if (typeof email !== "string" || typeof password !== "string") {
        throw new BadRequestError("Email and password must be strings");
      }

      const result = await this.service.loginOperator(email, password);
      setAuthCookies(res, result.accessToken, result.refreshToken);

      res.status(200).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  };

  refresh = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      const result = await this.service.refreshOperatorTokens(refreshToken);
      setAuthCookies(res, result.accessToken, result.refreshToken);
      res.status(200).json({ user: result.user });
    } catch (err) {
      next(err);
    }
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    clearAuthCookies(res);
    logger.info("auth.logout", { userId: req.user?.id });
    res.status(200).json({ message: "Logged out successfully" });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json({ user: req.user });
  };
}

export const authController = new AuthController();
