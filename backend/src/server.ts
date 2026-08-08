/**
 * Starts the backend server after loading environment configuration and database connection.
 *
 * File: backend/src/server.ts
 */

import dotenv from "dotenv";
dotenv.config();

import app from "./app";
import { connectDB } from "./config/db";
import { validateEnv } from "./config/env";
import { ensureDefaultGuard } from './utils/ensureDefaultGuard';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    validateEnv();
    await connectDB();
    await ensureDefaultGuard();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT} (${process.env.NODE_ENV})`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
