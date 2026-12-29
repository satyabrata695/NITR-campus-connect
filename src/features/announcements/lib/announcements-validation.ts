import { z } from "zod";
import { campusDateTimeToUtcIso } from "@/features/shops/lib/effective-status";

export const ANNOUNCEMENT_TITLE_MAX = 140;
export const ANNOUNCEMENT_CONTENT_MAX = 2000;
export const PROMO_BADGE_MAX = 48;
export const MODERATION_NOTE_MAX = 500;
export const MAX_LINKED_ITEMS = 50;

export const NOTICE_CATEGORIES = [
  "general",
  "important_notice",
  "temporary_closure",
  "opening_hours_update",
  "new_product",
  "restock",
] as const;

export const OFFER_CATEGORIES = [
  "daily_special",
  "discount_offer",
  "festival_offer",
] as const;

export const ALL_ANNOUNCEMENT_CATEGORIES = [
  ...NOTICE_CATEGORIES,
  ...OFFER_CATEGORIES,
] as const;

export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];
export type OfferCategory = (typeof OFFER_CATEGORIES)[number];
export type AnnouncementCategory = (typeof ALL_ANNOUNCEMENT_CATEGORIES)[number];

export const DISCOUNT_TYPES = [
  "percentage",
  "fixed_amount",
  "special_price",
] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const TRANSITION_ACTIONS = [
  "publish",
  "unpublish",
  "cancel_early",
  "extend_expiry",
  "archive",
  "restore",
  "toggle_pin",
  "moderate_unpublish",
  "moderate_archive",
] as const;
export type AnnouncementTransitionAction = (typeof TRANSITION_ACTIONS)[number];

export type AnnouncementLifecyclePhase =
  | "active"
  | "scheduled"
  | "expired"
  | "draft"
  | "archived";

export interface AnnouncementCategoryMeta {
  value: AnnouncementCategory;
  label: string;
  announcementType: "notice" | "offer";
  shortTag: string;
  suggestsScheduleShortcut?: "hours" | "status" | "both";
}

export const ANNOUNCEMENT_CATEGORY_META: Record<
  AnnouncementCategory,
  AnnouncementCategoryMeta
> = {
  general: {
    value: "general",
    label: "General announcement",
    announcementType: "notice",
    shortTag: "General",
  },
  important_notice: {
    value: "important_notice",
    label: "Important shop notice",
    announcementType: "notice",
    shortTag: "Important",
  },
  temporary_closure: {
    value: "temporary_closure",
    label: "Temporary closure notice",
    announcementType: "notice",
    shortTag: "Closure Notice",
    suggestsScheduleShortcut: "status",
  },
  opening_hours_update: {
    value: "opening_hours_update",
    label: "Opening-hours update",
    announcementType: "notice",
    shortTag: "Hours Update",
    suggestsScheduleShortcut: "hours",
  },
  new_product: {
    value: "new_product",
    label: "New product announcement",
    announcementType: "notice",
    shortTag: "New Arrival",
  },
  restock: {
    value: "restock",
    label: "Restock announcement",
    announcementType: "notice",
    shortTag: "Restocked",
  },
  daily_special: {
    value: "daily_special",
    label: "Daily special",
    announcementType: "offer",
    shortTag: "Daily Special",
  },
  discount_offer: {
    value: "discount_offer",
    label: "Discount offer",
    announcementType: "offer",
    shortTag: "Discount",
  },
  festival_offer: {
    value: "festival_offer",
    label: "Festival or event offer",
    announcementType: "offer",
    shortTag: "Festival Offer",
  },
};

export function getAnnouncementCategoryMeta(
  category: string | null | undefined,
  fallbackType: "notice" | "offer" = "notice"
): AnnouncementCategoryMeta {
  if (category && category in ANNOUNCEMENT_CATEGORY_META) {
    return ANNOUNCEMENT_CATEGORY_META[category as AnnouncementCategory];
  }
  return fallbackType === "offer"
    ? ANNOUNCEMENT_CATEGORY_META.discount_offer
    : ANNOUNCEMENT_CATEGORY_META.general;
}

export function isOfferCategory(category: AnnouncementCategory): boolean {
  return (OFFER_CATEGORIES as readonly string[]).includes(category);
}

/**
 * Deterministic lifecycle state calculation without relying on background jobs.
 */
export function deriveAnnouncementLifecyclePhase(
  row: {
    publicationStatus: "draft" | "published" | "archived";
    startsAt: string;
    expiresAt: string | null;
  },
  now: Date = new Date()
): AnnouncementLifecyclePhase {
  if (row.publicationStatus === "archived") return "archived";
  if (row.publicationStatus === "draft") return "draft";
  const nowMs = now.getTime();
  const startsMs = Date.parse(row.startsAt);
  const expiresMs = row.expiresAt ? Date.parse(row.expiresAt) : null;

  if (expiresMs !== null && !Number.isNaN(expiresMs) && expiresMs <= nowMs) {
    return "expired";
  }
  if (!Number.isNaN(startsMs) && startsMs > nowMs) {
    return "scheduled";
  }
  return "active";
}

export function isAnnouncementCurrentlyActive(
  row: {
    publicationStatus: "draft" | "published" | "archived";
    startsAt: string;
    expiresAt: string | null;
  },
  now: Date = new Date()
): boolean {
  return deriveAnnouncementLifecyclePhase(row, now) === "active";
}

/**
 * Exact paise-based monetary calculation for an item under a promotional offer.
 * Never returns floating-point drift; rejects negative or non-discounted prices.
 */
export function computePromotionalItemPrice({
  baseRegularPrice,
  discountType,
  discountValue,
  itemPromoPrice,
}: {
  baseRegularPrice: number | null;
  discountType: DiscountType | null;
  discountValue: number | null;
  itemPromoPrice?: number | null;
}):
  | {
      ok: true;
      regularPrice: number;
      promoPrice: number;
      savingsAmount: number;
      savingsPercent: number;
    }
  | { ok: false; error: string } {
  if (!discountType) {
    return { ok: false, error: "No discount type configured." };
  }
  if (
    baseRegularPrice === null ||
    !Number.isFinite(baseRegularPrice) ||
    baseRegularPrice <= 0
  ) {
    return {
      ok: false,
      error: "Item must have a confirmed regular price above ₹0.",
    };
  }

  const regularPaise = Math.round(baseRegularPrice * 100);
  let promoPaise: number;

  if (discountType === "percentage") {
    if (
      discountValue === null ||
      !Number.isFinite(discountValue) ||
      discountValue <= 0 ||
      discountValue >= 100
    ) {
      return {
        ok: false,
        error: "Percentage discount must be greater than 0% and less than 100%.",
      };
    }
    promoPaise = Math.round(regularPaise * (1 - discountValue / 100));
  } else if (discountType === "fixed_amount") {
    if (
      discountValue === null ||
      !Number.isFinite(discountValue) ||
      discountValue <= 0
    ) {
      return { ok: false, error: "Fixed INR discount must be greater than ₹0." };
    }
    const offPaise = Math.round(discountValue * 100);
    promoPaise = regularPaise - offPaise;
  } else {
    const candidate = itemPromoPrice ?? discountValue;
    if (
      candidate === null ||
      candidate === undefined ||
      !Number.isFinite(candidate) ||
      candidate < 0
    ) {
      return { ok: false, error: "Enter a valid special promotional price (₹0 or higher)." };
    }
    promoPaise = Math.round(candidate * 100);
  }

  if (promoPaise < 0 || promoPaise >= regularPaise) {
    return {
      ok: false,
      error: `Promotional price (₹${(promoPaise / 100).toFixed(2)}) must be at least ₹0 and strictly lower than regular price (₹${(regularPaise / 100).toFixed(2)}).`,
    };
  }

  const savingsPaise = regularPaise - promoPaise;
  const savingsPercent = Math.round((savingsPaise / regularPaise) * 100);

  return {
    ok: true,
    regularPrice: regularPaise / 100,
    promoPrice: promoPaise / 100,
    savingsAmount: savingsPaise / 100,
    savingsPercent,
  };
}

export interface ActiveOfferCandidate {
  announcementId: string;
  title: string;
  category: AnnouncementCategory;
  promoBadge: string | null;
  discountType: DiscountType | null;
  discountValue: number | null;
  itemPromoPrice: number | null;
  publicationStatus: "draft" | "published" | "archived";
  startsAt: string;
  expiresAt: string | null;
}

export interface ResolvedItemPromotion {
  /** Final price shown to customers (never higher than existing catalogue price). */
  effectivePrice: number | null;
  /** Strikethrough regular price when either a catalogue discount or promotional offer applies. */
  effectiveOriginalPrice: number | null;
  /** True only when an active unexpired Step 26 promotional offer determines or tags the price. */
  hasActivePromotion: boolean;
  /** Non-null when an active promotional offer beat or matched an item with a promo badge/tag. */
  activeOffer: {
    announcementId: string;
    title: string;
    badgeLabel: string;
    savingsAmount: number | null;
    savingsPercent: number | null;
    expiresAt: string | null;
  } | null;
}

/**
 * Deterministic precedence between Step 22 catalogue discounts and Step 26 promotional offers:
 *  1. Only published, active (`startsAt <= now`), unexpired (`expiresAt is null || expiresAt > now`)
 *     offers are considered. Expired or future scheduled offers NEVER alter current prices.
 *  2. Base regular price is `item.originalPrice ?? item.price`.
 *  3. If an active offer computes a valid promotional price strictly lower than the item's
 *     existing catalogue price (`item.price`), the promotional price wins and strikethrough
 *     regular price is `baseRegularPrice`.
 *  4. If the existing catalogue discount is already lower or equal, the catalogue price is
 *     preserved (an offer never raises a student's price).
 *  5. Non-discount Daily Specials (`discountType === null`) display a promotional badge
 *     without altering the catalogue price.
 */
export function resolveEffectivePromotionalPrice(
  item: {
    price: number | null;
    originalPrice: number | null;
  },
  linkedOffers: readonly ActiveOfferCandidate[],
  now: Date = new Date()
): ResolvedItemPromotion {
  const activeOffers = linkedOffers.filter((offer) =>
    isAnnouncementCurrentlyActive(offer, now)
  );

  if (activeOffers.length === 0) {
    return {
      effectivePrice: item.price,
      effectiveOriginalPrice: item.originalPrice,
      hasActivePromotion: false,
      activeOffer: null,
    };
  }

  const baseRegular = item.originalPrice ?? item.price;
  let bestOffer: ResolvedItemPromotion["activeOffer"] = null;
  let bestPrice = item.price;
  let bestOriginal = item.originalPrice;

  for (const offer of activeOffers) {
    if (offer.discountType) {
      const calc = computePromotionalItemPrice({
        baseRegularPrice: baseRegular,
        discountType: offer.discountType,
        discountValue: offer.discountValue,
        itemPromoPrice: offer.itemPromoPrice,
      });
      if (!calc.ok) continue;

      const currentBestPaise =
        bestPrice !== null ? Math.round(bestPrice * 100) : Number.POSITIVE_INFINITY;
      const promoPaise = Math.round(calc.promoPrice * 100);

      if (promoPaise < currentBestPaise) {
        bestPrice = calc.promoPrice;
        bestOriginal = calc.regularPrice;
        bestOffer = {
          announcementId: offer.announcementId,
          title: offer.title,
          badgeLabel:
            offer.promoBadge ??
            (offer.discountType === "percentage"
              ? `${offer.discountValue}% OFF`
              : offer.discountType === "fixed_amount"
                ? `₹${offer.discountValue} OFF`
                : `Offer ₹${calc.promoPrice}`),
          savingsAmount: calc.savingsAmount,
          savingsPercent: calc.savingsPercent,
          expiresAt: offer.expiresAt,
        };
      }
    } else if (!bestOffer) {
      // Non-discounted Daily Special / Festival highlight badge
      bestOffer = {
        announcementId: offer.announcementId,
        title: offer.title,
        badgeLabel:
          offer.promoBadge ??
          getAnnouncementCategoryMeta(offer.category, "offer").shortTag,
        savingsAmount: null,
        savingsPercent: null,
        expiresAt: offer.expiresAt,
      };
    }
  }

  return {
    effectivePrice: bestPrice,
    effectiveOriginalPrice: bestOriginal,
    hasActivePromotion: Boolean(bestOffer),
    activeOffer: bestOffer,
  };
}

export function formatOfferHeadlineBadge({
  category,
  discountType,
  discountValue,
  promoBadge,
}: {
  category: string;
  discountType: string | null;
  discountValue: number | null;
  promoBadge: string | null;
}): string {
  if (promoBadge && promoBadge.trim()) return promoBadge.trim();
  if (discountType === "percentage" && discountValue) {
    return `${discountValue}% OFF`;
  }
  if (discountType === "fixed_amount" && discountValue) {
    return `₹${discountValue} OFF`;
  }
  if (discountType === "special_price" && discountValue !== null) {
    return `Special ₹${discountValue}`;
  }
  return getAnnouncementCategoryMeta(category, "offer").shortTag;
}

export function toIstDateTimeInputs(iso: string | null): {
  date: string;
  time: string;
} {
  if (!iso) return { date: "", time: "" };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "";
  const rawHour = get("hour");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${rawHour === "24" ? "00" : rawHour}:${get("minute")}`,
  };
}

export function resolveCampusDateTimeIso(
  dateIso: string,
  timeStr: string
): { ok: true; iso: string | null } | { ok: false; error: string } {
  const cleanDate = dateIso.trim();
  const cleanTime = timeStr.trim();
  if (!cleanDate && !cleanTime) return { ok: true, iso: null };
  if (!cleanDate || !cleanTime) {
    return { ok: false, error: "Provide both date and time (IST), or leave both blank." };
  }
  const iso = campusDateTimeToUtcIso(cleanDate, cleanTime);
  if (!iso) {
    return { ok: false, error: "Enter a valid date (YYYY-MM-DD) and time (HH:MM)." };
  }
  return { ok: true, iso };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

const linkedItemSchema = z.object({
  itemId: z.string().trim().regex(UUID_REGEX, "Invalid catalogue item identifier."),
  promoPrice: z.number().min(0).max(999999.99).nullable().optional(),
});

const saveAnnouncementSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  announcementId: z
    .string()
    .trim()
    .regex(UUID_REGEX, "Invalid announcement identifier.")
    .nullable()
    .optional(),
  title: z.string(),
  content: z.string(),
  category: z.enum(ALL_ANNOUNCEMENT_CATEGORIES, {
    message: "Select a valid announcement or offer type.",
  }),
  publicationStatus: z.enum(["draft", "published"]).default("draft"),
  isPinned: z.boolean().optional().default(false),
  showUpcomingPublicly: z.boolean().optional().default(false),
  startsAtIso: z.string().nullable().optional(),
  expiresAtIso: z.string().nullable().optional(),
  discountType: z.enum(DISCOUNT_TYPES).nullable().optional(),
  discountValue: z.number().nullable().optional(),
  promoBadge: z.string().nullable().optional(),
  linkedItems: z
    .array(linkedItemSchema)
    .max(MAX_LINKED_ITEMS, `Select up to ${MAX_LINKED_ITEMS} related catalogue items.`)
    .optional()
    .default([]),
  expectedUpdatedAt: z.string().nullable().optional(),
  checkConcurrency: z.boolean().optional().default(false),
});

export type SaveAnnouncementInput = z.input<typeof saveAnnouncementSchema>;

export interface ValidatedSaveAnnouncement {
  shopId: string;
  announcementId: string | null;
  title: string;
  content: string;
  announcementType: "notice" | "offer";
  category: AnnouncementCategory;
  publicationStatus: "draft" | "published";
  isPinned: boolean;
  showUpcomingPublicly: boolean;
  startsAtIso: string | null;
  expiresAtIso: string | null;
  discountType: DiscountType | null;
  discountValue: number | null;
  promoBadge: string | null;
  linkedItems: Array<{ item_id: string; promo_price: number | null }>;
  expectedUpdatedAt: string | null;
  checkConcurrency: boolean;
}

export function validateSaveAnnouncementInput(
  raw: unknown,
  now: Date = new Date()
):
  | { ok: true; data: ValidatedSaveAnnouncement }
  | { ok: false; error: string } {
  const parsed = saveAnnouncementSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Review the announcement details.",
    };
  }

  const title = sanitizeText(parsed.data.title);
  if (!title || title.length > ANNOUNCEMENT_TITLE_MAX) {
    return {
      ok: false,
      error: `Title is required and must be ${ANNOUNCEMENT_TITLE_MAX} characters or fewer.`,
    };
  }

  const content = sanitizeText(parsed.data.content);
  if (!content || content.length > ANNOUNCEMENT_CONTENT_MAX) {
    return {
      ok: false,
      error: `Description is required and must be ${ANNOUNCEMENT_CONTENT_MAX} characters or fewer.`,
    };
  }

  const announcementType: "notice" | "offer" = isOfferCategory(parsed.data.category)
    ? "offer"
    : "notice";

  const startsIso = parsed.data.startsAtIso?.trim() || null;
  const expiresIso = parsed.data.expiresAtIso?.trim() || null;

  const startsMs = startsIso ? Date.parse(startsIso) : now.getTime();
  if (Number.isNaN(startsMs)) {
    return { ok: false, error: "Start date and time is invalid." };
  }

  if (expiresIso) {
    const expiresMs = Date.parse(expiresIso);
    if (Number.isNaN(expiresMs)) {
      return { ok: false, error: "Expiry date and time is invalid." };
    }
    if (expiresMs <= startsMs) {
      return { ok: false, error: "Expiry date and time must be after the start time." };
    }
  }

  let discountType: DiscountType | null = null;
  let discountValue: number | null = null;
  let promoBadge = sanitizeText(parsed.data.promoBadge);

  if (promoBadge && promoBadge.length > PROMO_BADGE_MAX) {
    return {
      ok: false,
      error: `Promotional badge must be ${PROMO_BADGE_MAX} characters or fewer.`,
    };
  }

  if (announcementType === "offer") {
    discountType = parsed.data.discountType ?? null;
    if (discountType === "percentage") {
      const val = parsed.data.discountValue;
      if (val === null || val === undefined || !Number.isFinite(val) || val <= 0 || val >= 100) {
        return {
          ok: false,
          error: "Percentage discount must be greater than 0% and less than 100%.",
        };
      }
      discountValue = Math.round(val * 100) / 100;
    } else if (discountType === "fixed_amount") {
      const val = parsed.data.discountValue;
      if (val === null || val === undefined || !Number.isFinite(val) || val <= 0 || val > 999999.99) {
        return {
          ok: false,
          error: "Fixed INR discount must be greater than ₹0.",
        };
      }
      discountValue = Math.round(val * 100) / 100;
    } else if (discountType === "special_price") {
      const val = parsed.data.discountValue;
      if (val !== null && val !== undefined) {
        if (!Number.isFinite(val) || val < 0 || val > 999999.99) {
          return { ok: false, error: "Special promotional price must be ₹0 or higher." };
        }
        discountValue = Math.round(val * 100) / 100;
      }
    }
  } else {
    promoBadge = null;
  }

  const seen = new Set<string>();
  const linkedItems: Array<{ item_id: string; promo_price: number | null }> = [];
  for (const entry of parsed.data.linkedItems) {
    if (seen.has(entry.itemId)) continue;
    seen.add(entry.itemId);
    const p =
      announcementType === "offer" &&
      discountType === "special_price" &&
      entry.promoPrice !== null &&
      entry.promoPrice !== undefined
        ? Math.round(entry.promoPrice * 100) / 100
        : null;
    linkedItems.push({ item_id: entry.itemId, promo_price: p });
  }

  if (
    announcementType === "offer" &&
    discountType === "special_price" &&
    discountValue === null &&
    linkedItems.some((li) => li.promo_price === null)
  ) {
    return {
      ok: false,
      error: "Provide a default special promotional price or a per-item promotional price for every linked item.",
    };
  }

  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      announcementId: parsed.data.announcementId ?? null,
      title,
      content,
      announcementType,
      category: parsed.data.category,
      publicationStatus: parsed.data.publicationStatus,
      isPinned: parsed.data.isPinned,
      showUpcomingPublicly: parsed.data.showUpcomingPublicly,
      startsAtIso: startsIso ? new Date(startsMs).toISOString() : null,
      expiresAtIso: expiresIso ? new Date(Date.parse(expiresIso)).toISOString() : null,
      discountType,
      discountValue,
      promoBadge,
      linkedItems,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt ?? null,
      checkConcurrency: parsed.data.checkConcurrency,
    },
  };
}

const transitionSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  announcementId: z
    .string()
    .trim()
    .regex(UUID_REGEX, "Invalid announcement identifier."),
  action: z.enum(TRANSITION_ACTIONS),
  newExpiresAtIso: z.string().nullable().optional(),
  moderationNote: z.string().nullable().optional(),
  expectedUpdatedAt: z.string().nullable().optional(),
  checkConcurrency: z.boolean().optional().default(false),
});

export type TransitionAnnouncementInput = z.input<typeof transitionSchema>;

export function validateTransitionAnnouncementInput(raw: unknown):
  | {
      ok: true;
      data: {
        shopId: string;
        announcementId: string;
        action: AnnouncementTransitionAction;
        newExpiresAtIso: string | null;
        moderationNote: string | null;
        expectedUpdatedAt: string | null;
        checkConcurrency: boolean;
      };
    }
  | { ok: false; error: string } {
  const parsed = transitionSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid transition request.",
    };
  }

  const modNote = sanitizeText(parsed.data.moderationNote);
  if (
    parsed.data.action === "moderate_unpublish" ||
    parsed.data.action === "moderate_archive"
  ) {
    if (!modNote || modNote.length > MODERATION_NOTE_MAX) {
      return {
        ok: false,
        error: `A moderation reason (1–${MODERATION_NOTE_MAX} characters) is required.`,
      };
    }
  }

  let newExpiresIso: string | null = null;
  if (parsed.data.action === "extend_expiry") {
    const rawExp = parsed.data.newExpiresAtIso?.trim();
    if (!rawExp || Number.isNaN(Date.parse(rawExp))) {
      return { ok: false, error: "Provide a valid future expiry date and time." };
    }
    newExpiresIso = new Date(Date.parse(rawExp)).toISOString();
  }

  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      announcementId: parsed.data.announcementId,
      action: parsed.data.action,
      newExpiresAtIso: newExpiresIso,
      moderationNote: modNote,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt ?? null,
      checkConcurrency: parsed.data.checkConcurrency,
    },
  };
}

export function mapAnnouncementError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const msg = error.message ?? "";

  if (code === "23P01") {
    return (
      msg ||
      "Overlapping promotional offer conflict: an item already has an active or scheduled offer during this window."
    );
  }
  if (code === "40001") {
    return (
      msg ||
      "Another session updated this announcement. Refresh the page and try again."
    );
  }
  if (code === "42501") {
    if (msg.toLowerCase().includes("do not belong")) {
      return "One or more selected catalogue items do not belong to this shop or are archived.";
    }
    return "You are not authorized to manage announcements for this shop.";
  }
  if (code === "P0002") {
    return "This shop could not be found.";
  }
  if (code === "23514" || code === "22023") {
    return msg || "Please review the announcement and promotional details.";
  }
  return "We could not save this announcement update right now. Please try again.";
}
