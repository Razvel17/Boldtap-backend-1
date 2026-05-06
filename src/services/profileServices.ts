import { randomUUID } from "crypto";
import { nanoid } from "nanoid";
import { prisma } from "../config/db";
import { FRONTEND_URL } from "../config/env";

function normalizeUserId(userId: number | string) {
  return Number(userId);
}

function normalizeString(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizeColor(value: string | null | undefined, fallback: string) {
  const trimmed = value?.trim();
  return trimmed || fallback;
}

function normalizeInteger(value: number | string | null | undefined, fallback: number) {
  const normalizedValue = Number(value);
  return Number.isFinite(normalizedValue) ? normalizedValue : fallback;
}

function slugify(value: string | null | undefined) {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || null;
}

function getPublicProfileUrl(publicSlug: string) {
  return `${FRONTEND_URL.replace(/\/$/, "")}/p/${publicSlug}`;
}

function buildNfcSlugBase(value: string | null | undefined) {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "profile";
}

function buildNfcPublicSlug(value: string | null | undefined) {
  const baseSlug = buildNfcSlugBase(value);
  const suffix = nanoid(6).toLowerCase().replace(/[^a-z0-9]/g, "a");
  return `${baseSlug}-${suffix}`;
}

async function buildUniqueNfcPublicSlug(
  displayName: string | null | undefined,
  currentCardId?: number,
) {
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    const candidateSlug = buildNfcPublicSlug(displayName);
    const existing = await prisma.nfcCard.findUnique({
      where: { publicSlug: candidateSlug },
      select: { id: true },
    });

    if (!existing || existing.id === currentCardId) {
      return candidateSlug;
    }
  }

  const fallbackSlug = `${buildNfcSlugBase(displayName)}-${Date.now().toString(36).slice(-6)}`;
  const fallbackExisting = await prisma.nfcCard.findUnique({
    where: { publicSlug: fallbackSlug },
    select: { id: true },
  });

  if (!fallbackExisting || fallbackExisting.id === currentCardId) {
    return fallbackSlug;
  }

  return `${fallbackSlug}-${nanoid(4).toLowerCase().replace(/[^a-z0-9]/g, "b")}`;
}

function serializeNfcProfile(profile: {
  id: number;
  publicSlug: string;
  fullName: string | null;
  title: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  linkedin: string | null;
  twitter: string | null;
  facebook: string | null;
  instagram: string | null;
  address: string | null;
  logoUrl: string | null;
  profileImage: string | null;
  coverImage: string | null;
  themeColor: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: profile.id.toString(),
    publicSlug: profile.publicSlug,
    publicUrl: getPublicProfileUrl(profile.publicSlug),
    fullName: profile.fullName ?? "",
    title: profile.title ?? "",
    company: profile.company ?? "",
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    website: profile.website ?? "",
    linkedin: profile.linkedin ?? "",
    twitter: profile.twitter ?? "",
    facebook: profile.facebook ?? "",
    instagram: profile.instagram ?? "",
    address: profile.address ?? "",
    logoUrl: profile.logoUrl ?? "",
    profileImage: profile.profileImage ?? "",
    coverImage: profile.coverImage ?? "",
    themeColor: profile.themeColor,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

async function buildUniqueBusinessSlug(baseSlug: string, currentBusinessId?: string) {
  let nextSlug = baseSlug;
  let suffix = 2;

  while (true) {
    const existing = await prisma.loyaltyBusiness.findUnique({
      where: { slug: nextSlug },
      select: { id: true },
    });

    if (!existing || existing.id === currentBusinessId) {
      return nextSlug;
    }

    nextSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
}

function serializeLoyaltyProfile(
  profile: {
    id: number;
    businessName: string | null;
    businessType: string | null;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    pointsName: string;
    rewardTitle: string | null;
    rewardDescription: string | null;
    rewardPoints: number;
    terms: string | null;
    website: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    stampCount: number;
    stampShape: string;
    createdAt: Date;
    updatedAt: Date;
  },
  businessSlug: string | null,
) {
  return {
    id: profile.id.toString(),
    businessName: profile.businessName ?? "",
    businessType: profile.businessType ?? "",
    logoUrl: profile.logoUrl ?? "",
    primaryColor: profile.primaryColor,
    secondaryColor: profile.secondaryColor,
    pointsName: profile.pointsName,
    rewardTitle: profile.rewardTitle ?? "",
    rewardDescription: profile.rewardDescription ?? "",
    rewardPoints: profile.rewardPoints,
    terms: profile.terms ?? "",
    website: profile.website ?? "",
    contactEmail: profile.contactEmail ?? "",
    contactPhone: profile.contactPhone ?? "",
    stampCount: profile.stampCount,
    stampShape: profile.stampShape,
    publicSlug: businessSlug ?? "",
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

function startOfCurrentMonth() {
  const currentDate = new Date();
  return new Date(Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth(), 1));
}

function createRecentMonthBuckets(monthCount: number) {
  const currentDate = new Date();
  return Array.from({ length: monthCount }, (_, index) => {
    const monthDate = new Date(
      Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth() - (monthCount - 1 - index), 1),
    );

    return {
      key: `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, "0")}`,
      label: monthDate.toLocaleString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      joinedCustomers: 0,
      activeCustomers: 0,
    };
  });
}

function truncateIdentifier(value: string, startLength = 8, endLength = 4) {
  if (value.length <= startLength + endLength + 1) {
    return value;
  }

  return `${value.slice(0, startLength)}...${value.slice(-endLength)}`;
}

async function syncLoyaltyBusinessProfile(
  userId: number,
  profileData: {
    businessName: string | null;
    logoUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    pointsName: string;
    rewardTitle: string | null;
    rewardDescription: string | null;
    rewardPoints: number;
    terms: string | null;
    website: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    stampCount: number;
    stampShape: string;
  },
  payload: Record<string, unknown>,
) {
  const existingBusiness = await prisma.loyaltyBusiness.findUnique({
    where: { ownerId: userId },
    select: { id: true, slug: true },
  });

  const requestedSlug = slugify(payload.publicSlug as string | undefined);
  const baseSlug =
    requestedSlug ??
    existingBusiness?.slug ??
    slugify(profileData.businessName) ??
    `business-${userId}`;

  const nextSlug = requestedSlug
    ? await buildUniqueBusinessSlug(baseSlug, existingBusiness?.id)
    : existingBusiness?.slug ?? (await buildUniqueBusinessSlug(baseSlug, existingBusiness?.id));

  const businessData = {
    name: profileData.businessName ?? `Business ${userId}`,
    slug: nextSlug,
    logoUrl: profileData.logoUrl,
    primaryColor: profileData.primaryColor,
    secondaryColor: profileData.secondaryColor,
    pointsName: profileData.pointsName,
    rewardTitle: profileData.rewardTitle,
    rewardDescription: profileData.rewardDescription,
    rewardPoints: profileData.rewardPoints,
    terms: profileData.terms,
    website: profileData.website,
    contactEmail: profileData.contactEmail,
    contactPhone: profileData.contactPhone,
    stampCount: profileData.stampCount,
    stampShape: profileData.stampShape,
  };

  return existingBusiness
    ? prisma.loyaltyBusiness.update({
        where: { id: existingBusiness.id },
        data: businessData,
      })
    : prisma.loyaltyBusiness.create({
        data: {
          id: randomUUID(),
          ownerId: userId,
          ...businessData,
        },
      });
}

function serializeDateOnly(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

function serializeTimeOnly(date: Date | null) {
  return date ? date.toISOString().slice(11, 16) : "";
}

function parseDateOnly(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

function parseTimeOnly(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return new Date(`1970-01-01T${value}:00.000Z`);
}

export async function getNfcProfile(userId: number | string) {
  const profile = await prisma.nfcCard.findFirst({
    where: { userId: normalizeUserId(userId) },
    orderBy: { updatedAt: "desc" },
  });

  if (!profile) {
    return { success: true, data: null };
  }

  return { success: true, data: serializeNfcProfile(profile as any) };
}

export async function saveNfcProfile(
  userId: number | string,
  payload: Record<string, unknown>,
) {
  const normalizedId = normalizeUserId(userId);
  const data = {
    fullName: normalizeString(payload.fullName as string | undefined),
    title: normalizeString(payload.title as string | undefined),
    company: normalizeString(payload.company as string | undefined),
    email: normalizeString(payload.email as string | undefined),
    phone: normalizeString(payload.phone as string | undefined),
    website: normalizeString(payload.website as string | undefined),
    linkedin: normalizeString(payload.linkedin as string | undefined),
    twitter: normalizeString(payload.twitter as string | undefined),
    facebook: normalizeString(payload.facebook as string | undefined),
    instagram: normalizeString(payload.instagram as string | undefined),
    address: normalizeString(payload.address as string | undefined),
    logoUrl: normalizeString(payload.logoUrl as string | undefined),
    profileImage: normalizeString(payload.profileImage as string | undefined),
    coverImage: normalizeString(payload.coverImage as string | undefined),
    themeColor: normalizeColor(payload.themeColor as string | undefined, "#000000"),
    updatedAt: new Date(),
  };

  const existing = await prisma.nfcCard.findFirst({
    where: { userId: normalizedId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, publicSlug: true },
  });

  const displayNameForSlug = data.fullName ?? data.company ?? `user-${normalizedId}`;

  const savedProfile = existing
    ? await prisma.nfcCard.update({
        where: { id: existing.id },
        data: existing.publicSlug
          ? data
          : {
              ...data,
              publicSlug: await buildUniqueNfcPublicSlug(displayNameForSlug, existing.id),
            },
      })
    : await prisma.nfcCard.create({
        data: {
          userId: normalizedId,
          publicSlug: await buildUniqueNfcPublicSlug(displayNameForSlug),
          ...data,
        },
      });

  return {
    success: true,
    data: serializeNfcProfile(savedProfile as any),
  };
}

function normalizePublicSlugInput(value: string) {
  return value.trim().toLowerCase();
}

export async function getPublicNfcProfileBySlug(slug: string) {
  const normalizedSlug = normalizePublicSlugInput(slug);
  if (!normalizedSlug) {
    return { success: false, status: 400, error: "slug is required" };
  }

  const profile = await prisma.nfcCard.findUnique({
    where: { publicSlug: normalizedSlug },
    include: {
      user: {
        select: {
          name: true,
        },
      },
    },
  });

  if (!profile) {
    return { success: false, status: 404, error: "Public profile not found" };
  }

  const displayName = profile.fullName || profile.user.name || "Profile";

  return {
    success: true,
    data: {
      publicSlug: profile.publicSlug,
      publicUrl: getPublicProfileUrl(profile.publicSlug),
      fullName: displayName,
      title: profile.title ?? "",
      company: profile.company ?? "",
      about: profile.address ?? profile.title ?? "",
      phone: profile.phone ?? "",
      whatsapp: profile.phone ?? "",
      email: profile.email ?? "",
      website: profile.website ?? "",
      linkedin: profile.linkedin ?? "",
      twitter: profile.twitter ?? "",
      facebook: profile.facebook ?? "",
      instagram: profile.instagram ?? "",
      logoUrl: profile.logoUrl ?? "",
      profileImage: (profile as any).profileImage ?? "",
      coverImage: (profile as any).coverImage ?? "",
      themeColor: profile.themeColor,
      updatedAt: profile.updatedAt.toISOString(),
    },
  };
}

export async function requestNfcWalletLink(
  slug: string,
  walletType: "apple" | "google",
) {
  const normalizedSlug = normalizePublicSlugInput(slug);
  if (!normalizedSlug) {
    return { success: false, status: 400, error: "slug is required" };
  }

  const profile = await prisma.nfcCard.findUnique({
    where: { publicSlug: normalizedSlug },
    select: { publicSlug: true },
  });

  if (!profile) {
    return { success: false, status: 404, error: "Public profile not found" };
  }

  return {
    success: true,
    data: {
      walletType,
      slug: profile.publicSlug,
      profileUrl: getPublicProfileUrl(profile.publicSlug),
      message:
        walletType === "apple"
          ? "Apple Wallet handoff accepted. Use this profile link in your pass workflow."
          : "Google Wallet handoff accepted. Use this profile link in your pass workflow.",
    },
  };
}

export async function getLoyaltyProfile(userId: number | string) {
  const normalizedId = normalizeUserId(userId);
  const [profile, business] = await Promise.all([
    prisma.loyaltyCard.findFirst({
      where: { userId: normalizedId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.loyaltyBusiness.findUnique({
      where: { ownerId: normalizedId },
      select: { slug: true },
    }),
  ]);

  if (!profile) {
    return { success: true, data: null };
  }

  return {
    success: true,
    data: serializeLoyaltyProfile(profile, business?.slug ?? null),
  };
}

export async function getLoyaltyInsights(userId: number | string) {
  const normalizedId = normalizeUserId(userId);
  const business = await prisma.loyaltyBusiness.findUnique({
    where: { ownerId: normalizedId },
    select: {
      id: true,
      rewardPoints: true,
      pointsName: true,
      cards: {
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          userId: true,
          points: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!business) {
    return {
      success: true,
      data: {
        customers: [],
        analytics: {
          totalCustomers: 0,
          activeThisMonth: 0,
          newThisMonth: 0,
          rewardsReady: 0,
          totalPointsIssued: 0,
          averagePointsPerCustomer: 0,
          rewardThreshold: 0,
          pointsName: "points",
          activityByMonth: createRecentMonthBuckets(6),
        },
      },
    };
  }

  const monthStart = startOfCurrentMonth();
  const activityByMonth = createRecentMonthBuckets(6);
  const activityBucketMap = new Map(activityByMonth.map((bucket) => [bucket.key, bucket]));

  let totalPointsIssued = 0;
  let activeThisMonth = 0;
  let newThisMonth = 0;
  let rewardsReady = 0;

  const customers = business.cards.map((card, index) => {
    totalPointsIssued += card.points;

    if (card.updatedAt >= monthStart) {
      activeThisMonth += 1;
    }

    if (card.createdAt >= monthStart) {
      newThisMonth += 1;
    }

    if (business.rewardPoints > 0 && card.points >= business.rewardPoints) {
      rewardsReady += 1;
    }

    const joinedBucket = activityBucketMap.get(
      `${card.createdAt.getUTCFullYear()}-${String(card.createdAt.getUTCMonth() + 1).padStart(2, "0")}`,
    );
    if (joinedBucket) {
      joinedBucket.joinedCustomers += 1;
    }

    const activeBucket = activityBucketMap.get(
      `${card.updatedAt.getUTCFullYear()}-${String(card.updatedAt.getUTCMonth() + 1).padStart(2, "0")}`,
    );
    if (activeBucket) {
      activeBucket.activeCustomers += 1;
    }

    const rewardProgress =
      business.rewardPoints > 0
        ? Math.min(100, Math.round((card.points / business.rewardPoints) * 100))
        : 0;

    return {
      cardId: card.id,
      visitorId: card.userId,
      customerLabel: `Customer ${String(index + 1).padStart(3, "0")}`,
      shortVisitorId: truncateIdentifier(card.userId),
      shortCardId: truncateIdentifier(card.id),
      points: card.points,
      rewardProgress,
      rewardEligible: business.rewardPoints > 0 && card.points >= business.rewardPoints,
      joinedAt: card.createdAt.toISOString(),
      lastActivityAt: card.updatedAt.toISOString(),
    };
  });

  return {
    success: true,
    data: {
      customers,
      analytics: {
        totalCustomers: customers.length,
        activeThisMonth,
        newThisMonth,
        rewardsReady,
        totalPointsIssued,
        averagePointsPerCustomer:
          customers.length > 0 ? Number((totalPointsIssued / customers.length).toFixed(1)) : 0,
        rewardThreshold: business.rewardPoints,
        pointsName: business.pointsName,
        activityByMonth,
      },
    },
  };
}

export async function saveLoyaltyProfile(
  userId: number | string,
  payload: Record<string, unknown>,
) {
  const normalizedId = normalizeUserId(userId);
  const data = {
    businessName: normalizeString(payload.businessName as string | undefined),
    businessType: normalizeString(payload.businessType as string | undefined),
    logoUrl: normalizeString(payload.logoUrl as string | undefined),
    primaryColor: normalizeColor(payload.primaryColor as string | undefined, "#000000"),
    secondaryColor: normalizeColor(
      payload.secondaryColor as string | undefined,
      "#ffffff",
    ),
    pointsName: normalizeColor(payload.pointsName as string | undefined, "points"),
    rewardTitle: normalizeString(payload.rewardTitle as string | undefined),
    rewardDescription: normalizeString(
      payload.rewardDescription as string | undefined,
    ),
    rewardPoints: normalizeInteger(payload.rewardPoints as number | string | undefined, 10),
    terms: normalizeString(payload.terms as string | undefined),
    website: normalizeString(payload.website as string | undefined),
    contactEmail: normalizeString(payload.contactEmail as string | undefined),
    contactPhone: normalizeString(payload.contactPhone as string | undefined),
    stampCount: normalizeInteger(payload.stampCount as number | string | undefined, 10),
    stampShape: normalizeColor(payload.stampShape as string | undefined, "circle"),
    updatedAt: new Date(),
  };

  const existing = await prisma.loyaltyCard.findFirst({
    where: { userId: normalizedId },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });

  const savedProfile = existing
    ? await prisma.loyaltyCard.update({
        where: { id: existing.id },
        data,
      })
    : await prisma.loyaltyCard.create({
        data: {
          userId: normalizedId,
          ...data,
        },
      });

  const syncedBusiness = await syncLoyaltyBusinessProfile(normalizedId, data, payload);

  return {
    success: true,
    data: serializeLoyaltyProfile(savedProfile, syncedBusiness.slug),
  };
}

export async function getEinviteProfile(userId: number | string) {
  const profile = await prisma.eInvitation.findFirst({
    where: { userId: normalizeUserId(userId) },
    orderBy: { updatedAt: "desc" },
  });

  if (!profile) {
    return { success: true, data: null };
  }

  return {
    success: true,
    data: {
      id: profile.id.toString(),
      eventName: profile.eventName ?? "",
      eventType: profile.eventType ?? "",
      hostName: profile.hostName ?? "",
      venueName: profile.venueName ?? "",
      venueAddress: profile.venueAddress ?? "",
      eventDate: serializeDateOnly(profile.eventDate),
      eventTime: serializeTimeOnly(profile.eventTime),
      dressCode: profile.dressCode ?? "",
      themeColor: profile.themeColor,
      backgroundImage: profile.backgroundImage ?? "",
      message: profile.message ?? "",
      rsvpEmail: profile.rsvpEmail ?? "",
      rsvpPhone: profile.rsvpPhone ?? "",
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
    },
  };
}

export async function saveEinviteProfile(
  userId: number | string,
  payload: Record<string, unknown>,
) {
  const normalizedId = normalizeUserId(userId);
  const data = {
    eventName: normalizeString(payload.eventName as string | undefined),
    eventType: normalizeString(payload.eventType as string | undefined),
    hostName: normalizeString(payload.hostName as string | undefined),
    venueName: normalizeString(payload.venueName as string | undefined),
    venueAddress: normalizeString(payload.venueAddress as string | undefined),
    eventDate: parseDateOnly(payload.eventDate as string | undefined),
    eventTime: parseTimeOnly(payload.eventTime as string | undefined),
    dressCode: normalizeString(payload.dressCode as string | undefined),
    themeColor: normalizeColor(payload.themeColor as string | undefined, "#000000"),
    backgroundImage: normalizeString(payload.backgroundImage as string | undefined),
    message: normalizeString(payload.message as string | undefined),
    rsvpEmail: normalizeString(payload.rsvpEmail as string | undefined),
    rsvpPhone: normalizeString(payload.rsvpPhone as string | undefined),
    updatedAt: new Date(),
  };

  const existing = await prisma.eInvitation.findFirst({
    where: { userId: normalizedId },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });

  const savedProfile = existing
    ? await prisma.eInvitation.update({
        where: { id: existing.id },
        data,
      })
    : await prisma.eInvitation.create({
        data: {
          userId: normalizedId,
          ...data,
        },
      });

  return {
    success: true,
    data: {
      id: savedProfile.id.toString(),
      eventName: savedProfile.eventName ?? "",
      eventType: savedProfile.eventType ?? "",
      hostName: savedProfile.hostName ?? "",
      venueName: savedProfile.venueName ?? "",
      venueAddress: savedProfile.venueAddress ?? "",
      eventDate: serializeDateOnly(savedProfile.eventDate),
      eventTime: serializeTimeOnly(savedProfile.eventTime),
      dressCode: savedProfile.dressCode ?? "",
      themeColor: savedProfile.themeColor,
      backgroundImage: savedProfile.backgroundImage ?? "",
      message: savedProfile.message ?? "",
      rsvpEmail: savedProfile.rsvpEmail ?? "",
      rsvpPhone: savedProfile.rsvpPhone ?? "",
      createdAt: savedProfile.createdAt.toISOString(),
      updatedAt: savedProfile.updatedAt.toISOString(),
    },
  };
}
