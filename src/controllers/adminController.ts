import type { Request, Response } from "express";
import { prisma } from "../config/db";
import { getPendingServiceRequests, activateServiceRequest } from "../services/adminServices";

const prismaAny = prisma as any;

export async function getAllUsers(req: Request, res: Response) {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        services: true,
        pendingServices: true,
        createdAt: true,
        role: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      success: true,
      data: users,
      total: users.length,
    });
  } catch (error: any) {
    console.error("Error fetching users:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch users",
    });
  }
}

export async function getPendingServices(req: Request, res: Response) {
  try {
    const result = await getPendingServiceRequests();
    res.json({
      success: result.success,
      data: result.data,
      total: result.data?.length || 0,
    });
  } catch (error: any) {
    console.error("Error fetching pending services:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch pending services",
    });
  }
}

export async function activateService(req: Request, res: Response) {
  try {
    const { requestId } = req.body;

    if (!requestId) {
      return res.status(400).json({
        success: false,
        error: "requestId is required",
      });
    }

    const adminId = (req as any).user?.id || 1;
    const result = await activateServiceRequest(requestId, adminId);

    if (!result.success) {
      return res.status(400).json(result);
    }

    res.json({
      success: true,
      message: "Service activated successfully",
    });
  } catch (error: any) {
    console.error("Error activating service:", error);
    res.status(500).json({
      success: false,
      error: "Failed to activate service",
    });
  }
}

export async function deactivateService(req: Request, res: Response) {
  try {
    const { userId, serviceId } = req.body;

    if (!userId || !serviceId) {
      return res.status(400).json({
        success: false,
        error: "userId and serviceId are required",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: Number(userId) },
      select: {
        id: true,
        services: true,
        email: true,
        name: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: "User not found",
      });
    }

    const currentServices = user.services || [];

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        services: currentServices.filter((s: string) => s !== serviceId),
      },
      select: {
        id: true,
        name: true,
        email: true,
        services: true,
      },
    });

    res.json({
      success: true,
      message: `Service ${serviceId} deactivated for user ${user.email}`,
      user: updatedUser,
    });
  } catch (error: any) {
    console.error("Error deactivating service:", error);
    res.status(500).json({
      success: false,
      error: "Failed to deactivate service",
    });
  }
}

export async function getDashboard(req: Request, res: Response) {
  try {
    const [totalUsers, usersWithPendingServices, totalActiveServices] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({
        where: {
          OR: [
            { pendingServices: { hasSome: ["nfc", "loyalty", "einvite"] } },
            { services: { isEmpty: true } },
          ],
        },
      }),
      prismaAny.$queryRaw`
        SELECT COUNT(*) as count FROM (
          SELECT id FROM "users" WHERE array_length(services, 1) > 0
        ) t
      `,
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        usersWithPendingServices,
        usersWithActiveServices: (totalActiveServices as any[])[0]?.count || 0,
      },
    });
  } catch (error: any) {
    console.error("Error getting admin dashboard:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch admin dashboard data",
    });
  }
}

export async function getCommerceOverview(req: Request, res: Response) {
  try {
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

    res.json({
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
        createdAt: order.createdAt,
        customer: order.user?.name || order.user?.email || "Unknown",
      })),
    });
  } catch (error: any) {
    console.error("Error getting commerce overview:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch commerce overview",
    });
  }
}
