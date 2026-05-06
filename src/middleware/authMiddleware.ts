import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/env";
import { getCurrentTokenVersion, getUserById } from "../services/authServices";

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader)
    return res.status(401).json({ success: false, error: "No token provided" });

  const token = authHeader.split(" ")[1];
  if (!token)
    return res.status(401).json({ success: false, error: "No token provided" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as unknown as {
      userId: number;
      email: string;
      tokenVersion?: number;
    };
    const currentTokenVersion = await getCurrentTokenVersion(decoded.userId);
    const incomingTokenVersion = decoded.tokenVersion ?? 0;
    if (incomingTokenVersion !== currentTokenVersion) {
      return res.status(401).json({ success: false, error: "Session expired. Please log in again." });
    }

    const user = await getUserById(decoded.userId);
    if (!user)
      return res.status(404).json({ success: false, error: "User not found" });

    (req as any).user = {
      id: user.id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      services: user.services,
      lastLogin: user.lastLogin,
    };
    next();
  } catch {
    return res.status(401).json({ success: false, error: "Invalid token" });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user as { role?: string } | undefined;

  if (user?.role !== "admin") {
    return res
      .status(403)
      .json({ success: false, error: "Admin access is required" });
  }

  next();
}
