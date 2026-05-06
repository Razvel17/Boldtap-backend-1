import { Request, Response } from "express";
import Stripe from "stripe";
import { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } from "../config/env";
import { prisma } from "../config/db";
import { fulfillOrderFromStripeSession } from "../services/ecommerceServices";
const prismaAny = prisma as any;

const stripe = new Stripe(STRIPE_SECRET_KEY);

export const createCheckoutSession = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.body;
    const userId = Number((req as any).user.id);
    const order = await prismaAny.order.findFirst({
      where: { id: String(orderId), userId },
      include: { items: { include: { product: true } } },
    });

    if (!order || !order.items.length) {
      return res.status(400).json({ error: "Order not found or has no items" });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: order.items.map((item: any) => ({
          price_data: {
            currency: (item.product.currency || order.currency || "usd").toLowerCase(),
            product_data: {
              name: item.product.name,
            },
            unit_amount: item.unitPrice,
          },
          quantity: item.quantity,
        })),
      mode: "payment",
      success_url: `${process.env.FRONTEND_URL}/services/nfc/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.FRONTEND_URL}/checkout`,
      metadata: {
        orderId: order.id,
        userId: String(userId),
      },
    });

    await prismaAny.order.update({
      where: { id: order.id },
      data: { stripeSessionId: session.id },
    });

    res.json({ url: session.url });
  } catch (error: any) {
    console.error("Stripe error:", error.message);
    res
      .status(500)
      .json({
        error: "Failed to create checkout session",
        details: error.message,
      });
  }
};

export const handleWebhook = async (req: Request, res: Response) => {
  const sig = req.headers["stripe-signature"] as string;
  const endpointSecret = STRIPE_WEBHOOK_SECRET;

  let event: any;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
  } catch (err: any) {
    console.log(`❌ Webhook signature verification failed.`, err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case "checkout.session.completed":
      const session = event.data.object;
      try {
        const result = await fulfillOrderFromStripeSession(session.id, session.amount_total ?? undefined);
        if (result) {
          console.log("✅ Payment fulfilled successfully for session:", session.id);
          console.log(`✅ Services activated for user ID: ${result.userId}`);
          console.log(`✅ User now has services:`, result.services);
        } else {
          console.warn("⚠️ Order not found for session:", session.id);
        }
      } catch (error: any) {
        console.error("❌ Error fulfilling order from Stripe session:", error.message);
      }
      break;
    default:
      console.log(`ℹ️ Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
};
