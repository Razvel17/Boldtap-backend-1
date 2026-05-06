import type { Request, Response } from "express";
import { addPointsToCard, buildVisitorCookie, createAppleWalletPass, createGoogleWalletSaveLink, ensureVisitorId, initLoyaltyCard, readVisitorIdFromCookie } from "../services/loyaltyServices";

function extractVisitorId(req: Request) {
  const bodyVisitorId =
    typeof req.body?.anonymousUserId === "string" ? req.body.anonymousUserId : undefined;
  const headerVisitorId = req.header("X-Loyalty-Visitor-Id");
  const queryVisitorId =
    typeof req.query.anonymousUserId === "string" ? req.query.anonymousUserId : undefined;
  const cookieVisitorId = readVisitorIdFromCookie(req.headers.cookie);

  return ensureVisitorId([
    bodyVisitorId,
    headerVisitorId,
    queryVisitorId,
    cookieVisitorId,
  ]);
}

function getAuthenticatedUserId(req: Request) {
  return (req as Request & { user: { id: string } }).user.id;
}

function getCardIdParam(req: Request) {
  return typeof req.params.cardId === "string" ? req.params.cardId : "";
}

export async function initializeLoyaltyCard(req: Request, res: Response) {
  const businessSlug = typeof req.body?.businessSlug === "string" ? req.body.businessSlug : "";
  const visitorId = extractVisitorId(req);
  const result = await initLoyaltyCard(businessSlug, visitorId);

  res.setHeader("Set-Cookie", buildVisitorCookie(visitorId));

  if (!result.success) {
    return res.status(result.status).json(result);
  }

  return res.status(200).json(result);
}

export async function addLoyaltyPoints(req: Request, res: Response) {
  const result = await addPointsToCard(getAuthenticatedUserId(req), req.body as Record<string, unknown>);

  if (!result.success) {
    return res.status(result.status).json(result);
  }

  return res.status(200).json(result);
}

export async function getGoogleWalletLink(req: Request, res: Response) {
  const visitorId = extractVisitorId(req);
  const result = await createGoogleWalletSaveLink(getCardIdParam(req), visitorId);

  res.setHeader("Set-Cookie", buildVisitorCookie(visitorId));

  if (!result.success) {
    return res.status(result.status).json(result);
  }

  return res.status(200).json(result);
}

export async function getAppleWalletPass(req: Request, res: Response) {
  const visitorId = extractVisitorId(req);
  const result = await createAppleWalletPass(getCardIdParam(req), visitorId);

  res.setHeader("Set-Cookie", buildVisitorCookie(visitorId));

  if (!result.success) {
    return res.status(result.status).json(result);
  }

  res.setHeader("Content-Type", result.data.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${result.data.filename}"`,
  );

  return res.status(200).send(result.data.buffer);
}
