import { Request, Response } from "express";
import Stripe from "stripe";
import { STRIPE_SECRET_KEY } from "../config/env";
import { prisma } from "../config/db";
const prismaAny = prisma as any;

const stripe = new Stripe(STRIPE_SECRET_KEY);

export const verifyPaymentStatus = async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.query;
    const userId = Number((req as any).user.id);

    if (!sessionId) {
      return res.status(400).json({ error: "Session ID is required" });
    }
    if (!Number.isFinite(userId)) {
      return res.status(401).json({ error: "Invalid authenticated user" });
    }

    // Fetch the session from Stripe
    let session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId as string);
    } catch (error: any) {
      console.error("Stripe session retrieve error:", error.message);
      return res.status(400).json({ error: "Invalid session ID" });
    }

    if (!session) {
      return res.status(404).json({ error: "Session not found" });
    }

    // First, try user-scoped lookups.
    let order = await prismaAny.order.findFirst({
      where: {
        stripeSessionId: sessionId as string,
        userId,
      },
      include: {
        items: { include: { product: true } },
        payments: true,
        user: true,
      },
    });

    if (!order && session?.metadata?.orderId) {
      console.log(
        `Order not found by stripeSessionId for user ${userId}, trying orderId from metadata: ${session.metadata.orderId}`
      );
      order = await prismaAny.order.findFirst({
        where: {
          id: session.metadata.orderId as string,
          userId,
        },
        include: {
          items: { include: { product: true } },
          payments: true,
          user: true,
        },
      });
    }

    // Fallback: try without user filter and then enforce ownership explicitly.
    if (!order) {
      order = await prismaAny.order.findFirst({
        where: { stripeSessionId: sessionId as string },
        include: {
          items: { include: { product: true } },
          payments: true,
          user: true,
        },
      });
    }

    if (!order && session?.metadata?.orderId) {
      order = await prismaAny.order.findFirst({
        where: { id: session.metadata.orderId as string },
        include: {
          items: { include: { product: true } },
          payments: true,
          user: true,
        },
      });
    }

    if (!order) {
      const paymentSucceeded = session.payment_status === "paid";
      console.warn(`Order not found for session ${sessionId} and user ${userId}`);

      if (paymentSucceeded) {
        return res.json({
          success: true,
          payment: {
            status: session.payment_status,
            amount: session.amount_total,
            currency: session.currency,
          },
          order: null,
          user: {
            id: userId,
            services: [],
            nfcActive: false,
            loyaltyActive: false,
            einviteActive: false,
          },
          verification: {
            paymentSucceeded: true,
            orderPaid: false,
            servicesActivated: false,
            orderFound: false,
          },
          message: "Payment is successful in Stripe. Order synchronization is still processing.",
        });
      }

      return res.status(404).json({ error: "Order not found" });
    }

    if (order.userId !== userId) {
      console.warn(
        `Order ownership mismatch for session ${sessionId}: order.userId=${order.userId}, requester.userId=${userId}`
      );
      return res.status(403).json({ error: "This order does not belong to the authenticated user" });
    }

    // Ensure future lookups by session id are consistent.
    if (!order.stripeSessionId || order.stripeSessionId !== (sessionId as string)) {
      await prismaAny.order.update({
        where: { id: order.id },
        data: { stripeSessionId: sessionId as string },
      });
    }

    // Determine if payment actually succeeded
    const paymentSucceeded = session.payment_status === "paid";
    const orderPaid = order.status === "paid";
    const userServices = order.user.services || [];

    console.log(`Payment verification - Session: ${sessionId}`);
    console.log(`  Payment Status from Stripe: ${session.payment_status}`);
    console.log(`  Order Status from DB: ${order.status}`);
    console.log(`  User Services: ${userServices}`);
    console.log(`  Services Activated: ${userServices.length > 0}`);

    res.json({
      success: true,
      payment: {
        status: session.payment_status,
        amount: session.amount_total,
        currency: session.currency,
      },
      order: {
        id: order.id,
        status: order.status,
        totalCents: order.totalCents,
        items: order.items.map((item: any) => ({
          productSlug: item.product.slug,
          productName: item.product.name,
          quantity: item.quantity,
        })),
      },
      user: {
        id: order.userId,
        services: userServices,
        nfcActive: userServices.includes("nfc"),
        loyaltyActive: userServices.includes("loyalty"),
        einviteActive: userServices.includes("einvite"),
      },
      verification: {
        paymentSucceeded,
        orderPaid,
        servicesActivated: userServices.length > 0,
        orderFound: true,
      },
    });
  } catch (error: any) {
    console.error("Error verifying payment:", error.message);
    console.error("Error stack:", error.stack);
    res.status(500).json({
      error: "Failed to verify payment",
      details: error.message,
    });
  }
};
