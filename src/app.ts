// import express from "express";
// import session from "express-session";
// import passport from "passport";
// import helmet from "helmet";
// import compression from "compression";
// import morgan from "morgan";
// import rateLimit from "express-rate-limit";
// import "./config/passport"; // Import Passport configuration
// import { SESSION_SECRET } from "./config/env";
// import adminRoutes from "./routes/adminRoutes";
// import authRoutes from "./routes/authRoutes";
// import ecommerceRoutes from "./routes/ecommerceRoutes";
// import loyaltyRoutes from "./routes/loyaltyRoutes";
// import paymentRoutes from "./routes/paymentRoutes";
// import profileRoutes from "./routes/profileRoutes";
// import publicRoutes from "./routes/publicRoutes";

// const app = express();

// app.set("trust proxy", 1);
// app.use(helmet());
// app.use(compression());
// app.use(morgan("combined"));
// app.use(
//   rateLimit({
//     windowMs: 15 * 60 * 1000,
//     limit: 300,
//     standardHeaders: true,
//     legacyHeaders: false,
//   }),
// );

// // Session configuration
// app.use(
//   session({
//     secret: SESSION_SECRET,
//     resave: false,
//     saveUninitialized: false,
//     cookie: {
//       secure: process.env.NODE_ENV === "production",
//       httpOnly: true,
//       sameSite: "lax",
//       maxAge: 1000 * 60 * 60 * 24 * 7,
//     },
//   }),
// );

// // Passport initialization
// app.use(passport.initialize());
// app.use(passport.session());

// app.use((req, res, next) => {
//   const requestOrigin = req.headers.origin;
//   if (requestOrigin) {
//     res.setHeader("Access-Control-Allow-Origin", requestOrigin);
//     res.setHeader("Vary", "Origin");
//   } else {
//     res.setHeader("Access-Control-Allow-Origin", "*");
//   }
//   res.setHeader("Access-Control-Allow-Credentials", "true");
//   res.setHeader(
//     "Access-Control-Allow-Methods",
//     "GET,HEAD,PUT,PATCH,POST,DELETE",
//   );
//   res.setHeader(
//     "Access-Control-Allow-Headers",
//     "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Loyalty-Visitor-Id",
//   );
//   if (req.method === "OPTIONS") {
//     return res.sendStatus(200);
//   }
//   next();
// });

// app.use(express.json());

// // Raw body parsing for Stripe webhooks - MUST be before other JSON parsing
// app.use("/payment/webhook", express.raw({ type: "application/json" }));

// app.use("/auth", authRoutes);
// app.use("/admin", adminRoutes);
// app.use("/profiles", profileRoutes);
// app.use("/loyalty", loyaltyRoutes);
// app.use("/payment", paymentRoutes);
// app.use("/ecommerce", ecommerceRoutes);
// app.use("/api", publicRoutes);

// app.get("/health", (_req, res) => {
//   res.json({ success: true, status: "ok" });
// });

// export default app;

import express from "express";
import session from "express-session";
import passport from "passport";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import "./config/passport";
import { SESSION_SECRET, IS_PRODUCTION, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS } from "./config/env";
import {
  globalRateLimiter,
  authRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  passwordResetRateLimiter,
  apiRateLimiter,
} from "./middleware/rateLimitMiddleware";

import adminRoutes from "./routes/adminRoutes";
import authRoutes from "./routes/authRoutes";
import ecommerceRoutes from "./routes/ecommerceRoutes";
import loyaltyRoutes from "./routes/loyaltyRoutes";
import profileRoutes from "./routes/profileRoutes";
import publicRoutes from "./routes/publicRoutes";

const app = express();

// Trust reverse proxy (for production deployments like Render, Railway, Nginx)
app.set("trust proxy", 1);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: IS_PRODUCTION ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  } : false,
}));
app.use(compression());
app.use(morgan(IS_PRODUCTION ? "combined" : "dev"));

// Global rate limiting
app.use(globalRateLimiter);

// Session configuration
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: IS_PRODUCTION,
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  })
);

// Passport authentication
app.use(passport.initialize());
app.use(passport.session());

// Dynamic CORS handling
app.use((req, res, next) => {
  const requestOrigin = req.headers.origin;

  if (requestOrigin) {
    res.setHeader("Access-Control-Allow-Origin", requestOrigin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }

  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Loyalty-Visitor-Id"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }

  next();
});

// Standard JSON parsing for all non-Stripe routes
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));

// Rate limited routes
app.use("/auth/login", loginRateLimiter);
app.use("/auth/register", registerRateLimiter);
app.use("/auth/forgot-password", passwordResetRateLimiter);
app.use("/auth", authRateLimiter);

// API rate limiting
app.use("/api", apiRateLimiter);
app.use("/profiles", apiRateLimiter);
app.use("/loyalty", apiRateLimiter);
app.use("/ecommerce", apiRateLimiter);

// Route registration
app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use("/profiles", profileRoutes);
app.use("/loyalty", loyaltyRoutes);
app.use("/ecommerce", ecommerceRoutes);
app.use("/api", publicRoutes);

// Health check endpoint
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// 404 fallback handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
  });
});

// Global error handler
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("Global app error:", err);

    res.status(err.status || 500).json({
      success: false,
      error: IS_PRODUCTION ? "Internal server error" : err.message,
    });
  }
);

export default app;