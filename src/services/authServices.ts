import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../config/db";
import { ADMIN_EMAILS, FRONTEND_URL, JWT_SECRET, RESEND_API_KEY, RESEND_FROM_EMAIL } from "../config/env";
import validatePassword from "../utils/validatePassword";

export type UserRole = "user" | "admin";
const ALLOWED_SERVICE_IDS = new Set(["nfc", "loyalty", "einvite"]);
const PASSWORD_RESET_TOKEN_EXPIRY_MINUTES = 30;
const WHATSAPP_NUMBER = "+255673353890";
const prismaAny = prisma as any;

type SecurityEvent =
  | "password_reset_requested"
  | "password_reset_requested_unknown_identifier"
  | "password_reset_email_sent"
  | "password_reset_email_failed"
  | "password_reset_success"
  | "password_reset_failed_invalid_token";

type SerializableUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  services: string[];
  role: string;
  lastLogin: Date | null;
};

function normalizeUserId(userId: number | string) {
  return Number(userId);
}

async function getTokenVersion(userId: number) {
  const rows = await prisma.$queryRawUnsafe<Array<{ token_version: number }>>(
    `SELECT token_version FROM auth_token_versions WHERE user_id = $1 LIMIT 1`,
    userId,
  );
  return rows?.[0]?.token_version ?? 0;
}

async function ensureTokenVersionRow(userId: number) {
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO auth_token_versions (user_id, token_version, updated_at)
      VALUES ($1, 0, CURRENT_TIMESTAMP)
      ON CONFLICT (user_id) DO NOTHING
    `,
    userId,
  );
}

async function incrementTokenVersion(userId: number) {
  const rows = await prisma.$queryRawUnsafe<Array<{ token_version: number }>>(
    `
      INSERT INTO auth_token_versions (user_id, token_version, updated_at)
      VALUES ($1, 1, CURRENT_TIMESTAMP)
      ON CONFLICT (user_id)
      DO UPDATE SET token_version = auth_token_versions.token_version + 1, updated_at = CURRENT_TIMESTAMP
      RETURNING token_version
    `,
    userId,
  );
  return rows?.[0]?.token_version ?? 1;
}

export async function createAuthTokenForUser(userId: number, email: string) {
  const tokenVersion = await getTokenVersion(userId);
  return jwt.sign({ userId, email, tokenVersion }, JWT_SECRET, { expiresIn: "7d" });
}

export async function getCurrentTokenVersion(userId: number) {
  return getTokenVersion(userId);
}

async function logSecurityEvent(payload: {
  userId?: number | null;
  identifier?: string | null;
  eventType: SecurityEvent;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  try {
    await prisma.$executeRawUnsafe(
      `
        INSERT INTO security_audit_logs (
          id, user_id, identifier, event_type, ip_address, user_agent, metadata, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, CURRENT_TIMESTAMP)
      `,
      crypto.randomUUID(),
      payload.userId ?? null,
      payload.identifier ?? null,
      payload.eventType,
      payload.ipAddress ?? null,
      payload.userAgent ?? null,
      JSON.stringify(payload.metadata ?? null),
    );
  } catch (error) {
    console.warn("Unable to write security audit log:", error);
  }
}

async function sendPasswordResetEmail(email: string, resetUrl: string) {
  if (!RESEND_API_KEY) {
    return { sent: false, reason: "RESEND_API_KEY missing" };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [email],
      subject: "Reset your BoldTap password",
      html: `
        <p>Hello,</p>
        <p>We received a request to reset your password.</p>
        <p><a href="${resetUrl}">Reset Password</a></p>
        <p>This link expires in ${PASSWORD_RESET_TOKEN_EXPIRY_MINUTES} minutes and can be used once.</p>
        <p>If you did not request this, you can ignore this email.</p>
      `,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    return { sent: false, reason: detail || "Resend API failed" };
  }

  return { sent: true };
}

async function getEntitledServices(userId: number): Promise<string[]> {
  const [paidOrderCount, loyaltyBusiness, loyaltyCardCount, eInviteCount] = await Promise.all([
    prisma.order.count({
      where: {
        userId,
        status: { in: ["paid", "fulfilled", "shipped", "delivered"] },
      },
    }),
    prisma.loyaltyBusiness.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    }),
    prisma.loyaltyCard.count({
      where: { userId },
    }),
    prisma.eInvitation.count({
      where: { userId },
    }),
  ]);

  const owned = new Set<string>();
  if (paidOrderCount > 0) owned.add("nfc");
  if (loyaltyBusiness || loyaltyCardCount > 0) owned.add("loyalty");
  if (eInviteCount > 0) owned.add("einvite");
  return [...owned];
}

async function serializeUser(user: SerializableUser) {
  const entitledServices = await getEntitledServices(user.id);
  return {
    id: user.id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    services: entitledServices,
    role: user.role === "admin" ? "admin" : "user",
    lastLogin: user.lastLogin?.toISOString() ?? null,
  };
}

function resolveRole(email: string, role?: string | null): UserRole {
  if (role === "admin" || ADMIN_EMAILS.includes(email.toLowerCase())) {
    return "admin";
  }

  return "user";
}

export async function register(name: string, email: string, phone: string, password: string) {
  const validation = validatePassword(password);
  if (!validation.valid) return { success: false, error: validation.error };

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return { success: false, error: "Email already exists" };
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        phone: phone || null,
        password: hashedPassword,
        services: [],
        role: resolveRole(email),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        services: true,
        role: true,
        lastLogin: true,
      },
    });

    await ensureTokenVersionRow(newUser.id);

    const token = await createAuthTokenForUser(newUser.id, newUser.email);

    return { success: true, user: await serializeUser(newUser), token };
  } catch (error) {
    console.error("Registration error:", error);
    return { success: false, error: "Registration failed" };
  }
}

export async function login(email: string, password: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        password: true,
        services: true,
        role: true,
        lastLogin: true,
      },
    });

    if (!user) {
      return { success: false, error: "Invalid email or password" };
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return { success: false, error: "Invalid email or password" };
    }

    const loggedInUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLogin: new Date(),
        role: resolveRole(user.email, user.role),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        services: true,
        role: true,
        lastLogin: true,
      },
    });

    await ensureTokenVersionRow(loggedInUser.id);
    const token = await createAuthTokenForUser(loggedInUser.id, loggedInUser.email);

    return { success: true, user: await serializeUser(loggedInUser), token };
  } catch (error) {
    console.error("Login error:", error);
    return { success: false, error: "Login failed" };
  }
}

export async function getUserById(userId: number | string) {
  return prisma.user.findUnique({
    where: { id: normalizeUserId(userId) },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      services: true,
      role: true,
      lastLogin: true,
    },
  });
}

export async function updateUserAccount(
  userId: number | string,
  payload: {
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  },
) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: normalizeUserId(userId) },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        password: true,
        services: true,
        role: true,
        lastLogin: true,
      },
    });

    if (!user) {
      return { success: false, error: "User not found" };
    }

    const nextEmail = payload.email?.trim().toLowerCase() || user.email;
    const nextPassword = payload.newPassword?.trim() || "";
    const changingEmail = nextEmail !== user.email;
    const changingPassword = nextPassword.length > 0;

    if (!changingEmail && !changingPassword) {
      return { success: false, error: "No account changes were provided" };
    }

    if (!payload.currentPassword) {
      return { success: false, error: "Current password is required" };
    }

    const passwordMatches = await bcrypt.compare(payload.currentPassword, user.password);
    if (!passwordMatches) {
      return { success: false, error: "Current password is incorrect" };
    }

    if (changingEmail) {
      const existingUser = await prisma.user.findUnique({
        where: { email: nextEmail },
        select: { id: true },
      });

      if (existingUser && existingUser.id !== user.id) {
        return { success: false, error: "That email is already in use" };
      }
    }

    if (changingPassword) {
      const validation = validatePassword(nextPassword);
      if (!validation.valid) {
        return { success: false, error: validation.error || "Invalid password" };
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        email: nextEmail,
        ...(changingPassword
          ? { password: await bcrypt.hash(nextPassword, 10) }
          : {}),
        role: resolveRole(nextEmail),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        services: true,
        role: true,
        lastLogin: true,
      },
    });

    return { success: true, user: await serializeUser(updatedUser) };
  } catch (error) {
    console.error("Update account error:", error);
    return { success: false, error: "Failed to update account" };
  }
}

export async function getUserServices(userId: number | string) {
  const user = await prisma.user.findUnique({
    where: { id: normalizeUserId(userId) },
    select: { services: true },
  });

  return user?.services ?? [];
}

export async function updateUserServices(userId: number | string, services: string[]) {
  try {
    console.log("updateUserServices called with:", { userId, services, type: typeof userId });

    if (!Array.isArray(services) || services.some((service) => typeof service !== "string")) {
      return { success: false, error: "Services must be an array of strings" };
    }

    const normalizedUserId = Number(userId);
    console.log("normalizedUserId:", normalizedUserId);

    const normalizedServices = [...new Set(
      services
        .map((service) => service.trim().toLowerCase())
        .filter((service) => ALLOWED_SERVICE_IDS.has(service)),
    )];

    console.log("normalizedServices:", normalizedServices);

    const user = await prisma.user.findUnique({
      where: { id: normalizedUserId },
      select: { id: true, email: true, services: true },
    });

    console.log("Found user:", user);

    if (!user) {
      return { success: false, error: "User not found" };
    }

    console.log("User services:", user.services);
    console.log("User id:", user.id);

    // Always create a service request - don't filter out existing services
    const newServices = normalizedServices;

    console.log("New services to create:", newServices);

    // Check if there's already a pending request for this service
    for (const serviceId of newServices) {
      // First check if service request exists
      const existingRequest = await prisma.serviceRequest.findFirst({
        where: {
          userId: user.id,
          serviceId: serviceId,
          status: "pending",
        },
      });

      console.log("Checking existing request for:", serviceId, existingRequest);

      if (!existingRequest) {
        // Create the service request using prisma directly
        const result = await prisma.serviceRequest.create({
          data: {
            userId: user.id,
            serviceId: serviceId,
            status: "pending",
          },
        });
        console.log("Created service request:", result);
      } else {
        console.log("Pending request already exists for:", serviceId);
      }
    }

    // Build WhatsApp URL regardless - user may want to contact about the service
    const serviceList = newServices.length > 0 ? newServices.join(", ") : services.join(", ");
    const whatsappMessage = `Hello BoldTap, I need to activate service(s): ${serviceList}. My account email is ${user.email}.`;
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(whatsappMessage)}`;

    console.log("Returning whatsappUrl:", whatsappUrl);
    console.log("Returning with newServices:", newServices);

    return { success: true, pendingServices: newServices, whatsappUrl };
  } catch (error) {
    console.error("Update services error:", error);
    return { success: false, error: "Failed to update services" };
  }
}

export async function serializeCurrentUser(user: SerializableUser) {
  return serializeUser(user);
}

function buildPasswordResetToken() {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

export async function requestPasswordReset(identifier: string, context?: { ipAddress?: string | null; userAgent?: string | null }) {
  const normalized = identifier.trim().toLowerCase();
  const ipAddress = context?.ipAddress ?? null;
  const userAgent = context?.userAgent ?? null;
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: normalized }, { phone: identifier.trim() }],
    },
    select: { id: true, email: true },
  });

  if (!user) {
    await logSecurityEvent({
      eventType: "password_reset_requested_unknown_identifier",
      identifier: normalized,
      ipAddress,
      userAgent,
    });
    return { success: true, message: "If an account exists, password reset instructions have been sent." };
  }

  await logSecurityEvent({
    userId: user.id,
    identifier: normalized,
    eventType: "password_reset_requested",
    ipAddress,
    userAgent,
  });

  await prismaAny.passwordResetToken.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  const { rawToken, tokenHash } = buildPasswordResetToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);

  await prismaAny.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  const message = "If an account exists, password reset instructions have been sent.";
  const devResetUrl =
    process.env.NODE_ENV === "production"
      ? undefined
      : `${FRONTEND_URL.replace(/\/$/, "")}/reset-password?token=${rawToken}`;
  const resetUrl = `${FRONTEND_URL.replace(/\/$/, "")}/reset-password?token=${rawToken}`;
  const emailResult = await sendPasswordResetEmail(user.email, resetUrl);

  await logSecurityEvent({
    userId: user.id,
    identifier: normalized,
    eventType: emailResult.sent ? "password_reset_email_sent" : "password_reset_email_failed",
    ipAddress,
    userAgent,
    metadata: emailResult.sent ? { provider: "resend" } : { provider: "resend", reason: emailResult.reason || "unknown" },
  });

  return {
    success: true,
    message,
    devResetToken: process.env.NODE_ENV === "production" ? undefined : rawToken,
    devResetUrl,
  };
}

export async function resetPassword(
  token: string,
  newPassword: string,
  confirmPassword: string,
  context?: { ipAddress?: string | null; userAgent?: string | null }
) {
  const ipAddress = context?.ipAddress ?? null;
  const userAgent = context?.userAgent ?? null;
  if (!token || !newPassword || !confirmPassword) {
    return { success: false, error: "Token and password fields are required." };
  }

  if (newPassword !== confirmPassword) {
    return { success: false, error: "Passwords do not match." };
  }

  const validation = validatePassword(newPassword);
  if (!validation.valid) {
    return { success: false, error: validation.error || "Invalid password." };
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const resetRecord = await prismaAny.passwordResetToken.findFirst({
    where: {
      tokenHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!resetRecord) {
    await logSecurityEvent({
      eventType: "password_reset_failed_invalid_token",
      ipAddress,
      userAgent,
      metadata: { reason: "invalid_or_expired_token" },
    });
    return { success: false, error: "Invalid or expired reset token." };
  }

  const nextHash = await bcrypt.hash(newPassword, 10);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetRecord.userId },
      data: { password: nextHash },
    }),
    prismaAny.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: { usedAt: new Date() },
    }),
    prismaAny.passwordResetToken.updateMany({
      where: { userId: resetRecord.userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
  ]);

  const nextTokenVersion = await incrementTokenVersion(resetRecord.userId);

  await logSecurityEvent({
    userId: resetRecord.userId,
    eventType: "password_reset_success",
    ipAddress,
    userAgent,
    metadata: { tokenVersion: nextTokenVersion },
  });

  return { success: true, message: "Your password has been successfully reset." };
}
