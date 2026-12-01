import bcrypt from "bcryptjs";
import { connectDatabase, disconnectDatabase } from "../config/db";
import { env } from "../config/env";
import { UserStatus } from "../constants/enums/user.enums";
import { UserModel } from "../models/user.model";
import { logger } from "../utils/logger";

async function seedOperator(): Promise<void> {
  await connectDatabase();

  try {
    const email = env.operatorEmail.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(env.operatorPassword, 10);
    const existing = await UserModel.findOne({ email });

    if (existing) {
      existing.name = env.operatorName;
      existing.passwordHash = passwordHash;
      existing.status = UserStatus.ACTIVE;
      await existing.save();

      logger.info("seed.operator_updated", {
        userId: String(existing._id),
        email: existing.email,
        status: existing.status,
      });
      return;
    }

    const created = await UserModel.create({
      name: env.operatorName,
      email,
      passwordHash,
      status: UserStatus.ACTIVE,
    });

    logger.info("seed.operator_created", {
      userId: String(created._id),
      email: created.email,
      name: created.name,
    });
  } finally {
    await disconnectDatabase();
  }
}

seedOperator().catch((err) => {
  logger.error("seed.operator_failed", {
    message: err instanceof Error ? err.message : "Unknown error",
  });
  process.exit(1);
});
