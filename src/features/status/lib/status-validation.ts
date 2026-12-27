import { z } from "zod";
import {
  campusDateTimeToUtcIso,
  formatCampusTimestamp,
} from "@/features/shops/lib/effective-status";

export const MIN_OVERRIDE_MINUTES = 5;
export const MAX_OVERRIDE_HOURS = 72;
export const LONG_OVERRIDE_CONFIRM_HOURS = 12;
export const STATUS_MESSAGE_MAX_LENGTH = 160;

export const OVERRIDE_STATUS_VALUES = [
  "open",
  "closed",
  "temporarily_closed",
  "busy",
] as const;

export type ManualOverrideStatus = (typeof OVERRIDE_STATUS_VALUES)[number];

export const CHANGE_SOURCE_VALUES = ["quick", "workspace", "admin"] as const;
export type StatusChangeSource = (typeof CHANGE_SOURCE_VALUES)[number];

export const DURATION_PRESET_VALUES = [
  "30m",
  "1h",
  "2h",
  "next_transition",
  "custom",
] as const;
export type DurationPreset = (typeof DURATION_PRESET_VALUES)[number];

export const STATUS_MESSAGE_PRESETS = [
  "Closed for lunch",
  "Opening late today",
  "Temporarily closed for maintenance",
  "Shop will reopen at 5 PM",
  "Closed because of a private event",
] as const;

export const QUICK_STATUS_DEFAULT_MINUTES: Record<
  "open" | "closed" | "temporarily_closed",
  number
> = {
  open: 120, // 2 hours
  closed: 120, // 2 hours
  temporarily_closed: 60, // 1 hour
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Strip ASCII control characters (except space) from public status messages.
function sanitizePublicMessage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export interface ExpiryResolution {
  ok: true;
  expiresAtIso: string;
  durationHours: number;
  requiresLongConfirmation: boolean;
}

export interface ExpiryResolutionError {
  ok: false;
  error: string;
}

/**
 * Resolves a duration preset or custom Asia/Kolkata date+time into a validated UTC ISO
 * timestamp bounded to [MIN_OVERRIDE_MINUTES, MAX_OVERRIDE_HOURS].
 */
export function resolveOverrideExpiryIso({
  preset,
  customDateIso,
  customTime,
  nextTransitionIso,
  now = new Date(),
}: {
  preset: DurationPreset;
  customDateIso?: string | null;
  customTime?: string | null;
  nextTransitionIso?: string | null;
  now?: Date;
}): ExpiryResolution | ExpiryResolutionError {
  const nowMs = now.getTime();
  let targetMs: number | null = null;

  if (preset === "30m") {
    targetMs = nowMs + 30 * 60 * 1000;
  } else if (preset === "1h") {
    targetMs = nowMs + 60 * 60 * 1000;
  } else if (preset === "2h") {
    targetMs = nowMs + 2 * 60 * 60 * 1000;
  } else if (preset === "next_transition") {
    if (!nextTransitionIso) {
      return {
        ok: false,
        error:
          "No upcoming scheduled transition is available. Choose a fixed duration or custom time instead.",
      };
    }
    const parsed = Date.parse(nextTransitionIso);
    if (Number.isNaN(parsed)) {
      return {
        ok: false,
        error:
          "Could not determine the next scheduled transition time. Choose a fixed duration instead.",
      };
    }
    targetMs = parsed;
  } else if (preset === "custom") {
    if (!customDateIso || !customTime) {
      return {
        ok: false,
        error: "Enter both a custom expiry date and time (IST).",
      };
    }
    const utcIso = campusDateTimeToUtcIso(customDateIso, customTime);
    if (!utcIso) {
      return {
        ok: false,
        error: "Enter a valid custom date (YYYY-MM-DD) and time (HH:MM).",
      };
    }
    targetMs = Date.parse(utcIso);
  }

  if (targetMs === null || Number.isNaN(targetMs)) {
    return {
      ok: false,
      error: "Choose a valid override expiry time.",
    };
  }

  const diffMs = targetMs - nowMs;
  const minMs = MIN_OVERRIDE_MINUTES * 60 * 1000;
  const maxMs = MAX_OVERRIDE_HOURS * 60 * 60 * 1000;

  if (diffMs < minMs) {
    return {
      ok: false,
      error: `Override expiry must be at least ${MIN_OVERRIDE_MINUTES} minutes in the future.`,
    };
  }

  if (diffMs > maxMs) {
    return {
      ok: false,
      error: `Manual status overrides cannot exceed ${MAX_OVERRIDE_HOURS} hours (${MAX_OVERRIDE_HOURS / 24} days). Use Special Opening Hours for longer closures.`,
    };
  }

  const durationHours = diffMs / (60 * 60 * 1000);
  return {
    ok: true,
    expiresAtIso: new Date(targetMs).toISOString(),
    durationHours,
    requiresLongConfirmation: durationHours > LONG_OVERRIDE_CONFIRM_HOURS,
  };
}

export function isLongOverride(
  expiresAtIso: string | null,
  now: Date = new Date()
): boolean {
  if (!expiresAtIso) return false;
  const targetMs = Date.parse(expiresAtIso);
  if (Number.isNaN(targetMs)) return false;
  return targetMs - now.getTime() > LONG_OVERRIDE_CONFIRM_HOURS * 60 * 60 * 1000;
}

const setLiveStatusBaseSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  status: z.enum(OVERRIDE_STATUS_VALUES, {
    message: "Select Open now, Closed, or Temporarily unavailable.",
  }),
  statusMessage: z.string().nullable().optional(),
  expiresAtIso: z
    .string()
    .trim()
    .min(1, "Select how long this manual status should stay active."),
  confirmLongOverride: z.boolean().optional().default(false),
  changeSource: z.enum(CHANGE_SOURCE_VALUES).optional().default("workspace"),
  expectedUpdatedAt: z.string().nullable().optional(),
  checkConcurrency: z.boolean().optional().default(false),
});

export type SetLiveStatusInput = z.input<typeof setLiveStatusBaseSchema>;

export interface ValidatedSetLiveStatus {
  shopId: string;
  status: ManualOverrideStatus;
  statusMessage: string | null;
  expiresAtIso: string;
  changeSource: StatusChangeSource;
  expectedUpdatedAt: string | null;
  checkConcurrency: boolean;
}

export function validateSetLiveStatusInput(
  raw: unknown,
  now: Date = new Date()
):
  | { ok: true; data: ValidatedSetLiveStatus }
  | { ok: false; error: string } {
  const parsed = setLiveStatusBaseSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: first?.message ?? "Please review the live status settings.",
    };
  }

  const cleanMessage = sanitizePublicMessage(parsed.data.statusMessage);
  if (cleanMessage && cleanMessage.length > STATUS_MESSAGE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Public status message must be ${STATUS_MESSAGE_MAX_LENGTH} characters or fewer.`,
    };
  }

  const targetMs = Date.parse(parsed.data.expiresAtIso);
  if (Number.isNaN(targetMs)) {
    return {
      ok: false,
      error: "Override expiry timestamp is invalid.",
    };
  }

  const diffMs = targetMs - now.getTime();
  const minMs = MIN_OVERRIDE_MINUTES * 60 * 1000;
  // Allow a small 60-second buffer above 72h for client/server clock skew.
  const maxMs = MAX_OVERRIDE_HOURS * 60 * 60 * 1000 + 60 * 1000;

  if (diffMs < minMs) {
    return {
      ok: false,
      error: `Override expiry must be at least ${MIN_OVERRIDE_MINUTES} minutes in the future.`,
    };
  }

  if (diffMs > maxMs) {
    return {
      ok: false,
      error: `Manual status overrides cannot exceed ${MAX_OVERRIDE_HOURS} hours. Use Opening Hours -> Special Schedules for multi-day closures.`,
    };
  }

  const durationHours = diffMs / (60 * 60 * 1000);
  if (
    durationHours > LONG_OVERRIDE_CONFIRM_HOURS &&
    !parsed.data.confirmLongOverride
  ) {
    return {
      ok: false,
      error: `Overrides longer than ${LONG_OVERRIDE_CONFIRM_HOURS} hours require explicit confirmation.`,
    };
  }

  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      status: parsed.data.status,
      statusMessage: cleanMessage,
      expiresAtIso: new Date(targetMs).toISOString(),
      changeSource: parsed.data.changeSource,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt ?? null,
      checkConcurrency: parsed.data.checkConcurrency,
    },
  };
}

const clearLiveStatusSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  changeSource: z.enum(CHANGE_SOURCE_VALUES).optional().default("workspace"),
  expectedUpdatedAt: z.string().nullable().optional(),
  checkConcurrency: z.boolean().optional().default(false),
});

export type ClearLiveStatusInput = z.input<typeof clearLiveStatusSchema>;

export function validateClearLiveStatusInput(
  raw: unknown
):
  | {
      ok: true;
      data: {
        shopId: string;
        changeSource: StatusChangeSource;
        expectedUpdatedAt: string | null;
        checkConcurrency: boolean;
      };
    }
  | { ok: false; error: string } {
  const parsed = clearLiveStatusSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid shop identifier.",
    };
  }
  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      changeSource: parsed.data.changeSource,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt ?? null,
      checkConcurrency: parsed.data.checkConcurrency,
    },
  };
}

export function formatManualStatusLabel(
  status: string | null,
  isResetToAuto?: boolean
): string {
  if (isResetToAuto || status === "unknown") {
    return "Automatic opening hours";
  }
  switch (status) {
    case "open":
      return "Open now";
    case "closed":
      return "Closed";
    case "temporarily_closed":
      return "Temporarily unavailable";
    case "busy":
      return "Busy now";
    default:
      return status ?? "Unknown";
  }
}

export function formatChangeSourceLabel(source: string): string {
  switch (source) {
    case "quick":
      return "Quick action";
    case "workspace":
      return "Status workspace";
    case "admin":
      return "Administrator";
    case "direct":
      return "Direct API";
    default:
      return source;
  }
}

export function formatExpiryPreview(iso: string | null): string {
  if (!iso) return "No expiry";
  const formatted = formatCampusTimestamp(iso);
  return formatted ? `${formatted} IST` : iso;
}

export function mapStatusMutationError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const message = error.message ?? "";

  if (code === "40001") {
    return (
      message ||
      "Another session updated this shop's live status. Refresh the page and try again."
    );
  }
  if (code === "42501") {
    return "You are not authorized to update live status for this shop.";
  }
  if (code === "P0002") {
    return "This shop could not be found.";
  }
  if (code === "23514" || code === "22023") {
    if (message.toLowerCase().includes("archived")) {
      return "This shop is archived. Restore it to draft before updating live status.";
    }
    if (message.toLowerCase().includes("72 hours")) {
      return "Manual status overrides cannot exceed 72 hours. Use Special Opening Hours for longer closures.";
    }
    if (message.toLowerCase().includes("future") || message.toLowerCase().includes("5 minutes")) {
      return "Choose an expiry time at least 5 minutes in the future.";
    }
    return message || "Please check your live status settings and try again.";
  }
  return "We could not save the live status update right now. Please try again.";
}
