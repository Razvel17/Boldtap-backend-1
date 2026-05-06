import { Router } from "express";
import { addLoyaltyPoints, getAppleWalletPass, getGoogleWalletLink, initializeLoyaltyCard } from "../controllers/loyaltyController";
import { authenticate } from "../middleware/authMiddleware";

const router = Router();

router.post("/card/init", initializeLoyaltyCard);
router.post("/card/add-points", authenticate, addLoyaltyPoints);
router.get("/wallet/apple/:cardId", getAppleWalletPass);
router.post("/wallet/google/:cardId", getGoogleWalletLink);

export default router;
