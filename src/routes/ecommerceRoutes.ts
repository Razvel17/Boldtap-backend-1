import { Router } from "express";
import { authenticate } from "../middleware/authMiddleware";
import {
  addCartItem,
  createOrder,
  getCart,
  getOrder,
  getOrders,
  getProducts,
  getWishlist,
  toggleWishlistItem,
  updateCartItemQuantity,
  getCommerceKpis,
} from "../controllers/ecommerceController";

const router = Router();

router.get("/products", getProducts);

router.get("/cart", authenticate, getCart);
router.post("/cart/items", authenticate, addCartItem);
router.patch("/cart/items", authenticate, updateCartItemQuantity);

router.post("/orders", authenticate, createOrder);
router.get("/orders", authenticate, getOrders);
router.get("/orders/:id", authenticate, getOrder);

router.get("/wishlist", authenticate, getWishlist);
router.post("/wishlist/toggle", authenticate, toggleWishlistItem);
router.get("/analytics/kpis", authenticate, getCommerceKpis);

export default router;
