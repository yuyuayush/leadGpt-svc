import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { nylasConfig } from "../config/nylas";
import {
  GrantStatus,
  MailboxProvider,
} from "../constants/enums/mailbox.enums";
import {
  mailboxService,
  MailboxService,
  sanitizeMailboxForResponse,
} from "../services/mailbox.service";
import {
  exchangeCodeForGrant,
  generateAuthorizationUrl,
  verifyAndFetchGrant,
} from "../services/nylas/nylasOAuth.service";
import { consumeOAuthState } from "../services/nylas/oauthState.service";
import { BadRequestError, UnauthorizedError } from "../utils/errors";
import { logger } from "../utils/logger";

export class MailboxController {
  constructor(private readonly service: MailboxService = mailboxService) {}

  private buildSafeFrontendRedirect(
    returnPath: string,
    params: Record<string, string>
  ): string {
    const safePath = nylasConfig.approvedReturnPaths.includes(returnPath)
      ? returnPath
      : nylasConfig.approvedReturnPaths[0];

    const target = new URL(safePath, `${env.frontendUrl}/`);
    const search = new URLSearchParams(params);
    target.search = search.toString();
    return target.toString();
  }

  connect = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) {
        throw new UnauthorizedError("Authentication required");
      }

      const provider =
        typeof req.query.provider === "string"
          ? req.query.provider
          : MailboxProvider.GOOGLE;
      const returnPath =
        typeof req.query.returnTo === "string" ? req.query.returnTo : undefined;

      const result = await generateAuthorizationUrl(
        req.user.id,
        provider,
        returnPath
      );

      res.status(200).json({
        authorizationUrl: result.authorizationUrl,
        provider: result.provider,
      });
    } catch (err) {
      next(err);
    }
  };

  nylasCallback = async (req: Request, res: Response): Promise<void> => {
    const stateParam =
      typeof req.query.state === "string" ? req.query.state : "";
    const codeParam = typeof req.query.code === "string" ? req.query.code : "";
    const errorParam =
      typeof req.query.error === "string" ? req.query.error : "";

    let returnPath: string = nylasConfig.approvedReturnPaths[0];

    try {
      const statePayload = await consumeOAuthState(stateParam);
      returnPath = statePayload.returnPath;

      if (errorParam) {
        logger.warn("oauth.provider_error", {
          userId: statePayload.userId,
          provider: statePayload.provider,
          error: errorParam,
        });

        const isCancelled = errorParam.toLowerCase() === "access_denied";
        res.redirect(
          this.buildSafeFrontendRedirect(returnPath, {
            oauth_status: isCancelled ? "cancelled" : "failed",
            ...(isCancelled ? {} : { oauth_error: "provider_denied" }),
          })
        );
        return;
      }

      if (!codeParam.trim()) {
        logger.warn("oauth.missing_code", { userId: statePayload.userId });
        res.redirect(
          this.buildSafeFrontendRedirect(returnPath, {
            oauth_status: "failed",
            oauth_error: "missing_code",
          })
        );
        return;
      }

      const { grantId } = await exchangeCodeForGrant(codeParam);
      const grant = await verifyAndFetchGrant(grantId);

      await this.service.upsertConnectedMailbox({
        userId: statePayload.userId,
        grantId: grant.id,
        emailAddress: grant.email,
        name: grant.name,
        provider: statePayload.provider,
        grantStatus: GrantStatus.VALID,
      });

      res.redirect(
        this.buildSafeFrontendRedirect(returnPath, {
          oauth_status: "connected",
        })
      );
    } catch (err) {
      const errorCode =
        err instanceof BadRequestError && err.code === "INVALID_GRANT"
          ? "grant_verification_failed"
          : err instanceof UnauthorizedError
          ? "invalid_state"
          : "oauth_failed";

      logger.error("oauth.callback_failed", {
        errorCode,
        message: err instanceof Error ? err.message : "OAuth callback failed",
      });

      res.redirect(
        this.buildSafeFrontendRedirect(returnPath, {
          oauth_status: "failed",
          oauth_error: errorCode,
        })
      );
    }
  };

  list = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) {
        throw new UnauthorizedError("Authentication required");
      }

      const mailboxes = await this.service.listOperatorMailboxes(req.user.id);
      res.status(200).json({ mailboxes });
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
      if (!req.user?.id) {
        throw new UnauthorizedError("Authentication required");
      }

      const mailbox = await this.service.getOperatorMailboxById(
        req.user.id,
        String(req.params.mailboxId)
      );
      res.status(200).json({ mailbox });
    } catch (err) {
      next(err);
    }
  };

  disconnect = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) {
        throw new UnauthorizedError("Authentication required");
      }

      const mailbox = await this.service.disconnectOperatorMailbox(
        req.user.id,
        String(req.params.mailboxId)
      );
      res.status(200).json({ mailbox });
    } catch (err) {
      next(err);
    }
  };

  verifyConnection = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) {
        throw new UnauthorizedError("Authentication required");
      }

      const result = await this.service.verifyMailboxConnectionStatus(
        req.user.id,
        String(req.params.mailboxId)
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}

export const mailboxController = new MailboxController();
export { sanitizeMailboxForResponse };
