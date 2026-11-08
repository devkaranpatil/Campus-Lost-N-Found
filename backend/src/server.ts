import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import app from "./app";
import { connectDB } from "./config/db";
import { validateEnv } from "./config/env";
import { ensureDefaultGuard } from './utils/ensureDefaultGuard';
import { startExpiryScheduler } from "./services/expiry.service";

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    validateEnv();
    await connectDB();
    // Bring indexes in line with the schemas (e.g. the match-alert unique
    // index became partial when claim/message alerts were added).
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
    await ensureDefaultGuard();
    startExpiryScheduler();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT} (${process.env.NODE_ENV})`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
