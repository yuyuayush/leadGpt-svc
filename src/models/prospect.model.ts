import { Model, Schema, model, models } from "mongoose";
import { ProspectSource } from "../constants/enums/prospect.enums";
import { IProspect } from "../types/model/prospect.types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const prospectSchema = new Schema<IProspect>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    firstName: {
      type: String,
      trim: true,
    },
    lastName: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      match: [EMAIL_REGEX, "Invalid prospect email address format"],
    },
    emailNormalized: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Invalid normalized email address format"],
    },
    company: {
      type: String,
      trim: true,
    },
    title: {
      type: String,
      trim: true,
    },
    source: {
      type: String,
      enum: Object.values(ProspectSource),
      default: ProspectSource.CSV,
      required: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

prospectSchema.pre("validate", function normalizeProspectEmail() {
  if (this.email && (!this.emailNormalized || this.isModified("email"))) {
    this.emailNormalized = this.email.trim().toLowerCase();
  }
});

prospectSchema.index({ userId: 1, emailNormalized: 1 }, { unique: true });

export const ProspectModel: Model<IProspect> =
  (models.Prospect as Model<IProspect>) ||
  model<IProspect>("Prospect", prospectSchema);
