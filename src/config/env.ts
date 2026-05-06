// Environment Variables Configuration
import crypto from "crypto";
import dotenv from "dotenv";
dotenv.config();

function generateSecureSecret(prefix: string, length: number = 64): string {
  const randomBytes = crypto.randomBytes(length).toString("hex");
  return `${prefix}_${randomBytes}`;
}

function validateRequiredEnv(varName: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${varName} environment variable is required`);
  }
  return value;
}

export const JWT_SECRET = process.env.JWT_SECRET || generateSecureSecret("jwt", 64);
export const SESSION_SECRET = process.env.SESSION_SECRET || generateSecureSecret("sess", 32);
export const PORT = parseInt(process.env.PORT || "4000", 10);

export const DATABASE_URL = validateRequiredEnv("DATABASE_URL", process.env.DATABASE_URL);

export const ADMIN_EMAILS = (
  process.env.ADMIN_EMAILS ||
  process.env.ADMIN_EMAIL ||
  ""
)
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export const ADMIN_PASSWORD = validateRequiredEnv("ADMIN_PASSWORD", process.env.ADMIN_PASSWORD);

export const FRONTEND_URL = validateRequiredEnv(
  "FRONTEND_URL",
  process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_APP_URL
);

export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
export const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
export const GOOGLE_CALLBACK_URL = process.env.GOOGLE_CALLBACK_URL || "";

export const APPLE_WALLET_PASS_TYPE_IDENTIFIER =
  process.env.APPLE_WALLET_PASS_TYPE_IDENTIFIER || "";
export const APPLE_WALLET_TEAM_IDENTIFIER =
  process.env.APPLE_WALLET_TEAM_IDENTIFIER || "";
export const APPLE_WALLET_ORGANIZATION_NAME =
  process.env.APPLE_WALLET_ORGANIZATION_NAME || "BoldTap";
export const APPLE_WALLET_WWDR_PATH = process.env.APPLE_WALLET_WWDR_PATH || "";
export const APPLE_WALLET_SIGNER_CERT_PATH =
  process.env.APPLE_WALLET_SIGNER_CERT_PATH || "";
export const APPLE_WALLET_SIGNER_KEY_PATH =
  process.env.APPLE_WALLET_SIGNER_KEY_PATH || "";
export const APPLE_WALLET_SIGNER_KEY_PASSPHRASE =
  process.env.APPLE_WALLET_SIGNER_KEY_PASSPHRASE || "";

export const GOOGLE_WALLET_ISSUER_ID = process.env.GOOGLE_WALLET_ISSUER_ID || "";
export const GOOGLE_WALLET_CLASS_SUFFIX =
  process.env.GOOGLE_WALLET_CLASS_SUFFIX || "boldtap.loyalty";
export const GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL =
  process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL || "";
export const GOOGLE_WALLET_PRIVATE_KEY = (
  process.env.GOOGLE_WALLET_PRIVATE_KEY || ""
).replace(/\\n/g, "\n");

export const RESEND_API_KEY = validateRequiredEnv(
  "RESEND_API_KEY",
  process.env.RESEND_API_KEY
);
export const RESEND_FROM_EMAIL = validateRequiredEnv(
  "RESEND_FROM_EMAIL",
  process.env.RESEND_FROM_EMAIL || "BoldTap <no-reply@boldtap.com>"
);

export const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";
export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";

export const NODE_ENV = process.env.NODE_ENV || "development";
export const IS_PRODUCTION = NODE_ENV === "production";

export const RATE_LIMIT_WINDOW_MS = parseInt(
  process.env.RATE_LIMIT_WINDOW_MS || "900000",
  10
);
export const RATE_LIMIT_MAX_REQUESTS = parseInt(
  process.env.RATE_LIMIT_MAX_REQUESTS || "300",
  10
);
export const AUTH_RATE_LIMIT_MAX_REQUESTS = parseInt(
  process.env.AUTH_RATE_LIMIT_MAX_REQUESTS || "10",
  10
);

if (IS_PRODUCTION) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required in production");
  }
  if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required in production");
  }
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required in production");
  }
}

console.log(`✅ Environment configuration loaded (${NODE_ENV})`);
