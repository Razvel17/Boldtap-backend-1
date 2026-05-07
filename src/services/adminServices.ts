import { prisma } from "../config/db";
import { FRONTEND_URL } from "../config/env";
const prismaAny = prisma as any;

const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;
const ONE_WEEK_IN_MS = 7 * ONE_DAY_IN_MS;

type AdminQueryUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  services: string[];
  createdAt: Date;
  lastLogin: Date | null;
  nfcCards: Array<{
    id: number;
    publicSlug: string;
    fullName: string | null;
    company: string | null;
    updatedAt: Date;
  }>;
  loyaltyCards: Array<{
    id: number;
    businessName: string | null;
    updatedAt: Date;
  }>;
  eInvitations: Array<{
    id: number;
    eventName: string | null;
    updatedAt: Date;
  }>;
  _count: {
    nfcCards: number;
    loyaltyCards: number;
    eInvitations: number;
  };
};

type NormalizedAdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "admin" | "user";
  services: string[];
  createdAt: string;
  lastLogin: string | null;
  serviceDetails: {
    nfc: {
      count: number;
      label: string | null;
      updatedAt: string | null;
      publicSlug: string | null;
      publicUrl: string | null;
    };
    loyalty: {
      count: number;
      label: string | null;
      updatedAt: string | null;
    };
    einvite: {
      count: number;
      label: string | null;
      updatedAt: string | null;
    };
  };
};

function isWithinDays(date: Date | null, durationInMs: number) {
  if (!date) {
    return false;
  }

  return Date.now() - date.getTime() <= durationInMs;
}

function isToday(date: Date | null) {
  if (!date) {
    return false;
  }

  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function buildPublicNfcUrl(publicSlug: string) {
  return `${FRONTEND_URL.replace(/\/$/, "")}/p/${publicSlug}`;
}

export async function getAdminDashboardData() {
  const users = (await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      nfcCards: {
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          publicSlug: true,
          fullName: true,
          company: true,
          updatedAt: true,
        },
      },
      loyaltyCards: {
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          businessName: true,
          updatedAt: true,
        },
      },
      eInvitations: {
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          eventName: true,
          updatedAt: true,
        },
      },
      _count: {
        select: {
          nfcCards: true,
          loyaltyCards: true,
          eInvitations: true,
        },
      },
    },
  })) as AdminQueryUser[];

  const normalizedUsers: NormalizedAdminUser[] = users.map((user: AdminQueryUser) => {
    const nfcRecord = user.nfcCards[0] ?? null;
    const loyaltyRecord = user.loyaltyCards[0] ?? null;
    const einviteRecord = user.eInvitations[0] ?? null;

    return {
      id: user.id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role === "admin" ? "admin" : "user",
      services: user.services,
      createdAt: user.createdAt.toISOString(),
      lastLogin: user.lastLogin?.toISOString() ?? null,
      serviceDetails: {
        nfc: {
          count: user._count.nfcCards,
          label: nfcRecord?.fullName ?? nfcRecord?.company ?? null,
          updatedAt: nfcRecord?.updatedAt.toISOString() ?? null,
          publicSlug: nfcRecord?.publicSlug ?? null,
          publicUrl: nfcRecord?.publicSlug ? buildPublicNfcUrl(nfcRecord.publicSlug) : null,
        },
        loyalty: {
          count: user._count.loyaltyCards,
          label: loyaltyRecord?.businessName ?? null,
          updatedAt: loyaltyRecord?.updatedAt.toISOString() ?? null,
        },
        einvite: {
          count: user._count.eInvitations,
          label: einviteRecord?.eventName ?? null,
          updatedAt: einviteRecord?.updatedAt.toISOString() ?? null,
        },
      },
    };
  });

  const stats = {
    totalUsers: normalizedUsers.length,
    nfcUsers: normalizedUsers.filter(
      (user: NormalizedAdminUser) =>
        user.services.includes("nfc") || user.serviceDetails.nfc.count > 0,
    ).length,
    loyaltyUsers: normalizedUsers.filter(
      (user: NormalizedAdminUser) =>
        user.services.includes("loyalty") || user.serviceDetails.loyalty.count > 0,
    ).length,
    einviteUsers: normalizedUsers.filter(
      (user: NormalizedAdminUser) =>
        user.services.includes("einvite") || user.serviceDetails.einvite.count > 0,
    ).length,
    todayLogins: normalizedUsers.filter((user: NormalizedAdminUser) =>
      isToday(user.lastLogin ? new Date(user.lastLogin) : null),
    ).length,
    weekLogins: normalizedUsers.filter((user: NormalizedAdminUser) =>
      isWithinDays(user.lastLogin ? new Date(user.lastLogin) : null, ONE_WEEK_IN_MS),
    ).length,
    activeUsers: normalizedUsers.filter((user: NormalizedAdminUser) =>
      isWithinDays(user.lastLogin ? new Date(user.lastLogin) : null, ONE_DAY_IN_MS),
    ).length,
  };

  return { success: true, stats, users: normalizedUsers };
}

export async function getCommerceOperationsData() {
  const [products, orders, payments, refunds] = await Promise.all([
    prismaAny.product.count(),
    prismaAny.order.count(),
    prismaAny.payment.count({ where: { status: "succeeded" } }),
    prismaAny.refund.count(),
  ]);

  const recentOrders = await prismaAny.order.findMany({
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { user: { select: { name: true, email: true } } },
  });

  const revenue = await prismaAny.payment.aggregate({
    _sum: { amountCents: true },
    where: { status: "succeeded" },
  });

  return {
    success: true,
    metrics: {
      products,
      orders,
      successfulPayments: payments,
      refunds,
      revenueCents: revenue._sum.amountCents || 0,
    },
    recentOrders: recentOrders.map((order: any) => ({
      id: order.id,
      status: order.status,
      totalCents: order.totalCents,
      createdAt: order.createdAt.toISOString(),
      customer: order.user.name || order.user.email,
    })),
  };
}

export async function getPendingServiceRequests() {
  const requests = await prismaAny.serviceRequest.findMany({
    where: { status: "pending" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    success: true,
    data: requests.map((req: any) => ({
      id: req.id,
      userId: req.userId,
      name: req.user.name,
      email: req.user.email,
      phone: req.user.phone,
      serviceId: req.serviceId,
      status: req.status,
      createdAt: req.createdAt.toISOString(),
      requestedAt: req.createdAt.toISOString(),
    })),
  };
}

export async function activateServiceRequest(requestId: string, adminId: number) {
  try {
    const request = await prismaAny.serviceRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      return { success: false, error: "Request not found" };
    }

    if (request.status !== "pending") {
      return { success: false, error: "Request is not pending" };
    }

    const user = await prisma.user.findUnique({
      where: { id: request.userId },
      select: { services: true },
    });

    if (!user) {
      return { success: false, error: "User not found" };
    }

    const currentServices = user.services || [];
    const newService = request.serviceId;

    if (!currentServices.includes(newService)) {
      await prisma.user.update({
        where: { id: request.userId },
        data: { services: [...currentServices, newService] },
      });
    }

    await prismaAny.serviceRequest.update({
      where: { id: requestId },
      data: {
        status: "approved",
        activatedBy: adminId,
        activatedAt: new Date(),
      },
    });

    return { success: true };
  } catch (error) {
    console.error("Activate service request error:", error);
    return { success: false, error: "Failed to activate service" };
  }
}
