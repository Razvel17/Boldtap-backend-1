import type { Request, Response } from "express";
import { prisma } from "../config/db";
import { FRONTEND_URL } from "../config/env";
import * as authService from "../services/authServices";

const resetRequestAttempts = new Map<string, { count: number; firstAt: number }>();
const RESET_WINDOW_MS = 15 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;

function isRateLimited(key: string) {
  const now = Date.now();
  const current = resetRequestAttempts.get(key);

  if (!current || now - current.firstAt > RESET_WINDOW_MS) {
    resetRequestAttempts.set(key, { count: 1, firstAt: now });
    return false;
  }

  if (current.count >= RESET_MAX_ATTEMPTS) {
    return true;
  }

  current.count += 1;
  resetRequestAttempts.set(key, current);
  return false;
}

export async function register(req: Request, res: Response) {
  const { name, email, phone, password } = req.body;
  const result = await authService.register(name, email, phone, password);
  res.status(result.success ? 200 : 400).json(result);
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body;
  const result = await authService.login(email, password);
  res.status(result.success ? 200 : 400).json(result);
}

export async function logout(req: Request, res: Response) {
  res.json({ success: true, message: "Logged out" });
}

export async function getCurrentUser(req: Request, res: Response) {
  const user = (req as any).user;
  const currentUser = await authService.getUserById(user.id);

  if (!currentUser) {
    return res.status(404).json({ success: false, error: "User not found" });
  }

  res.json({
    success: true,
    user: await authService.serializeCurrentUser(currentUser),
  });
}

export async function updateServices(req: Request, res: Response) {
  const user = (req as any).user;
  const { services } = req.body;
  const result = await authService.updateUserServices(user.id, services);
  res.status(result.success ? 200 : 400).json(result);
}

export async function getUserPendingRequests(req: Request, res: Response) {
  try {
    const user = (req as any).user;
    const prismaAny = prisma as any;
    const requests = await prismaAny.serviceRequest.findMany({
      where: {
        userId: user.id,
        status: "pending",
      },
      select: {
        id: true,
        serviceId: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      success: true,
      data: requests.map((r: any) => ({
        id: r.id,
        serviceId: r.serviceId,
        requestedAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    console.error("Error fetching pending requests:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch pending requests",
    });
  }
}

export async function updateAccount(req: Request, res: Response) {
  const user = (req as any).user;
  const { email, currentPassword, newPassword } = req.body;
  const result = await authService.updateUserAccount(user.id, {
    email,
    currentPassword,
    newPassword,
  });
  res.status(result.success ? 200 : 400).json(result);
}

export async function googleAuthCallback(req: Request, res: Response) {
  try {
    const user = req.user as any;
    const loginUrl = new URL("/login", FRONTEND_URL);

    if (!user) {
      console.warn("❌ Google OAuth callback: User not authenticated");
      loginUrl.searchParams.set("error", "auth_failed");
      return res.redirect(loginUrl.toString());
    }

    const token = await authService.createAuthTokenForUser(user.id, user.email);

    console.log(`✅ Google OAuth callback successful for user: ${user.email}`);
    // Redirect to frontend with token in query params
    const redirectUrl = new URL("/login", FRONTEND_URL);
    redirectUrl.searchParams.set("token", token);
    res.redirect(redirectUrl.toString());
  } catch (error) {
    console.error("❌ Error in Google OAuth callback:", error);
    const loginUrl = new URL("/login", FRONTEND_URL);
    loginUrl.searchParams.set("error", "callback_error");
    res.redirect(loginUrl.toString());
  }
}

export async function forgotPassword(req: Request, res: Response) {
  const identifier = String(req.body?.identifier || "").trim();
  if (!identifier) {
    return res.status(400).json({ success: false, error: "Identifier is required." });
  }

  const rateLimitKey = `${req.ip || "unknown"}:${identifier.toLowerCase()}`;
  if (isRateLimited(rateLimitKey)) {
    return res.status(429).json({
      success: false,
      error: "Too many reset requests. Please try again later.",
    });
  }

  const result = await authService.requestPasswordReset(identifier, {
    ipAddress: req.ip ?? null,
    userAgent: req.headers["user-agent"] ?? null,
  });
  return res.json(result);
}

export async function resetPassword(req: Request, res: Response) {
  const token = String(req.body?.token || "");
  const newPassword = String(req.body?.newPassword || "");
  const confirmPassword = String(req.body?.confirmPassword || "");

  const result = await authService.resetPassword(token, newPassword, confirmPassword, {
    ipAddress: req.ip ?? null,
    userAgent: req.headers["user-agent"] ?? null,
  });
  return res.status(result.success ? 200 : 400).json(result);
}
