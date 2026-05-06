import { Router } from "express";
import { getCommerceOverview, getDashboard, getPendingServices, activateService } from "../controllers/adminController";
import { authenticate, requireAdmin } from "../middleware/authMiddleware";

const router = Router();

router.get("/dashboard", authenticate, requireAdmin, getDashboard);
router.get("/commerce", authenticate, requireAdmin, getCommerceOverview);
router.get("/pending-services", authenticate, requireAdmin, getPendingServices);
router.post("/activate-service", authenticate, requireAdmin, activateService);

export default router;
