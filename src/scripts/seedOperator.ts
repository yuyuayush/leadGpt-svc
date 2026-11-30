import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { UserStatus } from "../constants/enums/user.enums";
import { UserModel } from "../models/user.model";
import { logger } from "../utils/logger";

dotenv.config();

async function seedOperator(): Promise<void> {
  const mongodbUri =
    process.env.MONGODB_URI?.trim() || "mongodb://localhost:27017/chronotask";
  const email = (
    process.env.OPERATOR_EMAIL?.trim() ||
    process.env.ALLOWED_OPERATOR_EMAIL?.trim() ||
    ""
  ).toLowerCase();
  const password = process.env.OPERATOR_PASSWORD?.trim() || "";
  const name = process.env.OPERATOR_NAME?.trim() || "ChronoTask Operator";

  if (!email || !password) {
    throw new Error(
      "Set OPERATOR_EMAIL (or ALLOWED_OPERATOR_EMAIL) and OPERATOR_PASSWORD in .env before seeding."
    );
  }

  await mongoose.connect(mongodbUri);
  const passwordHash = await bcrypt.hash(password, 12);

  const existing = await UserModel.findOne({ email });
  if (existing) {
    existing.name = name;
    existing.passwordHash = passwordHash;
    existing.status = UserStatus.ACTIVE;
    await existing.save();
    logger.info("seed.operator_updated", { userId: String(existing._id), email });
  } else {
    const created = await UserModel.create({
      name,
      email,
      passwordHash,
      status: UserStatus.ACTIVE,
    });
    logger.info("seed.operator_created", { userId: String(created._id), email });
  }

  await mongoose.disconnect();
}

seedOperator().catch(async (err) => {
  logger.error("seed.operator_failed", {
    message: err instanceof Error ? err.message : "Unknown error",
  });
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
