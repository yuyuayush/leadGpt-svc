import { Types } from "mongoose";
import { CampaignStatus } from "../constants/enums/campaign.enums";
import { CampaignModel } from "../models/campaign.model";
import { ICampaignStep } from "../types/model/campaign.types";

export class CampaignRepository {
  
  async create(data: {
    userId: string;
    mailboxId: Types.ObjectId;
    name: string;
    description?: string;
    steps: ICampaignStep[];
  }) {
    return CampaignModel.create({
      userId: new Types.ObjectId(data.userId),
      mailboxId: data.mailboxId,
      name: data.name,
      description: data.description,
      status: CampaignStatus.DRAFT,
      steps: data.steps,
    });
  }

  async findByUserId(userId: string) {
    return CampaignModel.find({ userId: new Types.ObjectId(userId) })
      .populate("mailboxId", "emailAddress provider status")
      .sort({ createdAt: -1 })
      .lean();
  }

  async findOwnedById(campaignId: string, userId: string) {
    return CampaignModel.findOne({
      _id: new Types.ObjectId(campaignId),
      userId: new Types.ObjectId(userId),
    });
  }

  async findOwnedPopulatedById(campaignId: string, userId: string) {
    return CampaignModel.findOne({
      _id: new Types.ObjectId(campaignId),
      userId: new Types.ObjectId(userId),
    })
      .populate("mailboxId", "emailAddress provider status grantStatus")
      .lean();
  }

  async findIdsByUserId(userId: string) {
    return CampaignModel.find({ userId: new Types.ObjectId(userId) })
      .select("_id name status createdAt activatedAt")
      .populate("mailboxId", "emailAddress")
      .sort({ createdAt: -1 })
      .lean();
  }

  async countActiveByUserId(userId: string) {
    return CampaignModel.countDocuments({
      userId: new Types.ObjectId(userId),
      status: CampaignStatus.ACTIVE,
    });
  }
}

export const campaignRepository = new CampaignRepository();
