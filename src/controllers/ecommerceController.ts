import type { Request, Response } from "express";
import {
  addToCart,
  createOrderFromCart,
  getOrderById,
  getOrCreateCart,
  listOrders,
  listProducts,
  listWishlist,
  toggleWishlist,
  updateCartItem,
  getKpiSummary,
} from "../services/ecommerceServices";

export async function getProducts(req: Request, res: Response) {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const sort = typeof req.query.sort === "string" ? req.query.sort : undefined;
  const products = await listProducts(search, sort);
  res.json({ success: true, data: products });
}

export async function getCart(req: Request, res: Response) {
  const cart = await getOrCreateCart((req as any).user);
  res.json({ success: true, data: cart });
}

export async function addCartItem(req: Request, res: Response) {
  try {
    const { productId, quantity = 1 } = req.body;
    const cart = await addToCart((req as any).user, String(productId), Number(quantity));
    res.json({ success: true, data: cart });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || "Unable to add item" });
  }
}

export async function updateCartItemQuantity(req: Request, res: Response) {
  try {
    const { productId, quantity } = req.body;
    const cart = await updateCartItem((req as any).user, String(productId), Number(quantity));
    res.json({ success: true, data: cart });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || "Unable to update cart item" });
  }
}

export async function createOrder(req: Request, res: Response) {
  try {
    const order = await createOrderFromCart((req as any).user);
    res.status(201).json({ success: true, data: order });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || "Unable to create order" });
  }
}

export async function getOrders(req: Request, res: Response) {
  const orders = await listOrders((req as any).user);
  res.json({ success: true, data: orders });
}

export async function getOrder(req: Request, res: Response) {
  const orderId = req.params.id;
  if (!orderId) {
    return res.status(400).json({ success: false, error: "Order ID is required" });
  }
  const normalizedOrderId = Array.isArray(orderId) ? orderId[0] : orderId;
  if (!normalizedOrderId) {
    return res.status(400).json({ success: false, error: "Order ID is required" });
  }
  const order = await getOrderById((req as any).user, normalizedOrderId);
  if (!order) {
    return res.status(404).json({ success: false, error: "Order not found" });
  }
  return res.json({ success: true, data: order });
}

export async function getWishlist(req: Request, res: Response) {
  const items = await listWishlist((req as any).user);
  res.json({ success: true, data: items });
}

export async function toggleWishlistItem(req: Request, res: Response) {
  const { productId } = req.body;
  const result = await toggleWishlist((req as any).user, String(productId));
  res.json({ success: true, data: result });
}

export async function getCommerceKpis(_req: Request, res: Response) {
  const data = await getKpiSummary();
  res.json({ success: true, data });
}
