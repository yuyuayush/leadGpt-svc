import { Types } from "mongoose";
import {
  GrantStatus,
  MailboxProvider,
  MailboxStatus,
} from "../constants/enums/mailbox.enums";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import { IMailbox } from "../types/model/mailbox.types";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  NylasApiError,
} from "../utils/errors";
import { logger } from "../utils/logger";
import { NylasHttpClient, nylasClient } from "./nylas/nylasClient";
import { fetchGrantRaw, revokeNylasGrant } from "./nylas/nylasOAuth.service";

export interface UpsertMailboxInput {
  userId: string;
  grantId: string;
  emailAddress: string;
  name?: string;
  provider: MailboxProvider;
  grantStatus: GrantStatus;
}

export function sanitizeMailboxForResponse(mailbox: IMailbox) {
  return {
    id: String(mailbox._id),
    userId: String(mailbox.userId),
    provider: mailbox.provider,
    grantId: mailbox.grantId,
    emailAddress: mailbox.emailAddress,
    name: mailbox.name,
    status: mailbox.status,
    grantStatus: mailbox.grantStatus,
    connectedAt: mailbox.connectedAt,
    disconnectedAt: mailbox.disconnectedAt,
    dailySendLimit: mailbox.dailySendLimit,
    dailySentCount: mailbox.dailySentCount,
    quotaDate: mailbox.quotaDate,
    createdAt: mailbox.createdAt,
    updatedAt: mailbox.updatedAt,
  };
}

export class MailboxService {
  constructor(
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly client: NylasHttpClient = nylasClient
  ) {}

  private mapProvider(rawProvider: string): MailboxProvider {
    const normalized = rawProvider.trim().toLowerCase();
    if (normalized === MailboxProvider.GOOGLE) return MailboxProvider.GOOGLE;
    if (normalized === MailboxProvider.MICROSOFT) {
      return MailboxProvider.MICROSOFT;
    }
    return MailboxProvider.OTHER;
  }

  async getOwnedMailboxDoc(
    userId: string,
    mailboxId: string
  ): Promise<IMailbox & { save: () => Promise<unknown> }> {
    if (!Types.ObjectId.isValid(mailboxId)) {
      throw new BadRequestError("Invalid mailboxId format", "INVALID_MAILBOX_ID");
    }

    const mailbox = await this.mailboxes.findById(mailboxId);
    if (!mailbox) {
      throw new NotFoundError("Mailbox not found", "MAILBOX_NOT_FOUND");
    }

    if (String(mailbox.userId) !== userId) {
      throw new ForbiddenError(
        "You do not have permission to access this mailbox",
        "MAILBOX_FORBIDDEN"
      );
    }

    return mailbox;
  }

  async requireConnectedOwnedMailbox(
    userId: string,
    mailboxId: string
  ): Promise<IMailbox> {
    const mailbox = await this.getOwnedMailboxDoc(userId, mailboxId);
    if (mailbox.status !== MailboxStatus.CONNECTED) {
      throw new ConflictError(
        "Mailbox is disconnected. Please reconnect it in Mailbox Settings.",
        "MAILBOX_DISCONNECTED"
      );
    }
    if (mailbox.grantStatus !== GrantStatus.VALID) {
      throw new BadRequestError(
        "Mailbox grant is invalid or revoked. Please reauthorize your mailbox.",
        "INVALID_GRANT"
      );
    }
    return mailbox;
  }

  async upsertConnectedMailbox(input: UpsertMailboxInput): Promise<IMailbox> {
    const emailAddressNormalized = input.emailAddress.trim().toLowerCase();

    const existingByGrant = await this.mailboxes.findByGrantId(input.grantId);
    if (existingByGrant && String(existingByGrant.userId) !== input.userId) {
      logger.warn("mailbox.grant_ownership_conflict", {
        grantId: input.grantId,
        requestUserId: input.userId,
      });
      throw new ConflictError(
        "This Nylas grant is already associated with another operator",
        "GRANT_OWNERSHIP_CONFLICT"
      );
    }

    try {
      const mailbox = await this.mailboxes.upsertConnected({
        userId: input.userId,
        grantId: input.grantId,
        provider: this.mapProvider(input.provider),
        emailAddress: input.emailAddress.trim(),
        emailAddressNormalized,
        name: input.name?.trim() || undefined,
        grantStatus: input.grantStatus,
      });

      if (!mailbox) {
        throw new Error("Mailbox upsert returned null");
      }

      logger.info("mailbox.persisted", {
        mailboxId: String(mailbox._id),
        userId: input.userId,
        grantId: mailbox.grantId,
        provider: mailbox.provider,
      });

      return mailbox;
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: number }).code === 11000
      ) {
        logger.warn("mailbox.duplicate_key", {
          userId: input.userId,
          grantId: input.grantId,
        });
        throw new ConflictError(
          "A mailbox with this Grant ID or email address already exists",
          "DUPLICATE_MAILBOX"
        );
      }
      throw err;
    }
  }

  async listOperatorMailboxes(userId: string) {
    const list = await this.mailboxes.findByUserId(userId);
    return list.map(sanitizeMailboxForResponse);
  }

  async getOperatorMailboxById(userId: string, mailboxId: string) {
    const mailbox = await this.getOwnedMailboxDoc(userId, mailboxId);
    return sanitizeMailboxForResponse(mailbox);
  }

  async disconnectOperatorMailbox(
    userId: string,
    mailboxId: string,
    client: NylasHttpClient = this.client
  ) {
    const mailbox = await this.getOwnedMailboxDoc(userId, mailboxId);

    if (mailbox.status !== MailboxStatus.DISCONNECTED && mailbox.grantId) {
      await revokeNylasGrant(mailbox.grantId, client);
    }

    mailbox.status = MailboxStatus.DISCONNECTED;
    mailbox.grantStatus = GrantStatus.INVALID;
    mailbox.disconnectedAt = new Date();
    await mailbox.save();

    logger.info("mailbox.disconnected", {
      mailboxId: String(mailbox._id),
      userId,
      grantId: mailbox.grantId,
    });

    return sanitizeMailboxForResponse(mailbox);
  }

  async verifyMailboxConnectionStatus(
    userId: string,
    mailboxId: string,
    client: NylasHttpClient = this.client
  ) {
    const mailbox = await this.getOwnedMailboxDoc(userId, mailboxId);

    if (mailbox.status === MailboxStatus.DISCONNECTED) {
      return {
        mailbox: sanitizeMailboxForResponse(mailbox),
        liveStatus: "disconnected",
        providerReachable: true,
      };
    }

    try {
      const grant = await fetchGrantRaw(mailbox.grantId, client);
      const isValid = grant.grant_status === GrantStatus.VALID;

      mailbox.grantStatus = isValid ? GrantStatus.VALID : GrantStatus.INVALID;
      mailbox.status = isValid ? MailboxStatus.CONNECTED : MailboxStatus.ERROR;
      await mailbox.save();

      return {
        mailbox: sanitizeMailboxForResponse(mailbox),
        liveStatus: grant.grant_status,
        providerReachable: true,
      };
    } catch (err) {
      if (err instanceof NylasApiError && err.providerStatus === 404) {
        mailbox.grantStatus = GrantStatus.INVALID;
        mailbox.status = MailboxStatus.ERROR;
        await mailbox.save();

        return {
          mailbox: sanitizeMailboxForResponse(mailbox),
          liveStatus: "revoked",
          providerReachable: true,
        };
      }

      if (err instanceof NylasApiError && err.isTransient) {
        return {
          mailbox: sanitizeMailboxForResponse(mailbox),
          liveStatus: "unknown",
          providerReachable: false,
          message:
            "Nylas API is temporarily unreachable; local status preserved",
        };
      }

      throw err;
    }
  }
}

export const mailboxService = new MailboxService();
export const requireConnectedOwnedMailbox = (userId: string, mailboxId: string) =>
  mailboxService.requireConnectedOwnedMailbox(userId, mailboxId);
export const upsertConnectedMailbox = (input: UpsertMailboxInput) =>
  mailboxService.upsertConnectedMailbox(input);
export const listOperatorMailboxes = (userId: string) =>
  mailboxService.listOperatorMailboxes(userId);
export const getOperatorMailboxById = (userId: string, mailboxId: string) =>
  mailboxService.getOperatorMailboxById(userId, mailboxId);
export const disconnectOperatorMailbox = (userId: string, mailboxId: string) =>
  mailboxService.disconnectOperatorMailbox(userId, mailboxId);
export const verifyMailboxConnectionStatus = (
  userId: string,
  mailboxId: string
) => mailboxService.verifyMailboxConnectionStatus(userId, mailboxId);
