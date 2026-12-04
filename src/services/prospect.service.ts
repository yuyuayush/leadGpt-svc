import { Types } from "mongoose";
import {
  campaignRepository,
  CampaignRepository,
} from "../repositories/campaign.repository";
import {
  campaignProspectRepository,
  CampaignProspectRepository,
  prospectRepository,
  ProspectRepository,
} from "../repositories/prospect.repository";
import { parseProspectsCsv } from "../utils/csv-parser";
import { BadRequestError, NotFoundError } from "../utils/errors";
import { logger } from "../utils/logger";

export class ProspectService {
  constructor(
    private readonly campaigns: CampaignRepository = campaignRepository,
    private readonly prospects: ProspectRepository = prospectRepository,
    private readonly campaignProspects: CampaignProspectRepository = campaignProspectRepository
  ) {}

  async importProspectsToCampaign(
    userId: string,
    campaignId: string,
    csvBuffer: Buffer,
    options: { allowPlaceholderDomains?: boolean } = {}
  ) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const userObjId = new Types.ObjectId(userId);
    const campaign = await this.campaigns.findOwnedById(campaignId, userId);
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    const parsed = parseProspectsCsv(csvBuffer, options);

    let importedCount = 0;
    let skippedExistingInCampaign = 0;

    for (const row of parsed.validRows) {
      const prospect = await this.prospects.upsertProspect(userObjId, row);
      const existingEnrollment = await this.campaignProspects.findOne(
        campaign._id,
        prospect._id
      );

      if (existingEnrollment) {
        skippedExistingInCampaign += 1;
        continue;
      }

      await this.campaignProspects.createEnrollment(
        campaign._id,
        prospect._id,
        userObjId
      );
      importedCount += 1;
    }

    const summary = {
      importedCount,
      skippedCount: parsed.skippedDuplicates + skippedExistingInCampaign,
      validationErrors: parsed.errors,
    };

    logger.info("prospect.csv_imported", {
      campaignId,
      importedCount: summary.importedCount,
      skippedCount: summary.skippedCount,
      errorCount: summary.validationErrors.length,
    });

    return summary;
  }

  async listCampaignProspects(userId: string, campaignId: string) {
    if (!Types.ObjectId.isValid(campaignId)) {
      throw new BadRequestError("Invalid campaignId");
    }

    const campaign = await this.campaigns.findOwnedPopulatedById(
      campaignId,
      userId
    );
    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    const enrollments =
      await this.campaignProspects.findByCampaignIdPopulated(campaign._id);

    return enrollments.map((cp) => ({
      ...cp,
      id: String(cp._id),
    }));
  }
}

export const prospectService = new ProspectService();
