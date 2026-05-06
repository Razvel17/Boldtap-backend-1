import { Router } from "express";
import {
  createCheckoutSession,
  handleWebhook,
} from "../controllers/paymentController";
import { verifyPaymentStatus } from "../controllers/paymentVerificationController";
import { authenticate } from "../middleware/authMiddleware";

const router = Router();

// Create Stripe checkout session
router.post("/create-checkout-session", authenticate, createCheckoutSession);

// Verify payment status and get user services
router.get("/verify-status", authenticate, verifyPaymentStatus);

// Stripe webhook
router.post("/webhook", handleWebhook);

export default router;
