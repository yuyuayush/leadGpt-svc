import { Types } from "mongoose";
import { CampaignProspectStatus } from "../constants/enums/campaign.enums";
import { ProspectSource } from "../constants/enums/prospect.enums";
import { CampaignProspectModel } from "../models/campaignProspect.model";
import { ProspectModel } from "../models/prospect.model";

export class ProspectRepository {
  async upsertProspect(
    userId: Types.ObjectId,
    row: {
      email: string;
      emailNormalized: string;
      firstName?: string;
      lastName?: string;
      company?: string;
      title?: string;
    }
  ) {
    return ProspectModel.findOneAndUpdate(
      { userId, emailNormalized: row.emailNormalized },
      {
        $set: {
          email: row.email,
          emailNormalized: row.emailNormalized,
          ...(row.firstName ? { firstName: row.firstName } : {}),
          ...(row.lastName ? { lastName: row.lastName } : {}),
          ...(row.company ? { company: row.company } : {}),
          ...(row.title ? { title: row.title } : {}),
        },
        $setOnInsert: {
          userId,
          source: ProspectSource.CSV,
        },
      },
      { new: true, upsert: true, runValidators: true }
    );
  }

  async findById(id: Types.ObjectId | string) {
    return ProspectModel.findById(id);
  }

  async countByUserId(userId: string) {
    return ProspectModel.countDocuments({ userId: new Types.ObjectId(userId) });
  }
}

export class CampaignProspectRepository {
  async findOne(campaignId: Types.ObjectId, prospectId: Types.ObjectId) {
    return CampaignProspectModel.findOne({ campaignId, prospectId });
  }

  async createEnrollment(
    campaignId: Types.ObjectId,
    prospectId: Types.ObjectId,
    userId?: Types.ObjectId
  ) {
    return CampaignProspectModel.create({
      ...(userId ? { userId } : {}),
      campaignId,
      prospectId,
      status: CampaignProspectStatus.ENROLLED,
      nextStepIndex: 0,
      enrolledAt: new Date(),
    });
  }

  async findByCampaignIdPopulated(campaignId: Types.ObjectId) {
    return CampaignProspectModel.find({ campaignId })
      .populate("prospectId", "firstName lastName email company title")
      .sort({ enrolledAt: -1 })
      .lean();
  }

  async findEnrolledForActivation(campaignId: Types.ObjectId) {
    return CampaignProspectModel.find({
      campaignId,
      status: CampaignProspectStatus.ENROLLED,
    });
  }

  async aggregateCountsByCampaignIds(campaignIds: Types.ObjectId[]) {
    return CampaignProspectModel.aggregate([
      { $match: { campaignId: { $in: campaignIds } } },
      {
        $group: {
          _id: "$campaignId",
          totalProspects: { $sum: 1 },
          repliedCount: {
            $sum: {
              $cond: [
                { $eq: ["$status", CampaignProspectStatus.REPLIED] },
                1,
                0,
              ],
            },
          },
          completedCount: {
            $sum: {
              $cond: [
                { $eq: ["$status", CampaignProspectStatus.COMPLETED] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
  }
}

export const prospectRepository = new ProspectRepository();
export const campaignProspectRepository = new CampaignProspectRepository();
