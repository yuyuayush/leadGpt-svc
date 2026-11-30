import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "../utils/logger";

export async function connectDatabase(): Promise<void> {
  await mongoose.connect(env.mongodbUri);
  logger.info("db.connected", { database: mongoose.connection.name });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info("db.disconnected");
}
