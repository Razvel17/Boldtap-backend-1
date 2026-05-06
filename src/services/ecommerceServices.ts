import { prisma } from "../config/db";
const prismaAny = prisma as any;

const DEFAULT_CURRENCY = "usd";
let productCache: { value: any[]; expiresAt: number } | null = null;

const NFC_PRODUCT_METADATA: Record<
  string,
  {
    name: string;
    description: string;
    oldPriceCents: number | null;
    priceCents: number;
    currency: string;
    features: string[];
  }
> = {
  standard: {
    name: "Bold Standard",
    description: "Essential digital business card with NFC and QR code technology.",
    oldPriceCents: 8500,
    priceCents: 7500,
    currency: "usd",
    features: ["NFC Enabled", "QR Code", "Digital Profile", "Basic Analytics"],
  },
  premium: {
    name: "Bold Premium",
    description: "Advanced features with premium design and enhanced analytics.",
    oldPriceCents: 19000,
    priceCents: 17000,
    currency: "usd",
    features: ["Everything in Standard", "Premium Materials", "Advanced Analytics", "Priority Support"],
  },
  custom: {
    name: "Bold Custom",
    description: "Customized design to match your brand identity perfectly.",
    oldPriceCents: 10000,
    priceCents: 9000,
    currency: "usd",
    features: ["Custom Design", "Brand Colors", "Logo Printing", "Bulk Discounts"],
  },
  button: {
    name: "Bold Button",
    description: "Compact button-style card for easy carrying and sharing.",
    oldPriceCents: 4000,
    priceCents: 3500,
    currency: "usd",
    features: ["Ultra Compact", "Keychain Friendly", "NFC & QR", "Durable Design"],
  },
  band: {
    name: "Bold Band",
    description: "Wearable band design for hands-free networking.",
    oldPriceCents: 5000,
    priceCents: 4800,
    currency: "usd",
    features: ["Wearable Design", "Silicone Band", "Water Resistant", "Multiple Colors"],
  },
  ring: {
    name: "Bold Ring",
    description: "Premium ring design with elegant NFC technology integration.",
    oldPriceCents: 22000,
    priceCents: 20000,
    currency: "usd",
    features: ["Premium Metal", "Elegant Design", "Gift Box Included", "Lifetime Warranty"],
  },
};

type AuthUser = {
  id: string;
};

export async function ensureSeedProducts() {
  const upserts = Object.entries(NFC_PRODUCT_METADATA).map(([slug, product]) =>
    prismaAny.product.upsert({
      where: { slug },
      update: {
        name: product.name,
        description: product.description,
        oldPriceCents: product.oldPriceCents,
        priceCents: product.priceCents,
        currency: product.currency,
        features: product.features,
      },
      create: {
        slug,
        name: product.name,
        description: product.description,
        oldPriceCents: product.oldPriceCents,
        priceCents: product.priceCents,
        currency: product.currency,
        features: product.features,
      },
    })
  );
  await Promise.all(upserts);
}

function toUserId(user: AuthUser): number {
  return Number(user.id);
}

export async function listProducts(search?: string, sort?: string) {
  const cacheKeyEligible = !search && (!sort || sort === "newest");
  if (cacheKeyEligible && productCache && productCache.expiresAt > Date.now()) {
    return productCache.value;
  }

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { description: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const orderBy =
    sort === "price_desc"
      ? { priceCents: "desc" as const }
      : sort === "price_asc"
        ? { priceCents: "asc" as const }
        : { createdAt: "desc" as const };

  const result = await prismaAny.product.findMany({ where, orderBy, include: { inventory: true } });
  if (cacheKeyEligible) {
    productCache = {
      value: result,
      expiresAt: Date.now() + 60 * 1000,
    };
  }
  return result;
}

export async function getOrCreateCart(user: AuthUser) {
  const userId = toUserId(user);
  const cart = await prismaAny.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    include: { items: { include: { product: true } } },
  });

  const subtotal = cart.items.reduce((sum: number, item: any) => sum + item.unitPrice * item.quantity, 0);
  return { ...cart, subtotalCents: subtotal, currency: DEFAULT_CURRENCY };
}

export async function addToCart(user: AuthUser, productId: string, quantity: number) {
  const userId = toUserId(user);
  const product = await prismaAny.product.findUnique({ where: { id: productId } });
  if (!product) {
    throw new Error("Product not found");
  }

  const cart = await prismaAny.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });

  await prismaAny.cartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId } },
    create: {
      cartId: cart.id,
      productId,
      quantity,
      unitPrice: product.priceCents,
      currency: product.currency || DEFAULT_CURRENCY,
    },
    update: {
      quantity: { increment: quantity },
      unitPrice: product.priceCents,
      currency: product.currency || DEFAULT_CURRENCY,
    },
  });

  return getOrCreateCart(user);
}

export async function updateCartItem(user: AuthUser, productId: string, quantity: number) {
  const cart = await getOrCreateCart(user);
  const item = cart.items.find((entry: any) => entry.productId === productId);
  if (!item) {
    throw new Error("Cart item not found");
  }

  if (quantity <= 0) {
    await prismaAny.cartItem.delete({ where: { id: item.id } });
  } else {
    await prismaAny.cartItem.update({ where: { id: item.id }, data: { quantity } });
  }

  return getOrCreateCart(user);
}

export async function createOrderFromCart(user: AuthUser) {
  const cart = await getOrCreateCart(user);
  if (!cart.items.length) {
    throw new Error("Your cart is empty");
  }

  const subtotal = cart.items.reduce((sum: number, item: any) => sum + item.unitPrice * item.quantity, 0);
  const shipping = 0;
  const tax = Math.round(subtotal * 0.08);
  const total = subtotal + shipping + tax;

  const order = await prismaAny.order.create({
    data: {
      userId: toUserId(user),
      status: "pending",
      subtotalCents: subtotal,
      shippingCents: shipping,
      taxCents: tax,
      totalCents: total,
      currency: DEFAULT_CURRENCY,
      items: {
        create: cart.items.map((item: any) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.unitPrice * item.quantity,
        })),
      },
    },
    include: { items: { include: { product: true } } },
  });

  return order;
}

export async function listOrders(user: AuthUser) {
  return prismaAny.order.findMany({
    where: { userId: toUserId(user) },
    orderBy: { createdAt: "desc" },
    include: { items: { include: { product: true } }, payments: true, shipments: true },
  });
}

export async function getOrderById(user: AuthUser, orderId: string) {
  return prismaAny.order.findFirst({
    where: { id: orderId, userId: toUserId(user) },
    include: { items: { include: { product: true } }, payments: true, shipments: true },
  });
}

export async function listWishlist(user: AuthUser) {
  return prismaAny.wishlistItem.findMany({
    where: { userId: toUserId(user) },
    orderBy: { createdAt: "desc" },
    include: { product: true },
  });
}

export async function toggleWishlist(user: AuthUser, productId: string) {
  const userId = toUserId(user);
  const existing = await prismaAny.wishlistItem.findUnique({
    where: { userId_productId: { userId, productId } },
  });

  if (existing) {
    await prismaAny.wishlistItem.delete({ where: { id: existing.id } });
    return { saved: false };
  }

  await prismaAny.wishlistItem.create({ data: { userId, productId } });
  return { saved: true };
}

export async function activateServiceForUser(userId: number, productSlugs: string[]) {
  const serviceMap: { [key: string]: string } = {
    standard: "nfc",
    premium: "nfc",
    custom: "nfc",
    button: "nfc",
    band: "nfc",
    ring: "nfc",
  };

  const servicesToAdd = new Set<string>();
  productSlugs.forEach((slug) => {
    if (serviceMap[slug]) {
      servicesToAdd.add(serviceMap[slug]);
    }
  });

  if (servicesToAdd.size === 0) {
    return null;
  }

  const user = await prismaAny.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    return null;
  }

  const currentServices = new Set(user.services || []);
  servicesToAdd.forEach((service) => currentServices.add(service));

  const updatedUser = await prismaAny.user.update({
    where: { id: userId },
    data: {
      services: Array.from(currentServices),
    },
  });

  return updatedUser;
}

export async function fulfillOrderFromStripeSession(stripeSessionId: string, amountTotal?: number) {
  try {
    console.log(`\n📦 [FULFILLMENT] Processing session: ${stripeSessionId}`);

    const order = await prismaAny.order.findFirst({
      where: { stripeSessionId },
      include: { payments: true, items: { include: { product: true } }, user: true },
    });

    if (!order) {
      console.error(`❌ [FULFILLMENT] Order not found for session: ${stripeSessionId}`);
      return null;
    }

    console.log(`📋 [FULFILLMENT] Found order: ${order.id} (Status: ${order.status})`);

    // Update order status to paid
    let updatedOrder = order;
    if (order.status !== "paid") {
      console.log(`🔄 [FULFILLMENT] Updating order status: ${order.status} → paid`);
      updatedOrder = await prismaAny.order.update({
        where: { id: order.id },
        data: { status: "paid" },
        include: { payments: true, items: { include: { product: true } }, user: true },
      });
      console.log(`✅ [FULFILLMENT] Order status updated to: ${updatedOrder.status}`);
    }

    // Create payment record if doesn't exist
    if (!order.payments.find((payment: any) => payment.providerRef === stripeSessionId)) {
      console.log(`💳 [FULFILLMENT] Creating payment record for session`);
      await prismaAny.payment.create({
        data: {
          orderId: order.id,
          provider: "stripe",
          providerRef: stripeSessionId,
          status: "succeeded",
          amountCents: amountTotal ?? order.totalCents,
          currency: order.currency,
        },
      });
      console.log(`✅ [FULFILLMENT] Payment record created`);
    } else {
      console.log(`ℹ️ [FULFILLMENT] Payment record already exists`);
    }

    // Activate services based on ordered products
    const productSlugs = updatedOrder.items.map((item: any) => item.product.slug);
    console.log(`🎁 [FULFILLMENT] Activating services for user ${order.userId}: ${productSlugs.join(", ")}`);
    const updatedUser = await activateServiceForUser(order.userId, productSlugs);

    if (updatedUser) {
      console.log(`✅ [FULFILLMENT] User services activated: ${updatedUser.services?.join(", ") || "none"}`);
    } else {
      console.warn(`⚠️ [FULFILLMENT] Could not activate services for user ${order.userId}`);
    }

    console.log(`✅ [FULFILLMENT] Order fulfilled successfully\n`);
    return updatedOrder;
  } catch (error: any) {
    console.error(`❌ [FULFILLMENT] Error: ${error.message}`);
    console.error(error.stack);
    return null;
  }
}

export async function getKpiSummary() {
  const [orderCount, paidCount, refundCount, revenue, averageOrder] = await Promise.all([
    prismaAny.order.count(),
    prismaAny.order.count({ where: { status: "paid" } }),
    prismaAny.refund.count(),
    prismaAny.payment.aggregate({
      where: { status: "succeeded" },
      _sum: { amountCents: true },
    }),
    prismaAny.order.aggregate({
      where: { status: { in: ["paid", "fulfilled", "shipped", "delivered"] } },
      _avg: { totalCents: true },
    }),
  ]);

  const conversionRate = orderCount > 0 ? Number(((paidCount / orderCount) * 100).toFixed(2)) : 0;
  return {
    orderCount,
    paidCount,
    refundCount,
    conversionRate,
    revenueCents: revenue._sum.amountCents || 0,
    averageOrderValueCents: Math.round(averageOrder._avg.totalCents || 0),
  };
}
