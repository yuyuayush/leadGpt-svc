import { Types } from "mongoose";
import { ProspectSource } from "../../constants/enums/prospect.enums";

export interface IProspect {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  email: string;
  emailNormalized: string;
  company?: string;
  title?: string;
  source: ProspectSource;
  createdAt: Date;
  updatedAt: Date;
}
