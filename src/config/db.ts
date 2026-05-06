import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { ADMIN_EMAILS, ADMIN_PASSWORD, DATABASE_URL } from "./env";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

const pgPool =
  globalForPrisma.pgPool ??
  new Pool({
    connectionString: DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
  });

const adapter = new PrismaPg(pgPool);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });
const prismaAny = prisma as any;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.pgPool = pgPool;
}

async function executeBootstrapStatement(statement: string) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await prisma.$executeRawUnsafe(statement);
      return;
    } catch (error: any) {
      const errorMessage = String(error?.meta?.message || error?.message || "").toLowerCase();
      const isConnectionClosed =
        error?.code === "P1017" ||
        errorMessage.includes("server has closed the connection") ||
        errorMessage.includes("connection") && errorMessage.includes("closed");
      if (!isConnectionClosed || attempt === 5) {
        throw error;
      }

      await prisma.$disconnect().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
      await prisma.$connect();
    }
  }
}

export async function initDatabase() {
  await prisma.$connect();

  const bootstrapStatements = [
    `
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        phone VARCHAR(50),
        password VARCHAR(255) NOT NULL,
        services VARCHAR(50)[] DEFAULT '{}',
        role VARCHAR(20) DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS nfc_cards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        public_slug VARCHAR(255) UNIQUE NOT NULL,
        full_name VARCHAR(255),
        title VARCHAR(255),
        company VARCHAR(255),
        email VARCHAR(255),
        phone VARCHAR(50),
        website VARCHAR(255),
        linkedin VARCHAR(255),
        twitter VARCHAR(255),
        facebook VARCHAR(255),
        instagram VARCHAR(255),
        address TEXT,
        logo_url TEXT,
        theme_color VARCHAR(20) DEFAULT '#000000',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS loyalty_cards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        business_name VARCHAR(255),
        business_type VARCHAR(100),
        logo_url TEXT,
        primary_color VARCHAR(20) DEFAULT '#000000',
        secondary_color VARCHAR(20) DEFAULT '#ffffff',
        points_name VARCHAR(50) DEFAULT 'points',
        reward_title VARCHAR(100),
        reward_description TEXT,
        reward_points INTEGER DEFAULT 100,
        terms TEXT,
        website VARCHAR(255),
        contact_email VARCHAR(255),
        contact_phone VARCHAR(50),
        stamp_count INTEGER DEFAULT 10,
        stamp_shape VARCHAR(50) DEFAULT 'circle',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS einvitations (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        event_name VARCHAR(255),
        event_type VARCHAR(100),
        host_name VARCHAR(255),
        venue_name VARCHAR(255),
        venue_address TEXT,
        event_date DATE,
        event_time TIME,
        dress_code VARCHAR(100),
        theme_color VARCHAR(20) DEFAULT '#000000',
        background_image TEXT,
        message TEXT,
        rsvp_email VARCHAR(255),
        rsvp_phone VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS loyalty_businesses (
        id UUID PRIMARY KEY,
        owner_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        slug VARCHAR(255) UNIQUE NOT NULL,
        logo_url TEXT,
        primary_color VARCHAR(20) DEFAULT '#000000',
        secondary_color VARCHAR(20) DEFAULT '#ffffff',
        points_name VARCHAR(50) DEFAULT 'points',
        reward_title VARCHAR(100),
        reward_description TEXT,
        reward_points INTEGER DEFAULT 100,
        terms TEXT,
        website VARCHAR(255),
        contact_email VARCHAR(255),
        contact_phone VARCHAR(50),
        stamp_count INTEGER DEFAULT 10,
        stamp_shape VARCHAR(50) DEFAULT 'circle',
        apple_pass_type_identifier VARCHAR(255),
        apple_team_identifier VARCHAR(255),
        google_issuer_id VARCHAR(255),
        google_class_suffix VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS loyalty_visitors (
        id UUID PRIMARY KEY,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS loyalty_membership_cards (
        id UUID PRIMARY KEY,
        user_id UUID REFERENCES loyalty_visitors(id) ON DELETE CASCADE,
        business_id UUID REFERENCES loyalty_businesses(id) ON DELETE CASCADE,
        points INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, business_id)
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id VARCHAR(255) PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        used_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS auth_token_versions (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        token_version INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE TABLE IF NOT EXISTS security_audit_logs (
        id VARCHAR(255) PRIMARY KEY,
        user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        identifier VARCHAR(255) NULL,
        event_type VARCHAR(100) NOT NULL,
        ip_address VARCHAR(100) NULL,
        user_agent TEXT NULL,
        metadata JSONB NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    `
      CREATE INDEX IF NOT EXISTS password_reset_tokens_user_id_idx
      ON password_reset_tokens(user_id)
    `,
    `
      CREATE INDEX IF NOT EXISTS password_reset_tokens_token_hash_idx
      ON password_reset_tokens(token_hash)
    `,
    `
      CREATE INDEX IF NOT EXISTS security_audit_logs_user_id_idx
      ON security_audit_logs(user_id)
    `,
    `
      CREATE INDEX IF NOT EXISTS security_audit_logs_event_type_idx
      ON security_audit_logs(event_type)
    `,
    `
      ALTER TABLE nfc_cards
      ADD COLUMN IF NOT EXISTS public_slug VARCHAR(255)
    `,
    `
      UPDATE nfc_cards
      SET public_slug = CONCAT(
        COALESCE(
          NULLIF(
            REGEXP_REPLACE(LOWER(COALESCE(full_name, company, 'profile')), '[^a-z0-9]+', '-', 'g'),
            ''
          ),
          'profile'
        ),
        '-',
        SUBSTRING(MD5(CONCAT(id::text, '-', user_id::text)), 1, 6)
      )
      WHERE public_slug IS NULL OR BTRIM(public_slug) = ''
    `,
    `
      CREATE UNIQUE INDEX IF NOT EXISTS nfc_cards_public_slug_unique_idx
      ON nfc_cards(public_slug)
    `,
    `
      ALTER TABLE nfc_cards
      ALTER COLUMN public_slug SET NOT NULL
    `,
    `
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS services VARCHAR(50)[] DEFAULT '{}'
    `,
    `
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'user'
    `,
    `
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS last_login TIMESTAMP
    `,
    `
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS old_price_cents INTEGER
    `,
    `
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS features TEXT[] DEFAULT '{}'
    `,
    `
      ALTER TABLE loyalty_cards
      ADD COLUMN IF NOT EXISTS stamp_count INTEGER DEFAULT 10
    `,
    `
      ALTER TABLE loyalty_cards
      ADD COLUMN IF NOT EXISTS stamp_shape VARCHAR(50) DEFAULT 'circle'
    `,
  ];

  for (const statement of bootstrapStatements) {
    await executeBootstrapStatement(statement);
  }

  const seededAdminEmail = ADMIN_EMAILS[0];
  if (seededAdminEmail && ADMIN_PASSWORD) {
    const existingAdmin = await prisma.user.findUnique({
      where: { email: seededAdminEmail },
      select: { id: true },
    });

    if (!existingAdmin) {
      const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await prisma.user.create({
        data: {
          name: "BoldTap Admin",
          email: seededAdminEmail,
          phone: null,
          password: hashedPassword,
          services: ["nfc", "loyalty", "einvite"],
          role: "admin",
          lastLogin: null,
        },
      });
    }
  }

  await Promise.all([
    prismaAny.product.upsert({
      where: { slug: "standard" },
      update: {
        name: "Bold Standard",
        description: "Essential digital business card with NFC and QR code technology.",
        oldPriceCents: 8500,
        priceCents: 7500,
        currency: "usd",
        features: ["NFC Enabled", "QR Code", "Digital Profile", "Basic Analytics"],
      },
      create: {
        slug: "standard",
        name: "Bold Standard",
        description: "Essential digital business card with NFC and QR code technology.",
        oldPriceCents: 8500,
        priceCents: 7500,
        currency: "usd",
        features: ["NFC Enabled", "QR Code", "Digital Profile", "Basic Analytics"],
      },
    }),
    prismaAny.product.upsert({
      where: { slug: "premium" },
      update: {
        name: "Bold Premium",
        description: "Advanced features with premium design and enhanced analytics.",
        oldPriceCents: 19000,
        priceCents: 17000,
        currency: "usd",
        features: ["Everything in Standard", "Premium Materials", "Advanced Analytics", "Priority Support"],
      },
      create: {
        slug: "premium",
        name: "Bold Premium",
        description: "Advanced features with premium design and enhanced analytics.",
        oldPriceCents: 19000,
        priceCents: 17000,
        currency: "usd",
        features: ["Everything in Standard", "Premium Materials", "Advanced Analytics", "Priority Support"],
      },
    }),
    prismaAny.product.upsert({
      where: { slug: "custom" },
      update: {
        name: "Bold Custom",
        description: "Customized design to match your brand identity perfectly.",
        oldPriceCents: 10000,
        priceCents: 9000,
        currency: "usd",
        features: ["Custom Design", "Brand Colors", "Logo Printing", "Bulk Discounts"],
      },
      create: {
        slug: "custom",
        name: "Bold Custom",
        description: "Customized design to match your brand identity perfectly.",
        oldPriceCents: 10000,
        priceCents: 9000,
        currency: "usd",
        features: ["Custom Design", "Brand Colors", "Logo Printing", "Bulk Discounts"],
      },
    }),
    prismaAny.product.upsert({
      where: { slug: "button" },
      update: {
        name: "Bold Button",
        description: "Compact button-style card for easy carrying and sharing.",
        oldPriceCents: 4000,
        priceCents: 3500,
        currency: "usd",
        features: ["Ultra Compact", "Keychain Friendly", "NFC & QR", "Durable Design"],
      },
      create: {
        slug: "button",
        name: "Bold Button",
        description: "Compact button-style card for easy carrying and sharing.",
        oldPriceCents: 4000,
        priceCents: 3500,
        currency: "usd",
        features: ["Ultra Compact", "Keychain Friendly", "NFC & QR", "Durable Design"],
      },
    }),
    prismaAny.product.upsert({
      where: { slug: "band" },
      update: {
        name: "Bold Band",
        description: "Wearable band design for hands-free networking.",
        oldPriceCents: 5000,
        priceCents: 4800,
        currency: "usd",
        features: ["Wearable Design", "Silicone Band", "Water Resistant", "Multiple Colors"],
      },
      create: {
        slug: "band",
        name: "Bold Band",
        description: "Wearable band design for hands-free networking.",
        oldPriceCents: 5000,
        priceCents: 4800,
        currency: "usd",
        features: ["Wearable Design", "Silicone Band", "Water Resistant", "Multiple Colors"],
      },
    }),
    prismaAny.product.upsert({
      where: { slug: "ring" },
      update: {
        name: "Bold Ring",
        description: "Premium ring design with elegant NFC technology integration.",
        oldPriceCents: 22000,
        priceCents: 20000,
        currency: "usd",
        features: ["Premium Metal", "Elegant Design", "Gift Box Included", "Lifetime Warranty"],
      },
      create: {
        slug: "ring",
        name: "Bold Ring",
        description: "Premium ring design with elegant NFC technology integration.",
        oldPriceCents: 22000,
        priceCents: 20000,
        currency: "usd",
        features: ["Premium Metal", "Elegant Design", "Gift Box Included", "Lifetime Warranty"],
      },
    }),
  ]);
}
