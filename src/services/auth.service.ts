import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { UserStatus } from "../constants/enums/user.enums";
import { userRepository, UserRepository } from "../repositories/user.repository";
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from "../utils/errors";
import { logger } from "../utils/logger";

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    name: string;
    email: string;
    status: UserStatus;
    lastLoginAt?: Date;
  };
}

export class AuthService {
  constructor(private readonly users: UserRepository = userRepository) {}

  private issueTokenPair(userId: string, email: string) {
    const accessToken = jwt.sign(
      { sub: userId, email, type: "access" },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"] }
    );

    const refreshToken = jwt.sign(
      { sub: userId, email, type: "refresh" },
      env.jwtRefreshSecret,
      { expiresIn: env.jwtRefreshExpiresIn as SignOptions["expiresIn"] }
    );

    return { accessToken, refreshToken };
  }

  async loginOperator(
    emailInput: string,
    password: string
  ): Promise<LoginResult> {
    const email = emailInput.trim().toLowerCase();
    if (!email || !password) {
      throw new BadRequestError("Email and password are required");
    }

    if (env.allowedOperatorEmail && email !== env.allowedOperatorEmail) {
      logger.warn("auth.login_denied_operator", { email });
      throw new ForbiddenError(
        "This email is not authorized as the application operator",
        "OPERATOR_FORBIDDEN"
      );
    }

    const user = await this.users.findByEmailWithPassword(email);
    if (!user) {
      logger.warn("auth.login_failed", { email, reason: "user_not_found" });
      throw new UnauthorizedError("Invalid email or password");
    }

    if (user.status !== UserStatus.ACTIVE) {
      logger.warn("auth.login_failed", { email, reason: "user_disabled" });
      throw new ForbiddenError("Operator account is disabled");
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      logger.warn("auth.login_failed", { email, reason: "invalid_password" });
      throw new UnauthorizedError("Invalid email or password");
    }

    user.lastLoginAt = new Date();
    await user.save();

    const { accessToken, refreshToken } = this.issueTokenPair(
      String(user._id),
      user.email
    );

    logger.info("auth.login_success", { userId: String(user._id) });

    return {
      accessToken,
      refreshToken,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        status: user.status,
        lastLoginAt: user.lastLoginAt,
      },
    };
  }

  async refreshOperatorTokens(
    refreshTokenInput?: string
  ): Promise<LoginResult> {
    if (!refreshTokenInput || typeof refreshTokenInput !== "string") {
      throw new UnauthorizedError("Missing refresh token");
    }

    let decoded: { sub?: string; email?: string };
    try {
      decoded = jwt.verify(
        refreshTokenInput.trim(),
        env.jwtRefreshSecret
      ) as { sub?: string; email?: string };
    } catch {
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    if (!decoded.sub) {
      throw new UnauthorizedError("Invalid refresh token payload");
    }

    const user = await this.users.findActiveById(decoded.sub);
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedError("Operator account is unavailable");
    }

    if (
      env.allowedOperatorEmail &&
      user.email.toLowerCase() !== env.allowedOperatorEmail
    ) {
      throw new ForbiddenError("Operator is not authorized");
    }

    const { accessToken, refreshToken } = this.issueTokenPair(
      String(user._id),
      user.email
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        status: user.status,
        lastLoginAt: user.lastLoginAt,
      },
    };
  }

  async ensureOperatorExists(): Promise<void> {
    const email = env.operatorEmail;
    const existing = await this.users.findByEmail(email);
    if (existing) {
      return;
    }

    const passwordHash = await bcrypt.hash(env.operatorPassword, 12);
    const created = await this.users.createOperator({
      name: env.operatorName,
      email,
      passwordHash,
      status: UserStatus.ACTIVE,
    });

    logger.info("auth.operator_auto_created", {
      userId: String(created._id),
      email,
    });
  }
}

export const authService = new AuthService();
export const ensureOperatorExists = () => authService.ensureOperatorExists();
export const loginOperator = (email: string, password: string) =>
  authService.loginOperator(email, password);
export const refreshOperatorTokens = (token?: string) =>
  authService.refreshOperatorTokens(token);
