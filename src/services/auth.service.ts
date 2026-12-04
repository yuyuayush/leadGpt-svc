import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { UserStatus } from "../constants/enums/user.enums";
import { userRepository, UserRepository } from "../repositories/user.repository";
import { LoginResult } from "../types/model/user.types";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "../utils/errors";
import { logger } from "../utils/logger";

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

  async registerUser(
    nameInput: string,
    emailInput: string,
    password: string
  ): Promise<LoginResult> {
    const name = nameInput.trim();
    const email = emailInput.trim().toLowerCase();

    if (!name || name.length > 120) {
      throw new BadRequestError("Name is required (max 120 characters)");
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestError("Valid email address is required");
    }
    if (!password || password.length < 8) {
      throw new BadRequestError("Password must be at least 8 characters");
    }

    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw new ConflictError(
        "An account with this email already exists",
        "EMAIL_ALREADY_EXISTS"
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const created = await this.users.createOperator({
      name,
      email,
      passwordHash,
      status: UserStatus.ACTIVE,
    });

    const { accessToken, refreshToken } = this.issueTokenPair(
      String(created._id),
      created.email
    );

    logger.info("auth.signup_success", { userId: String(created._id) });

    return {
      accessToken,
      refreshToken,
      user: {
        id: String(created._id),
        name: created.name,
        email: created.email,
        status: created.status,
        lastLoginAt: created.lastLoginAt,
      },
    };
  }

  async loginOperator(
    emailInput: string,
    password: string
  ): Promise<LoginResult> {
    const email = emailInput.trim().toLowerCase();
    if (!email || !password) {
      throw new BadRequestError("Email and password are required");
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
    const email = env.operatorEmail.trim().toLowerCase();
    const existing = await this.users.findByEmailWithPassword(email);
    if (existing) {
      let dirty = false;
      if (existing.name !== env.operatorName) {
        existing.name = env.operatorName;
        dirty = true;
      }
      if (existing.status !== UserStatus.ACTIVE) {
        existing.status = UserStatus.ACTIVE;
        dirty = true;
      }
      const matches =
        existing.passwordHash &&
        (await bcrypt.compare(env.operatorPassword, existing.passwordHash));
      if (!matches) {
        existing.passwordHash = await bcrypt.hash(env.operatorPassword, 12);
        dirty = true;
      }
      if (dirty) {
        await existing.save();
        logger.info("auth.operator_synced", {
          userId: String(existing._id),
          email,
        });
      }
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
