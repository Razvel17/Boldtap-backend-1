import { Router } from "express";
import {
  getEinviteProfile,
  getLoyaltyInsights,
  getLoyaltyProfile,
  getNfcProfile,
  saveEinviteProfile,
  saveLoyaltyProfile,
  saveNfcProfile,
} from "../controllers/profileController";
import { authenticate } from "../middleware/authMiddleware";

const router = Router();

router.get("/nfc", authenticate, getNfcProfile);
router.put("/nfc", authenticate, saveNfcProfile);
router.get("/loyalty", authenticate, getLoyaltyProfile);
router.get("/loyalty/insights", authenticate, getLoyaltyInsights);
router.put("/loyalty", authenticate, saveLoyaltyProfile);
router.get("/einvite", authenticate, getEinviteProfile);
router.put("/einvite", authenticate, saveEinviteProfile);

export default router;
