import { Router } from "express";
import {
  createAppleWalletBySlug,
  createGoogleWalletBySlug,
  getPublicNfcProfile,
} from "../controllers/profileController";

const router = Router();

router.get("/profile/:slug", getPublicNfcProfile);
router.post("/wallet/apple", createAppleWalletBySlug);
router.post("/wallet/google", createGoogleWalletBySlug);

export default router;
