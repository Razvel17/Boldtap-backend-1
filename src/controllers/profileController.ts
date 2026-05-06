import type { Request, Response } from "express";
import * as profileService from "../services/profileServices";

function getRequestUserId(req: Request) {
  return (req as unknown as { user: { id: string } }).user.id;
}

export async function getNfcProfile(req: Request, res: Response) {
  const result = await profileService.getNfcProfile(getRequestUserId(req));
  res.json(result);
}

export async function saveNfcProfile(req: Request, res: Response) {
  const result = await profileService.saveNfcProfile(
    getRequestUserId(req),
    req.body as Record<string, unknown>,
  );
  res.status(result.success ? 200 : 400).json(result);
}

export async function getLoyaltyProfile(req: Request, res: Response) {
  const result = await profileService.getLoyaltyProfile(getRequestUserId(req));
  res.json(result);
}

export async function getLoyaltyInsights(req: Request, res: Response) {
  const result = await profileService.getLoyaltyInsights(getRequestUserId(req));
  res.json(result);
}

export async function saveLoyaltyProfile(req: Request, res: Response) {
  const result = await profileService.saveLoyaltyProfile(
    getRequestUserId(req),
    req.body as Record<string, unknown>,
  );
  res.status(result.success ? 200 : 400).json(result);
}

export async function getEinviteProfile(req: Request, res: Response) {
  const result = await profileService.getEinviteProfile(getRequestUserId(req));
  res.json(result);
}

export async function saveEinviteProfile(req: Request, res: Response) {
  const result = await profileService.saveEinviteProfile(
    getRequestUserId(req),
    req.body as Record<string, unknown>,
  );
  res.status(result.success ? 200 : 400).json(result);
}

export async function getPublicNfcProfile(req: Request, res: Response) {
  const slug = typeof req.params.slug === "string" ? req.params.slug : "";
  const result = await profileService.getPublicNfcProfileBySlug(slug);

  if (!result.success) {
    return res.status(("status" in result ? result.status : 400) || 400).json(result);
  }

  return res.status(200).json(result);
}

export async function createAppleWalletBySlug(req: Request, res: Response) {
  const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
  const result = await profileService.requestNfcWalletLink(slug, "apple");

  if (!result.success) {
    return res.status(("status" in result ? result.status : 400) || 400).json(result);
  }

  return res.status(200).json(result);
}

export async function createGoogleWalletBySlug(req: Request, res: Response) {
  const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
  const result = await profileService.requestNfcWalletLink(slug, "google");

  if (!result.success) {
    return res.status(("status" in result ? result.status : 400) || 400).json(result);
  }

  return res.status(200).json(result);
}
