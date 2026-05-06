import { randomUUID } from "crypto";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import { prisma } from "../config/db";
import {
  APPLE_WALLET_ORGANIZATION_NAME,
  APPLE_WALLET_PASS_TYPE_IDENTIFIER,
  APPLE_WALLET_SIGNER_CERT_PATH,
  APPLE_WALLET_SIGNER_KEY_PASSPHRASE,
  APPLE_WALLET_SIGNER_KEY_PATH,
  APPLE_WALLET_TEAM_IDENTIFIER,
  APPLE_WALLET_WWDR_PATH,
  FRONTEND_URL,
  GOOGLE_WALLET_CLASS_SUFFIX,
  GOOGLE_WALLET_ISSUER_ID,
  GOOGLE_WALLET_PRIVATE_KEY,
  GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
} from "../config/env";

export const LOYALTY_VISITOR_COOKIE_NAME = "boldtap_loyalty_visitor_id";
export const LOYALTY_VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 * 2;

type ServiceResult<T> =
  | { success: true; data: T }
  | { success: false; status: number; error: string; details?: unknown };

type BusinessRecord = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  pointsName: string;
  rewardTitle: string | null;
  rewardDescription: string | null;
  rewardPoints: number;
  terms: string | null;
  website: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  stampCount: number;
  stampShape: string;
  applePassTypeIdentifier: string | null;
  appleTeamIdentifier: string | null;
  googleIssuerId: string | null;
  googleClassSuffix: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MembershipCardRecord = {
  id: string;
  userId: string;
  businessId: string;
  points: number;
  createdAt: Date;
  updatedAt: Date;
  business: BusinessRecord;
};

function isUuid(value: string | null | undefined) {
  if (!value) {
    return false;
  }

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function sanitizeGoogleWalletIdentifier(value: string) {
  return value.replace(/[^A-Za-z0-9._-]/g, "-");
}

function normalizePointsDelta(value: unknown) {
  const parsedValue = Number(value);
  if (!Number.isFinite(parsedValue)) {
    return null;
  }

  const roundedValue = Math.trunc(parsedValue);
  return roundedValue > 0 ? roundedValue : null;
}

function createPositivePointsError() {
  return "pointsDelta must be a positive whole number";
}

function serializeBusiness(business: BusinessRecord) {
  return {
    id: business.id,
    name: business.name,
    slug: business.slug,
    logoUrl: business.logoUrl ?? "",
    primaryColor: business.primaryColor,
    secondaryColor: business.secondaryColor,
    pointsName: business.pointsName,
    rewardTitle: business.rewardTitle ?? "",
    rewardDescription: business.rewardDescription ?? "",
    rewardPoints: business.rewardPoints,
    terms: business.terms ?? "",
    website: business.website ?? "",
    contactEmail: business.contactEmail ?? "",
    contactPhone: business.contactPhone ?? "",
    stampCount: business.stampCount,
    stampShape: business.stampShape,
    shareUrl: `${FRONTEND_URL.replace(/\/$/, "")}/loyalty/${business.slug}`,
  };
}

function isGoogleWalletConfigured() {
  return Boolean(
    GOOGLE_WALLET_ISSUER_ID &&
      GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL &&
      GOOGLE_WALLET_PRIVATE_KEY,
  );
}

function getGoogleWalletConfig(business: BusinessRecord) {
  const issuerId = business.googleIssuerId || GOOGLE_WALLET_ISSUER_ID;
  const serviceAccountEmail = GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL;
  const privateKey = GOOGLE_WALLET_PRIVATE_KEY;
  const classSuffix = sanitizeGoogleWalletIdentifier(
    business.googleClassSuffix || GOOGLE_WALLET_CLASS_SUFFIX || business.slug,
  );

  const missing = [
    !issuerId ? "GOOGLE_WALLET_ISSUER_ID" : null,
    !serviceAccountEmail ? "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL" : null,
    !privateKey ? "GOOGLE_WALLET_PRIVATE_KEY" : null,
  ].filter(Boolean);

  return {
    issuerId,
    serviceAccountEmail,
    privateKey,
    classSuffix,
    missing,
  };
}

function isAppleWalletConfigured(business: BusinessRecord) {
  return Boolean(
    (business.applePassTypeIdentifier || APPLE_WALLET_PASS_TYPE_IDENTIFIER) &&
      (business.appleTeamIdentifier || APPLE_WALLET_TEAM_IDENTIFIER) &&
      APPLE_WALLET_WWDR_PATH &&
      APPLE_WALLET_SIGNER_CERT_PATH &&
      APPLE_WALLET_SIGNER_KEY_PATH,
  );
}

function decodeDataUrlImage(dataUrl: string | null) {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) {
    return null;
  }

  const base64Content = dataUrl.split(",")[1];
  if (!base64Content) {
    return null;
  }

  return Buffer.from(base64Content, "base64");
}

function getFallbackPassImage() {
  const defaultLogoPath = resolve(process.cwd(), "../Frontend/public/images/logo.png");
  if (existsSync(defaultLogoPath)) {
    return readFileSync(defaultLogoPath);
  }

  return null;
}

function buildPassImageBuffer(business: BusinessRecord) {
  return decodeDataUrlImage(business.logoUrl) ?? getFallbackPassImage();
}

async function getBusinessBySlug(slug: string) {
  return (await prisma.loyaltyBusiness.findUnique({
    where: { slug: slug.trim().toLowerCase() },
  })) as BusinessRecord | null;
}

async function getOwnedMembershipCard(cardId: string, visitorId: string) {
  return (await prisma.loyaltyMembershipCard.findFirst({
    where: { id: cardId, userId: visitorId },
    include: { business: true },
  })) as MembershipCardRecord | null;
}

async function ensureVisitorRecord(visitorId: string) {
  await prisma.loyaltyVisitor.createMany({
    data: [{ id: visitorId }],
    skipDuplicates: true,
  });
}

async function ensureMembershipCard(visitorId: string, businessId: string) {
  const existingCard = await prisma.loyaltyMembershipCard.findUnique({
    where: {
      userId_businessId: {
        userId: visitorId,
        businessId,
      },
    },
  });

  if (existingCard) {
    return prisma.loyaltyMembershipCard.update({
      where: { id: existingCard.id },
      data: { updatedAt: new Date() },
    });
  }

  try {
    return await prisma.loyaltyMembershipCard.create({
      data: {
        id: randomUUID(),
        userId: visitorId,
        businessId,
        points: 0,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const cardAfterRace = await prisma.loyaltyMembershipCard.findUnique({
        where: {
          userId_businessId: {
            userId: visitorId,
            businessId,
          },
        },
      });

      if (cardAfterRace) {
        return prisma.loyaltyMembershipCard.update({
          where: { id: cardAfterRace.id },
          data: { updatedAt: new Date() },
        });
      }
    }

    throw error;
  }
}

export async function initLoyaltyCard(
  businessSlug: string,
  visitorId: string,
): Promise<
  ServiceResult<{
    visitorId: string;
    cardId: string;
    points: number;
    createdAt: string;
    updatedAt: string;
    business: ReturnType<typeof serializeBusiness>;
    walletSupport: {
      apple: boolean;
      google: boolean;
    };
  }>
> {
  const normalizedSlug = businessSlug.trim().toLowerCase();
  if (!normalizedSlug) {
    return { success: false, status: 400, error: "businessSlug is required" };
  }

  if (!isUuid(visitorId)) {
    return { success: false, status: 400, error: "Invalid visitor identifier" };
  }

  const business = await getBusinessBySlug(normalizedSlug);
  if (!business) {
    return { success: false, status: 404, error: "Business not found" };
  }

  await ensureVisitorRecord(visitorId);

  const card = await ensureMembershipCard(visitorId, business.id);

  return {
    success: true,
    data: {
      visitorId,
      cardId: card.id,
      points: card.points,
      createdAt: card.createdAt.toISOString(),
      updatedAt: card.updatedAt.toISOString(),
      business: serializeBusiness(business),
      walletSupport: {
        apple: isAppleWalletConfigured(business),
        google: isGoogleWalletConfigured(),
      },
    },
  };
}

export async function addPointsToCard(
  ownerUserId: string,
  payload: Record<string, unknown>,
): Promise<
  ServiceResult<{
    cardId: string;
    points: number;
    business: ReturnType<typeof serializeBusiness>;
    walletSync: {
      apple: string;
      google: string;
    };
  }>
> {
  const cardId = typeof payload.cardId === "string" ? payload.cardId : "";
  const pointsDelta = normalizePointsDelta(payload.pointsDelta);

  if (!cardId) {
    return { success: false, status: 400, error: "cardId is required" };
  }

  if (pointsDelta === null) {
    return { success: false, status: 400, error: createPositivePointsError() };
  }

  const business = await prisma.loyaltyBusiness.findUnique({
    where: { ownerId: Number(ownerUserId) },
  });

  if (!business) {
    return { success: false, status: 404, error: "No loyalty business found for this user" };
  }

  const card = await prisma.loyaltyMembershipCard.findFirst({
    where: {
      id: cardId,
      businessId: business.id,
    },
  });

  if (!card) {
    return { success: false, status: 404, error: "Card not found for this business" };
  }

  const updatedCard = await prisma.loyaltyMembershipCard.update({
    where: { id: card.id },
    data: {
      points: {
        increment: pointsDelta,
      },
    },
  });

  return {
    success: true,
    data: {
      cardId: updatedCard.id,
      points: updatedCard.points,
      business: serializeBusiness(business as BusinessRecord),
      walletSync: {
        apple: isAppleWalletConfigured(business as BusinessRecord)
          ? "apple-pass-download-available"
          : "apple-wallet-not-configured",
        google: isGoogleWalletConfigured()
          ? "google-save-link-regenerates-current-balance"
          : "google-wallet-not-configured",
      },
    },
  };
}

export async function createGoogleWalletSaveLink(
  cardId: string,
  visitorId: string,
): Promise<
  ServiceResult<{
    saveUrl: string;
    classId: string;
    objectId: string;
  }>
> {
  if (!isUuid(visitorId)) {
    return { success: false, status: 400, error: "Invalid visitor identifier" };
  }

  const card = await getOwnedMembershipCard(cardId, visitorId);
  if (!card) {
    return { success: false, status: 404, error: "Card not found for this visitor" };
  }

  const config = getGoogleWalletConfig(card.business);
  if (config.missing.length > 0) {
    return {
      success: false,
      status: 503,
      error: `Google Wallet is not configured: ${config.missing.join(", ")}`,
    };
  }

  const classId = `${config.issuerId}.${config.classSuffix}`;
  const objectId = `${config.issuerId}.${sanitizeGoogleWalletIdentifier(card.id)}`;

  const payload = {
    iss: config.serviceAccountEmail,
    aud: "google",
    typ: "savetowallet",
    origins: [FRONTEND_URL],
    payload: {
      loyaltyClasses: [
        {
          id: classId,
          issuerName: card.business.name,
          programName: card.business.name,
          reviewStatus: "UNDER_REVIEW",
        },
      ],
      loyaltyObjects: [
        {
          id: objectId,
          classId,
          state: "ACTIVE",
          accountId: card.id,
          accountName: card.business.name,
          barcode: {
            type: "QR_CODE",
            value: card.id,
            alternateText: card.id,
          },
          loyaltyPoints: {
            label: card.business.pointsName,
            balance: {
              int: card.points,
            },
          },
          textModulesData: [
            {
              id: "reward",
              header: "Reward",
              body:
                card.business.rewardTitle ||
                `${card.business.rewardPoints} ${card.business.pointsName}`,
            },
            {
              id: "terms",
              header: "Terms",
              body: card.business.terms || "Show this card at checkout to earn points.",
            },
          ],
        },
      ],
    },
  };

  const token = jwt.sign(payload, config.privateKey, { algorithm: "RS256" });

  return {
    success: true,
    data: {
      saveUrl: `https://pay.google.com/gp/v/save/${token}`,
      classId,
      objectId,
    },
  };
}

export async function createAppleWalletPass(
  cardId: string,
  visitorId: string,
): Promise<
  ServiceResult<{
    filename: string;
    contentType: string;
    buffer: Buffer;
  }>
> {
  if (!isUuid(visitorId)) {
    return { success: false, status: 400, error: "Invalid visitor identifier" };
  }

  const card = await getOwnedMembershipCard(cardId, visitorId);
  if (!card) {
    return { success: false, status: 404, error: "Card not found for this visitor" };
  }

  const passTypeIdentifier =
    card.business.applePassTypeIdentifier || APPLE_WALLET_PASS_TYPE_IDENTIFIER;
  const teamIdentifier = card.business.appleTeamIdentifier || APPLE_WALLET_TEAM_IDENTIFIER;

  const missing = [
    !passTypeIdentifier ? "APPLE_WALLET_PASS_TYPE_IDENTIFIER" : null,
    !teamIdentifier ? "APPLE_WALLET_TEAM_IDENTIFIER" : null,
    !APPLE_WALLET_WWDR_PATH ? "APPLE_WALLET_WWDR_PATH" : null,
    !APPLE_WALLET_SIGNER_CERT_PATH ? "APPLE_WALLET_SIGNER_CERT_PATH" : null,
    !APPLE_WALLET_SIGNER_KEY_PATH ? "APPLE_WALLET_SIGNER_KEY_PATH" : null,
  ].filter(Boolean);

  if (missing.length > 0) {
    return {
      success: false,
      status: 503,
      error: `Apple Wallet is not configured: ${missing.join(", ")}`,
    };
  }

  let PKPassModule: { PKPass?: new (...args: unknown[]) => { setBarcodes?: (value: string) => void; getAsBuffer?: () => Buffer } };
  try {
    PKPassModule = require("passkit-generator") as {
      PKPass?: new (...args: unknown[]) => {
        setBarcodes?: (value: string) => void;
        getAsBuffer?: () => Buffer;
      };
    };
  } catch {
    return {
      success: false,
      status: 503,
      error: "Apple Wallet pass generation requires the passkit-generator package.",
    };
  }

  if (!PKPassModule.PKPass) {
    return {
      success: false,
      status: 503,
      error: "passkit-generator is installed, but PKPass was not found.",
    };
  }

  const imageBuffer = buildPassImageBuffer(card.business);
  if (!imageBuffer) {
    return {
      success: false,
      status: 500,
      error: "A logo or icon image is required to build the Apple Wallet pass.",
    };
  }

  const pass = new PKPassModule.PKPass(
    {
      "icon.png": imageBuffer,
      "icon@2x.png": imageBuffer,
      "logo.png": imageBuffer,
      "logo@2x.png": imageBuffer,
      "pass.json": Buffer.from("{}"),
    },
    {
      wwdr: readFileSync(APPLE_WALLET_WWDR_PATH),
      signerCert: readFileSync(APPLE_WALLET_SIGNER_CERT_PATH),
      signerKey: readFileSync(APPLE_WALLET_SIGNER_KEY_PATH),
      signerKeyPassphrase: APPLE_WALLET_SIGNER_KEY_PASSPHRASE || undefined,
    },
    {
      description: "Loyalty Card",
      formatVersion: 1,
      organizationName: APPLE_WALLET_ORGANIZATION_NAME || card.business.name,
      serialNumber: card.id,
      passTypeIdentifier,
      teamIdentifier,
      logoText: card.business.name,
      foregroundColor: card.business.secondaryColor,
      backgroundColor: card.business.primaryColor,
      labelColor: card.business.secondaryColor,
      sharingProhibited: true,
      storeCard: {
        primaryFields: [
          {
            key: "points",
            label: card.business.pointsName.toUpperCase(),
            value: card.points,
          },
        ],
        secondaryFields: [
          {
            key: "reward",
            label: "Reward",
            value:
              card.business.rewardTitle ||
              `${card.business.rewardPoints} ${card.business.pointsName}`,
          },
        ],
        backFields: [
          {
            key: "terms",
            label: "Terms",
            value:
              card.business.terms || "Show this card at checkout to earn points.",
          },
          {
            key: "card_id",
            label: "Card ID",
            value: card.id,
          },
        ],
      },
    },
  );

  pass.setBarcodes?.(card.id);
  const buffer = pass.getAsBuffer?.();

  if (!buffer) {
    return {
      success: false,
      status: 500,
      error: "Apple Wallet pass generation failed to return a .pkpass file.",
    };
  }

  return {
    success: true,
    data: {
      filename: `${card.business.slug}-${card.id}.pkpass`,
      contentType: "application/vnd.apple.pkpass",
      buffer,
    },
  };
}

export function buildVisitorCookie(visitorId: string) {
  const secureFlag = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${LOYALTY_VISITOR_COOKIE_NAME}=${visitorId}; Path=/; Max-Age=${LOYALTY_VISITOR_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
}

export function readVisitorIdFromCookie(cookieHeader: string | undefined) {
  if (!cookieHeader) {
    return null;
  }

  const cookies = cookieHeader.split(";");
  for (const cookie of cookies) {
    const [name, ...valueParts] = cookie.trim().split("=");
    if (name === LOYALTY_VISITOR_COOKIE_NAME) {
      const value = valueParts.join("=");
      return isUuid(value) ? value : null;
    }
  }

  return null;
}

export function ensureVisitorId(candidateValues: Array<string | null | undefined>) {
  const matchedVisitorId = candidateValues.find((value) => isUuid(value));
  return matchedVisitorId ?? randomUUID();
}
