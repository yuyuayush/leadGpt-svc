import { connectDatabase, disconnectDatabase } from "../config/db";
import { ensureOperatorExists } from "../services/auth.service";
import { logger } from "../utils/logger";

async function seedOperator(): Promise<void> {
  await connectDatabase();
  try {
    await ensureOperatorExists();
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
