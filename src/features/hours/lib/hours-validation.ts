import { z } from "zod";
import {
  formatDbTime12h,
  getDayName,
  is24HourSession,
} from "@/features/shops/lib/effective-status";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME_HHMM_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type WeeklyDayMode = "open" | "closed" | "unlisted";

/** Familiar campus week order: Monday (1) -> Sunday (0). */
export const WEEK_DAYS_ORDERED: readonly DayOfWeek[] = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_NUMS: readonly DayOfWeek[] = [1, 2, 3, 4, 5];

export interface EditableSession {
  opensAt: string; // "HH:MM"
  closesAt: string; // "HH:MM"
  closesNextDay: boolean;
  is24Hours: boolean;
}

export interface EditableDaySchedule {
  mode: WeeklyDayMode;
  note: string;
  sessions: EditableSession[];
}

export type WeeklyScheduleDraft = Record<DayOfWeek, EditableDaySchedule>;

export interface WeeklyDbEntry {
  day_of_week: DayOfWeek;
  is_closed: boolean;
  opens_at: string | null;
  closes_at: string | null;
  closes_next_day: boolean;
  sort_order: number;
  note: string | null;
}

export interface ExceptionSessionPayload {
  opens_at: string;
  closes_at: string;
  closes_next_day: boolean;
}

export function normalizeTimeHHMM(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return "";
  return `${match[1]}:${match[2]}`;
}

export function timeToMinutes(hhmm: string): number | null {
  if (!TIME_HHMM_REGEX.test(hhmm)) return null;
  const [hStr = "0", mStr = "0"] = hhmm.split(":");
  return Number.parseInt(hStr, 10) * 60 + Number.parseInt(mStr, 10);
}

export function buildEmptyWeeklyDraft(): WeeklyScheduleDraft {
  const draft = {} as WeeklyScheduleDraft;
  for (const d of WEEK_DAYS_ORDERED) {
    draft[d] = { mode: "unlisted", note: "", sessions: [] };
  }
  return draft;
}

export function buildWeeklyDraftFromRows(
  rows: ReadonlyArray<{
    dayOfWeek: number;
    isClosed: boolean;
    opensAt: string | null;
    closesAt: string | null;
    closesNextDay: boolean;
    sortOrder: number;
    note: string | null;
  }>
): WeeklyScheduleDraft {
  const draft = buildEmptyWeeklyDraft();
  for (const dow of WEEK_DAYS_ORDERED) {
    const dayRows = rows
      .filter((r) => r.dayOfWeek === dow)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    if (dayRows.length === 0) {
      draft[dow] = { mode: "unlisted", note: "", sessions: [] };
      continue;
    }

    const note = dayRows.find((r) => r.note)?.note ?? "";
    if (dayRows.some((r) => r.isClosed)) {
      draft[dow] = { mode: "closed", note, sessions: [] };
      continue;
    }

    draft[dow] = {
      mode: "open",
      note,
      sessions: dayRows.map((r) => {
        const is24 = is24HourSession(r);
        return {
          opensAt: is24 ? "00:00" : normalizeTimeHHMM(r.opensAt),
          closesAt: is24 ? "00:00" : normalizeTimeHHMM(r.closesAt),
          closesNextDay: is24 ? true : r.closesNextDay,
          is24Hours: is24,
        };
      }),
    };
  }
  return draft;
}

export function formatNextDayShort(dayOfWeek: DayOfWeek): string {
  const nextDow = ((dayOfWeek + 1) % 7) as DayOfWeek;
  return getDayName(nextDow);
}

interface WeekSpanSegment {
  dayOfWeek: DayOfWeek;
  label: string;
  lo: number; // minutes in [0, 10080)
  hi: number; // minutes in (0, 10080]
}

const MINUTES_PER_DAY = 1440;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

function buildWeeklySegments(
  dow: DayOfWeek,
  isClosed: boolean,
  opensMin: number,
  closesMin: number,
  closesNextDay: boolean,
  label: string
): WeekSpanSegment[] {
  const lo = dow * MINUTES_PER_DAY + (isClosed ? 0 : opensMin);
  const hi =
    dow * MINUTES_PER_DAY +
    (isClosed
      ? MINUTES_PER_DAY
      : closesMin + (closesNextDay ? MINUTES_PER_DAY : 0));

  if (hi > MINUTES_PER_WEEK) {
    return [
      { dayOfWeek: dow, label, lo, hi: MINUTES_PER_WEEK },
      { dayOfWeek: dow, label, lo: 0, hi: hi - MINUTES_PER_WEEK },
    ];
  }
  return [{ dayOfWeek: dow, label, lo, hi }];
}

/**
 * Validates an entire 7-day weekly schedule draft for time-range validity,
 * overnight/24h correctness, and zero overlap across the full 7-day cycle
 * (including midnight and Saturday->Sunday / Sunday->Monday boundaries).
 */
export function validateWeeklyScheduleDraft(
  draft: WeeklyScheduleDraft
):
  | { ok: true; entries: WeeklyDbEntry[] }
  | { ok: false; error: string } {
  const entries: WeeklyDbEntry[] = [];
  const allSegments: WeekSpanSegment[] = [];

  for (const dow of WEEK_DAYS_ORDERED) {
    const day = draft[dow];
    if (!day || day.mode === "unlisted") continue;

    const cleanNote = day.note.trim();
    if (cleanNote.length > 160) {
      return {
        ok: false,
        error: `${getDayName(dow)} note must be 160 characters or fewer.`,
      };
    }

    if (day.mode === "closed") {
      entries.push({
        day_of_week: dow,
        is_closed: true,
        opens_at: null,
        closes_at: null,
        closes_next_day: false,
        sort_order: 0,
        note: cleanNote || null,
      });
      allSegments.push(
        ...buildWeeklySegments(
          dow,
          true,
          0,
          MINUTES_PER_DAY,
          false,
          `${getDayName(dow)} (Closed)`
        )
      );
      continue;
    }

    if (!day.sessions || day.sessions.length === 0) {
      return {
        ok: false,
        error: `${getDayName(dow)} is marked Open — add at least one operating session or mark it Closed/Not listed.`,
      };
    }
    if (day.sessions.length > 8) {
      return {
        ok: false,
        error: `${getDayName(dow)} supports at most 8 operating sessions.`,
      };
    }

    const parsedSessions = day.sessions.map((s) => {
      const is24 = Boolean(s.is24Hours);
      const opensAt = is24 ? "00:00" : normalizeTimeHHMM(s.opensAt);
      const closesAt = is24 ? "00:00" : normalizeTimeHHMM(s.closesAt);
      const closesNextDay = is24 ? true : Boolean(s.closesNextDay);
      return { opensAt, closesAt, closesNextDay, is24 };
    });

    // Validate each session before sorting
    for (let idx = 0; idx < parsedSessions.length; idx += 1) {
      const s = parsedSessions[idx]!;
      const opensMin = timeToMinutes(s.opensAt);
      const closesMin = timeToMinutes(s.closesAt);
      if (opensMin === null || closesMin === null) {
        return {
          ok: false,
          error: `${getDayName(dow)} session ${idx + 1} needs valid opening and closing times.`,
        };
      }
      if (!s.closesNextDay && closesMin <= opensMin) {
        return {
          ok: false,
          error: `${getDayName(dow)} session ${idx + 1}: closing time (${formatDbTime12h(s.closesAt)}) must be after opening time (${formatDbTime12h(s.opensAt)}), or enable "Closes next day" for overnight hours.`,
        };
      }
      if (s.closesNextDay && closesMin > opensMin) {
        return {
          ok: false,
          error: `${getDayName(dow)} session ${idx + 1}: overnight sessions cannot exceed 24 hours (${formatDbTime12h(s.closesAt)} next day must be on or before ${formatDbTime12h(s.opensAt)}).`,
        };
      }
    }

    // Sort sessions chronologically by opening time
    const sorted = [...parsedSessions].sort(
      (a, b) => (timeToMinutes(a.opensAt) ?? 0) - (timeToMinutes(b.opensAt) ?? 0)
    );

    sorted.forEach((s, idx) => {
      const opensMin = timeToMinutes(s.opensAt)!;
      const closesMin = timeToMinutes(s.closesAt)!;
      entries.push({
        day_of_week: dow,
        is_closed: false,
        opens_at: `${s.opensAt}:00`,
        closes_at: `${s.closesAt}:00`,
        closes_next_day: s.closesNextDay,
        sort_order: idx,
        note: idx === 0 && cleanNote ? cleanNote : null,
      });

      const desc = s.is24
        ? `${getDayName(dow)} (Open 24 hours)`
        : `${getDayName(dow)} (${formatDbTime12h(s.opensAt)} – ${formatDbTime12h(s.closesAt)}${s.closesNextDay ? " next day" : ""})`;
      allSegments.push(
        ...buildWeeklySegments(
          dow,
          false,
          opensMin,
          closesMin,
          s.closesNextDay,
          desc
        )
      );
    });
  }

  if (entries.length > 56) {
    return {
      ok: false,
      error: "Weekly schedules support at most 56 total sessions across the week.",
    };
  }

  // Sweep-line overlap check across the full 7-day cycle (including wraparound!)
  const orderedSegs = [...allSegments].sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  for (let i = 1; i < orderedSegs.length; i += 1) {
    const prev = orderedSegs[i - 1]!;
    const curr = orderedSegs[i]!;
    if (curr.lo < prev.hi) {
      return {
        ok: false,
        error: `Overlapping schedule detected between ${prev.label} and ${curr.label}. Shorten the overnight session or adjust hours so sessions do not overlap.`,
      };
    }
  }

  return { ok: true, entries };
}

export function copyScheduleToDays(
  draft: WeeklyScheduleDraft,
  sourceDay: DayOfWeek,
  targetDays: readonly DayOfWeek[]
): WeeklyScheduleDraft {
  const source = draft[sourceDay];
  const next: WeeklyScheduleDraft = { ...draft };
  for (const target of targetDays) {
    if (target === sourceDay) continue;
    next[target] = {
      mode: source.mode,
      note: source.note,
      sessions: source.sessions.map((s) => ({ ...s })),
    };
  }
  return next;
}

export function countTargetDaysWithExistingSchedule(
  draft: WeeklyScheduleDraft,
  sourceDay: DayOfWeek,
  targetDays: readonly DayOfWeek[]
): number {
  return targetDays.filter(
    (d) => d !== sourceDay && draft[d].mode !== "unlisted"
  ).length;
}

export interface ExceptionRangeInput {
  shopId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  isClosed: boolean;
  reason?: string;
  replaceExisting: boolean;
  sessions: EditableSession[];
  expectedScheduleUpdatedAt?: string | null;
  checkConcurrency?: boolean;
}

function parseIsoDateUtcDays(dateIso: string): number | null {
  if (!DATE_ISO_REGEX.test(dateIso)) return null;
  const [yStr = "0", mStr = "0", dStr = "0"] = dateIso.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return Math.floor(dt.getTime() / 86400000);
}

export function validateExceptionRangeInput(
  input: ExceptionRangeInput
):
  | {
      ok: true;
      data: {
        shopId: string;
        startDate: string;
        endDate: string;
        dateCount: number;
        isClosed: boolean;
        reason: string | null;
        replaceExisting: boolean;
        sessions: ExceptionSessionPayload[];
        expectedScheduleUpdatedAt: string | null;
        checkConcurrency: boolean;
      };
    }
  | { ok: false; error: string } {
  if (!UUID_REGEX.test(input.shopId)) {
    return { ok: false, error: "Invalid shop identifier." };
  }
  const startDay = parseIsoDateUtcDays(input.startDate);
  const endDay = parseIsoDateUtcDays(input.endDate);
  if (startDay === null || endDay === null) {
    return { ok: false, error: "Enter valid start and end dates (YYYY-MM-DD)." };
  }
  if (endDay < startDay) {
    return { ok: false, error: "End date must be on or after start date." };
  }
  const dateCount = endDay - startDay + 1;
  if (dateCount > 60) {
    return {
      ok: false,
      error: "A single special schedule range can span at most 60 consecutive days.",
    };
  }
  const cleanReason = (input.reason ?? "").trim();
  if (cleanReason.length > 200) {
    return {
      ok: false,
      error: "Public explanation must be 200 characters or fewer.",
    };
  }

  if (input.isClosed) {
    return {
      ok: true,
      data: {
        shopId: input.shopId,
        startDate: input.startDate,
        endDate: input.endDate,
        dateCount,
        isClosed: true,
        reason: cleanReason || null,
        replaceExisting: Boolean(input.replaceExisting),
        sessions: [],
        expectedScheduleUpdatedAt: input.expectedScheduleUpdatedAt ?? null,
        checkConcurrency: Boolean(input.checkConcurrency),
      },
    };
  }

  if (!input.sessions || input.sessions.length === 0) {
    return {
      ok: false,
      error: "Add at least one operating session or mark the selected dates as closed.",
    };
  }
  if (input.sessions.length > 8) {
    return {
      ok: false,
      error: "Special schedules support at most 8 sessions per day.",
    };
  }

  const normalized = input.sessions.map((s) => {
    const is24 = Boolean(s.is24Hours);
    return {
      opensAt: is24 ? "00:00" : normalizeTimeHHMM(s.opensAt),
      closesAt: is24 ? "00:00" : normalizeTimeHHMM(s.closesAt),
      closesNextDay: is24 ? true : Boolean(s.closesNextDay),
    };
  });

  const intervals: Array<{ lo: number; hi: number; opensAt: string; closesAt: string; closesNextDay: boolean }> = [];
  for (let i = 0; i < normalized.length; i += 1) {
    const s = normalized[i]!;
    const o = timeToMinutes(s.opensAt);
    const c = timeToMinutes(s.closesAt);
    if (o === null || c === null) {
      return {
        ok: false,
        error: `Special session ${i + 1} needs valid opening and closing times.`,
      };
    }
    if (!s.closesNextDay && c <= o) {
      return {
        ok: false,
        error: `Special session ${i + 1}: closing time must be after opening time, or enable "Closes next day".`,
      };
    }
    if (s.closesNextDay && c > o) {
      return {
        ok: false,
        error: `Special session ${i + 1}: overnight sessions cannot exceed 24 hours.`,
      };
    }
    intervals.push({
      lo: o,
      hi: c + (s.closesNextDay ? MINUTES_PER_DAY : 0),
      opensAt: s.opensAt,
      closesAt: s.closesAt,
      closesNextDay: s.closesNextDay,
    });
  }

  intervals.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  for (let i = 1; i < intervals.length; i += 1) {
    if (intervals[i]!.lo < intervals[i - 1]!.hi) {
      return {
        ok: false,
        error: "Special-hour sessions cannot overlap each other.",
      };
    }
  }

  // If multi-day range and any session spills past midnight, verify it does not overlap
  // the next day's earliest opening session!
  if (dateCount > 1) {
    const maxEnd = Math.max(...intervals.map((iv) => iv.hi));
    const minStart = intervals[0]!.lo;
    if (maxEnd - MINUTES_PER_DAY > minStart) {
      return {
        ok: false,
        error:
          "Overnight special hours would overlap the next day's opening time across consecutive dates. Adjust closing or opening time.",
      };
    }
  }

  return {
    ok: true,
    data: {
      shopId: input.shopId,
      startDate: input.startDate,
      endDate: input.endDate,
      dateCount,
      isClosed: false,
      reason: cleanReason || null,
      replaceExisting: Boolean(input.replaceExisting),
      sessions: intervals.map((iv) => ({
        opens_at: `${iv.opensAt}:00`,
        closes_at: `${iv.closesAt}:00`,
        closes_next_day: iv.closesNextDay,
      })),
      expectedScheduleUpdatedAt: input.expectedScheduleUpdatedAt ?? null,
      checkConcurrency: Boolean(input.checkConcurrency),
    },
  };
}

export const deleteExceptionDateSchema = z.object({
  shopId: z.string().regex(UUID_REGEX, "Invalid shop ID."),
  targetDate: z
    .string()
    .regex(DATE_ISO_REGEX, "Invalid date format.")
    .refine((d) => parseIsoDateUtcDays(d) !== null, "Invalid calendar date."),
  expectedScheduleUpdatedAt: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  checkConcurrency: z.boolean().default(false),
});

export const weeklySaveEnvelopeSchema = z.object({
  shopId: z.string().regex(UUID_REGEX, "Invalid shop ID."),
  expectedScheduleUpdatedAt: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  checkConcurrency: z.boolean().default(false),
});

export function mapHoursError(err: {
  code?: string;
  message?: string;
}): string {
  const code = err.code ?? "";
  const msg = err.message ?? "";

  if (code === "40001" || msg.toLowerCase().includes("schedule conflict")) {
    return (
      msg ||
      "Another session updated this shop's opening hours first. Refresh and review the latest schedule before saving."
    );
  }
  if (code === "23P01") {
    if (msg.includes("business_hours_no_overlap")) {
      return "Two operating sessions overlap (including across midnight or the week boundary). Adjust the times and try again.";
    }
    if (msg.includes("hours_exceptions_no_overlap")) {
      return "This special schedule overlaps an existing exception (including overnight carryover from an adjacent date).";
    }
    return (
      msg ||
      "A special schedule already exists or overlaps on one of the selected dates."
    );
  }
  if (code === "42501" || msg.toLowerCase().includes("forbidden")) {
    return "You do not have permission to modify opening hours for this shop.";
  }
  if (code === "P0002") {
    return "This shop could not be found.";
  }
  if (code === "23514" || code === "22023") {
    if (msg && msg.length <= 220 && !msg.includes("violates check constraint")) {
      return msg;
    }
    return "Invalid opening-hours entry. Verify all opening, closing, and next-day settings.";
  }
  return "We could not save the schedule right now. Please try again.";
}
