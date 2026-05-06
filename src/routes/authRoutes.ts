import { Router } from "express";
import passport from "passport";
import * as authController from "../controllers/authController";
import { FRONTEND_URL } from "../config/env";
import {
  GOOGLE_AUTH_STRATEGY,
  isGoogleOAuthConfigured,
} from "../config/passport";
import { authenticate } from "../middleware/authMiddleware";

const router = Router();

function buildFrontendLoginRedirect(errorCode: string) {
  const redirectUrl = new URL("/login", FRONTEND_URL);
  redirectUrl.searchParams.set("error", errorCode);
  return redirectUrl.toString();
}

router.post("/register", authController.register);
router.post("/login", authController.login);
router.post("/logout", authController.logout);
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);
router.get("/me", authenticate, authController.getCurrentUser);
router.post("/services", authenticate, authController.updateServices);
router.get("/pending-requests", authenticate, authController.getUserPendingRequests);
router.patch("/account", authenticate, authController.updateAccount);

// Google OAuth routes
router.get("/google", (req, res, next) => {
  if (!isGoogleOAuthConfigured) {
    return res.redirect(buildFrontendLoginRedirect("google_not_configured"));
  }

  return passport.authenticate(GOOGLE_AUTH_STRATEGY, {
    scope: ["profile", "email"],
    accessType: "offline",
  })(req, res, next);
});

router.get(
  "/google/callback",
  (req, res, next) => {
    if (!isGoogleOAuthConfigured) {
      return res.redirect(buildFrontendLoginRedirect("google_not_configured"));
    }

    return passport.authenticate(GOOGLE_AUTH_STRATEGY, {
      failureRedirect: buildFrontendLoginRedirect("google_auth_failed"),
      session: false,
    })(req, res, next);
  },
  authController.googleAuthCallback,
);

export default router;
