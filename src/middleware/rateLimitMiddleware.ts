import type { Request, Response, NextFunction } from "express";
import rateLimit, { RateLimitRequestHandler } from "express-rate-limit";

// Type augmentation for express-rate-limit
declare global {
  namespace Express {
    interface Request {
      rateLimit?: {
        limit: number;
        current: number;
        remaining: number;
        resetTime: Date | undefined;
      };
    }
  }
}

/**
 * Global rate limiter - applied to all routes
 * IP-based limiting to prevent brute force attacks
 */
export const globalRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000"), // 15 minutes
  limit: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "300"),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    return (req.ip || (req.socket && req.socket.remoteAddress) || "unknown") as string;
  },
  skip: (req: Request) => {
    // Skip health checks
    return req.path === "/health";
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: "Too many requests from this IP, please try again after 15 minutes.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Auth endpoints rate limiter - stricter limits
 * Combines IP + email/identifier for enhanced protection
 */
export const authRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: parseInt(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS || "10"),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const identifier = (req.body?.email || req.body?.identifier || "") as string;
    return `${req.ip || "unknown"}:${identifier}`;
  },
  skip: (req: Request) => {
    return !req.body?.email && !req.body?.identifier;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: "Too many authentication attempts. Please try again later.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Login endpoint rate limiter - aggressive for security
 * Per email + IP combination
 */
export const loginRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5, // Max 5 login attempts
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const email = (req.body?.email || "") as string;
    return `login:${req.ip || "unknown"}:${email}`;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error:
        "Too many login attempts from this IP. Account temporarily locked. Try again in 15 minutes.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Register endpoint rate limiter
 * Per IP to prevent account enumeration
 */
export const registerRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5, // Max 5 registrations per hour
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    return `register:${req.ip || "unknown"}`;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: "Too many registration attempts from this IP. Please try again in 1 hour.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Password reset rate limiter
 * Per IP + email combination
 */
export const passwordResetRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 3, // Max 3 reset attempts per hour
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const identifier = (req.body?.identifier || "") as string;
    return `reset:${req.ip || "unknown"}:${identifier}`;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error:
        "Too many password reset attempts. Please try again in 1 hour.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * Payment endpoints rate limiter
 * Per user ID + IP combination
 */
export const paymentRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 10, // Max 10 payment requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const userId = ((req as any).user?.id || "anonymous") as string;
    return `payment:${req.ip || "unknown"}:${userId}`;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: "Too many payment requests. Please try again after 1 minute.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});

/**
 * API endpoints rate limiter - moderate limits
 * Per user or per IP
 */
export const apiRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30, // Max 30 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const userId = ((req as any).user?.id || "anonymous") as string;
    return `api:${req.ip || "unknown"}:${userId}`;
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: "API rate limit exceeded. Please try again after 1 minute.",
      retryAfter: req.rateLimit?.resetTime,
    });
  },
});
