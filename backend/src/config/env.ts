const requiredEnvVars = [
  "MONGO_URI",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
];

import path from "path";

const DEFAULT_FRONTEND_URL = "http://localhost:5173";

export const validateEnv = () => {
  const missing = requiredEnvVars.filter((name) => !process.env[name]?.trim());

  if (missing.length > 0) {
    console.error(
      `Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`,
    );
    process.exit(1);
  }
};

/**
 * FRONTEND_URL may hold several comma-separated origins so two laptops on
 * the same network can each run the frontend against one backend.
 */
export const getAllowedOrigins = (): string[] =>
  (process.env.FRONTEND_URL || DEFAULT_FRONTEND_URL)
    .split(",")
    .map((origin) => origin.trim());

/** The primary frontend origin, used when building links (e.g. in emails). */
export const getFrontendUrl = (): string => getAllowedOrigins()[0];

/**
 * ALLOWED_EMAIL_DOMAINS (e.g. "pict.edu,ms.pict.edu") restricts sign-up to
 * campus addresses. Empty means any domain is accepted.
 */
export const getAllowedEmailDomains = (): string[] =>
  (process.env.ALLOWED_EMAIL_DOMAINS || "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

const readPositiveInt = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

/** Folder that holds uploaded files; UPLOADS_DIR overrides it (tests use a temp dir). */
export const getUploadsRoot = () => process.env.UPLOADS_DIR || path.join(process.cwd(), "uploads");

/** Most pending claims one student may have open at once. */
export const getMaxPendingClaims = () => readPositiveInt("MAX_PENDING_CLAIMS", 3);

/** Most claims one student may file in 24 hours. */
export const getMaxDailyClaims = () => readPositiveInt("MAX_DAILY_CLAIMS", 10);

/** Open reports with no activity for this many days are archived. */
export const getReportTtlDays = () => readPositiveInt("REPORT_TTL_DAYS", 60);

/** Owners are reminded this many days before their report is archived. */
export const getExpiryReminderDays = () => readPositiveInt("REPORT_REMINDER_DAYS", 7);
