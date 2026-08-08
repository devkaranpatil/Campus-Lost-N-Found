/**
 * Loads, validates, and exposes environment variables for the backend.
 *
 * File: backend/src/config/env.ts
 */

const requiredEnvVars = [
  "MONGO_URI",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
];

export const validateEnv = () => {
  const missing = requiredEnvVars.filter((name) => !process.env[name]?.trim());

  if (missing.length > 0) {
    console.error(
      `Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`,
    );
    process.exit(1);
  }
};
