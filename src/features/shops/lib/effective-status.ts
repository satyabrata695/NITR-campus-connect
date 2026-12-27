import type {
  EffectiveShopStatus,
  PublicBusinessHourRow,
  PublicHoursExceptionRow,
  PublicLiveStatusRow,
  SchedulePhase,
} from "../types/public-shop";

export const CAMPUS_TIME_ZONE = "Asia/Kolkata";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const SHORT_DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const DAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface CampusLocalNow {
  /** YYYY-MM-DD in Asia/Kolkata */
  dateIso: string;
  /** YYYY-MM-DD for previous local calendar day */
  yesterdayDateIso: string;
  /** 0 = Sunday ... 6 = Saturday */
  dayOfWeek: number;
  /** Previous day of week (0..6) */
  yesterdayDayOfWeek: number;
  /** Seconds since midnight (0..86399) in Asia/Kolkata */
  secondsSinceMidnight: number;
}

export function getCampusLocalNow(instant: Date = new Date()): CampusLocalNow {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAMPUS_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = get("year");
  const month = get("month");
  const day = get("day");
  const weekday = get("weekday");
  const rawHour = Number.parseInt(get("hour"), 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number.parseInt(get("minute"), 10);
  const second = Number.parseInt(get("second"), 10);

  const dateIso = `${year}-${month}-${day}`;
  const dayOfWeek = DAY_MAP[weekday] ?? 0;

  const utcDate = new Date(
    Date.UTC(
      Number.parseInt(year, 10),
      Number.parseInt(month, 10) - 1,
      Number.parseInt(day, 10)
    )
  );
  utcDate.setUTCDate(utcDate.getUTCDate() - 1);
  const yesterdayDateIso = utcDate.toISOString().slice(0, 10);
  const yesterdayDayOfWeek = (dayOfWeek + 6) % 7;

  return {
    dateIso,
    yesterdayDateIso,
    dayOfWeek,
    yesterdayDayOfWeek,
    secondsSinceMidnight: hour * 3600 + minute * 60 + second,
  };
}

export function shiftCampusDateIso(dateIso: string, deltaDays: number): string {
  const [y = "1970", m = "01", d = "01"] = dateIso.split("-");
  const utc = new Date(
    Date.UTC(Number.parseInt(y, 10), Number.parseInt(m, 10) - 1, Number.parseInt(d, 10))
  );
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return utc.toISOString().slice(0, 10);
}

/** Parses PostgreSQL local time ("HH:MM:SS" or "HH:MM") to seconds since midnight. */
export function parseLocalTimeToSeconds(time: string | null): number | null {
  if (!time) return null;
  const parts = time.split(":");
  const h = Number.parseInt(parts[0] ?? "", 10);
  const m = Number.parseInt(parts[1] ?? "0", 10);
  const s = Number.parseInt(parts[2] ?? "0", 10);
  if (Number.isNaN(h) || Number.isNaN(m) || Number.isNaN(s)) return null;
  return h * 3600 + m * 60 + s;
}

export function formatDbTime12h(time: string | null): string {
  if (!time) return "";
  const [rawHour = "0", rawMinute = "00"] = time.split(":");
  const hourNum = Number.parseInt(rawHour, 10);
  if (Number.isNaN(hourNum)) return time;
  const period = hourNum >= 12 ? "PM" : "AM";
  const displayHour = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${String(displayHour).padStart(2, "0")}:${rawMinute.padStart(2, "0")} ${period}`;
}

export function is24HourSession(session: {
  isClosed?: boolean;
  opensAt: string | null;
  closesAt: string | null;
  closesNextDay: boolean;
}): boolean {
  if (session.isClosed || !session.closesNextDay) return false;
  const opens = parseLocalTimeToSeconds(session.opensAt);
  const closes = parseLocalTimeToSeconds(session.closesAt);
  return opens !== null && closes !== null && opens === 0 && closes === 0;
}

export function formatDbSessionLabel(session: {
  isClosed?: boolean;
  opensAt: string | null;
  closesAt: string | null;
  closesNextDay: boolean;
}): string {
  if (session.isClosed) return "Closed";
  if (is24HourSession(session)) return "Open 24 hours";
  if (!session.opensAt || !session.closesAt) return "";
  const base = `${formatDbTime12h(session.opensAt)} – ${formatDbTime12h(session.closesAt)}`;
  return session.closesNextDay ? `${base} (next day)` : base;
}

export function formatCampusTimestamp(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: CAMPUS_TIME_ZONE,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Converts a local Asia/Kolkata (UTC+05:30, no DST) date ("YYYY-MM-DD") and
 * time ("HH:MM" or "HH:MM:SS") into a deterministic UTC ISO timestamp.
 */
export function campusDateTimeToUtcIso(
  dateIso: string,
  timeStr: string | null
): string | null {
  if (!dateIso || !timeStr) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const hh = (timeMatch[1] ?? "00").padStart(2, "0");
  const mm = (timeMatch[2] ?? "00").padStart(2, "0");
  const ss = (timeMatch[3] ?? "00").padStart(2, "0");
  const parsed = new Date(`${dateIso.trim()}T${hh}:${mm}:${ss}+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Formats relative freshness for a manually confirmed status update.
 * Never claims freshness for missing/invalid timestamps.
 */
export function formatRelativeFreshness(
  iso: string | null,
  now: Date = new Date()
): string | null {
  if (!iso) return null;
  const updatedMs = Date.parse(iso);
  if (Number.isNaN(updatedMs)) return null;
  const diffMs = Math.max(0, now.getTime() - updatedMs);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "just now";
  if (diffMins === 1) return "1 minute ago";
  if (diffMins < 60) return `${diffMins} minutes ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours === 1) return "1 hour ago";
  if (diffHours < 24) return `${diffHours} hours ago`;
  const formatted = formatCampusTimestamp(iso);
  return formatted ? `${formatted} IST` : null;
}

export function formatCampusDateLabel(dateIso: string): string {
  const [y = "1970", m = "01", d = "01"] = dateIso.split("-");
  const utc = new Date(
    Date.UTC(Number.parseInt(y, 10), Number.parseInt(m, 10) - 1, Number.parseInt(d, 10))
  );
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(utc);
}

export function getDayName(dayOfWeek: number): string {
  return DAY_NAMES[dayOfWeek] ?? "Unknown";
}

interface SessionShape {
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
  closesNextDay: boolean;
  sortOrder?: number;
}

function summarizeSessions(
  rows: readonly SessionShape[],
  fallbackLabel: string
): string {
  if (rows.length === 0) return fallbackLabel;
  if (rows.some((r) => r.isClosed)) return "Closed today";
  const labels = rows.map(formatDbSessionLabel).filter(Boolean);
  return labels.length > 0 ? labels.join(", ") : fallbackLabel;
}

function isWithinTodaySession(
  session: SessionShape,
  nowSeconds: number
): boolean {
  if (session.isClosed) return false;
  const opens = parseLocalTimeToSeconds(session.opensAt);
  const closes = parseLocalTimeToSeconds(session.closesAt);
  if (opens === null || closes === null) return false;

  if (session.closesNextDay) {
    // Starts today and runs past midnight into tomorrow (includes 00:00 -> 00:00 24h).
    return nowSeconds >= opens;
  }
  return nowSeconds >= opens && nowSeconds < closes;
}

function isWithinYesterdayCarryover(
  session: SessionShape,
  nowSeconds: number
): boolean {
  if (session.isClosed || !session.closesNextDay) return false;
  const closes = parseLocalTimeToSeconds(session.closesAt);
  if (closes === null || closes === 0) return false;
  return nowSeconds < closes;
}

function formatClosingForSession(
  session: SessionShape,
  isCarryover: boolean
): string {
  if (isCarryover) {
    return `Closes at ${formatDbTime12h(session.closesAt)}`;
  }
  if (is24HourSession(session)) {
    return "Open 24 hours today";
  }
  if (session.closesNextDay) {
    return `Closes at ${formatDbTime12h(session.closesAt)} (next day)`;
  }
  return `Closes at ${formatDbTime12h(session.closesAt)}`;
}

function getClosingIsoForSession(
  session: SessionShape,
  local: CampusLocalNow,
  isCarryover: boolean
): string | null {
  if (session.isClosed || !session.closesAt) return null;
  if (isCarryover) {
    return campusDateTimeToUtcIso(local.dateIso, session.closesAt);
  }
  if (session.closesNextDay) {
    const tomorrowIso = shiftCampusDateIso(local.dateIso, 1);
    return campusDateTimeToUtcIso(tomorrowIso, session.closesAt);
  }
  return campusDateTimeToUtcIso(local.dateIso, session.closesAt);
}

function sortSessionsByOpenTime<T extends SessionShape>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const ao = parseLocalTimeToSeconds(a.opensAt) ?? 0;
    const bo = parseLocalTimeToSeconds(b.opensAt) ?? 0;
    if (ao !== bo) return ao - bo;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

function getEffectiveRowsForDate(
  dateIso: string,
  dayOfWeek: number,
  businessHours: readonly PublicBusinessHourRow[],
  exceptions: readonly PublicHoursExceptionRow[]
): SessionShape[] {
  const dayEx = exceptions.filter((e) => e.exceptionDate === dateIso);
  if (dayEx.length > 0) {
    return sortSessionsByOpenTime(dayEx);
  }
  return sortSessionsByOpenTime(
    businessHours.filter((h) => h.dayOfWeek === dayOfWeek)
  );
}

/**
 * Scans up to 14 days ahead in Asia/Kolkata (honoring both special exceptions and
 * regular weekly hours) to determine the next scheduled opening time and UTC ISO instant.
 */
function findNextOpening(
  local: CampusLocalNow,
  todayEffectiveRows: readonly SessionShape[],
  businessHours: readonly PublicBusinessHourRow[],
  exceptions: readonly PublicHoursExceptionRow[],
  isBetweenSessions: boolean
): { label: string; iso: string | null } | null {
  // 1. Check later sessions today
  if (!todayEffectiveRows.some((r) => r.isClosed)) {
    const upcomingToday = sortSessionsByOpenTime(todayEffectiveRows).find((r) => {
      const opens = parseLocalTimeToSeconds(r.opensAt);
      return opens !== null && opens > local.secondsSinceMidnight;
    });
    if (upcomingToday && upcomingToday.opensAt) {
      const verb = isBetweenSessions ? "Reopens" : "Opens";
      return {
        label: `${verb} today at ${formatDbTime12h(upcomingToday.opensAt)}`,
        iso: campusDateTimeToUtcIso(local.dateIso, upcomingToday.opensAt),
      };
    }
  }

  // 2. Scan days +1 .. +14
  for (let offset = 1; offset <= 14; offset += 1) {
    const nextDateIso = shiftCampusDateIso(local.dateIso, offset);
    const nextDow = (local.dayOfWeek + offset) % 7;
    const rows = getEffectiveRowsForDate(
      nextDateIso,
      nextDow,
      businessHours,
      exceptions
    );
    if (rows.length === 0 || rows.some((r) => r.isClosed)) continue;
    const firstOpen = rows.find((r) => !r.isClosed && r.opensAt);
    if (!firstOpen || !firstOpen.opensAt) continue;

    const timeStr = is24HourSession(firstOpen)
      ? "12:00 AM"
      : formatDbTime12h(firstOpen.opensAt);
    const openIso = campusDateTimeToUtcIso(
      nextDateIso,
      is24HourSession(firstOpen) ? "00:00:00" : firstOpen.opensAt
    );
    if (offset === 1) {
      return { label: `Opens tomorrow at ${timeStr}`, iso: openIso };
    }
    if (offset < 7) {
      return {
        label: `Opens ${SHORT_DAY_NAMES[nextDow]} at ${timeStr}`,
        iso: openIso,
      };
    }
    return {
      label: `Opens ${formatCampusDateLabel(nextDateIso)} at ${timeStr}`,
      iso: openIso,
    };
  }

  return null;
}

function detectBetweenSessions(
  todayEffectiveRows: readonly SessionShape[],
  nowSeconds: number
): boolean {
  if (todayEffectiveRows.length < 2 || todayEffectiveRows.some((r) => r.isClosed)) {
    return false;
  }
  const sorted = sortSessionsByOpenTime(todayEffectiveRows);
  const hadEarlierSession = sorted.some((r) => {
    const closes = parseLocalTimeToSeconds(r.closesAt);
    return !r.closesNextDay && closes !== null && closes <= nowSeconds;
  });
  const hasLaterSession = sorted.some((r) => {
    const opens = parseLocalTimeToSeconds(r.opensAt);
    return opens !== null && opens > nowSeconds;
  });
  return hadEarlierSession && hasLaterSession;
}

function buildManualLabel(status: PublicLiveStatusRow["status"]): string {
  switch (status) {
    case "open":
      return "Confirmed open";
    case "closed":
      return "Confirmed closed";
    case "busy":
      return "Busy now";
    case "temporarily_closed":
      return "Temporarily unavailable";
    default:
      return "Status unknown";
  }
}

function buildManualSummaryLine(
  status: PublicLiveStatusRow["status"],
  freshness: string | null,
  message: string | null
): string {
  const freshnessSuffix = freshness ? ` — confirmed ${freshness}` : " — confirmed by shopkeeper";
  switch (status) {
    case "open":
      return `Open now${freshnessSuffix}`;
    case "closed":
      return `Closed${freshnessSuffix}`;
    case "busy":
      return `Busy now${freshnessSuffix}`;
    case "temporarily_closed":
      return message
        ? `Temporarily unavailable — ${message}`
        : `Temporarily unavailable${freshnessSuffix}`;
    default:
      return "Status unknown — opening hours not provided";
  }
}

/**
 * Resolves a shop's effective operational status using the documented Step 7 & Step 23
 * precedence rules in Asia/Kolkata time:
 *
 * 1. Active manual override (`shop_live_status`) wins if status !== "unknown"
 *    and expiry is absent or strictly later than `instant`.
 * 2. Dated exceptions (`shop_hours_exceptions`) for today replace ALL regular
 *    intervals on today's date (including regular overnight carryover).
 *    Yesterday's overnight exception carryover also applies when not replaced.
 * 3. Regular weekly schedule (`shop_business_hours`), including yesterday's
 *    overnight carryover. Missing rows for today return "unknown", never "closed".
 * 4. "busy" is strictly a manual override and is never inferred from hours.
 * 5. Also computes `schedulePhase`, `nextOpeningLabel`, `nextClosingLabel`, and
 *    `nextTransitionLabel` in Asia/Kolkata.
 */
export function resolveEffectiveShopStatus({
  liveStatus,
  businessHours,
  exceptions,
  now = new Date(),
}: {
  liveStatus: PublicLiveStatusRow | null;
  businessHours: readonly PublicBusinessHourRow[];
  exceptions: readonly PublicHoursExceptionRow[];
  now?: Date;
}): EffectiveShopStatus {
  const local = getCampusLocalNow(now);
  const nowMs = now.getTime();

  const todayExceptions = sortSessionsByOpenTime(
    exceptions.filter((e) => e.exceptionDate === local.dateIso)
  );
  const yesterdayExceptions = sortSessionsByOpenTime(
    exceptions.filter((e) => e.exceptionDate === local.yesterdayDateIso)
  );
  const todayRegular = sortSessionsByOpenTime(
    businessHours.filter((h) => h.dayOfWeek === local.dayOfWeek)
  );
  const yesterdayRegular = sortSessionsByOpenTime(
    businessHours.filter((h) => h.dayOfWeek === local.yesterdayDayOfWeek)
  );

  const todayEffectiveRows: SessionShape[] =
    todayExceptions.length > 0 ? todayExceptions : todayRegular;

  const todayHoursSummary =
    todayExceptions.length > 0
      ? `Special hours: ${summarizeSessions(todayExceptions, "Closed today")}`
      : summarizeSessions(todayRegular, "Hours not listed");

  // Compute underlying schedule state (always useful for next opening/closing hints,
  // even when a manual override is active).
  let schedulePhase: SchedulePhase = "unknown";
  let nextOpeningLabel: string | null = null;
  let nextOpeningIso: string | null = null;
  let nextClosingLabel: string | null = null;
  let nextClosingIso: string | null = null;

  if (todayExceptions.length > 0) {
    const closedEx = todayExceptions.find((e) => e.isClosed);
    if (closedEx) {
      schedulePhase = "closed";
      const nextOpen = findNextOpening(
        local,
        todayExceptions,
        businessHours,
        exceptions,
        false
      );
      nextOpeningLabel = nextOpen?.label ?? null;
      nextOpeningIso = nextOpen?.iso ?? null;
    } else {
      const activeTodayEx = todayExceptions.find((e) =>
        isWithinTodaySession(e, local.secondsSinceMidnight)
      );
      const activeYestEx = yesterdayExceptions.find((e) =>
        isWithinYesterdayCarryover(e, local.secondsSinceMidnight)
      );
      if (activeTodayEx || activeYestEx) {
        schedulePhase = "open";
        nextClosingLabel = activeTodayEx
          ? formatClosingForSession(activeTodayEx, false)
          : formatClosingForSession(activeYestEx!, true);
        nextClosingIso = activeTodayEx
          ? getClosingIsoForSession(activeTodayEx, local, false)
          : getClosingIsoForSession(activeYestEx!, local, true);
      } else {
        const between = detectBetweenSessions(
          todayExceptions,
          local.secondsSinceMidnight
        );
        schedulePhase = between ? "between_sessions" : "closed";
        const nextOpen = findNextOpening(
          local,
          todayExceptions,
          businessHours,
          exceptions,
          between
        );
        nextOpeningLabel = nextOpen?.label ?? null;
        nextOpeningIso = nextOpen?.iso ?? null;
      }
    }
  } else {
    const activeYestEx = yesterdayExceptions.find((e) =>
      isWithinYesterdayCarryover(e, local.secondsSinceMidnight)
    );
    const activeYestReg = yesterdayRegular.find((h) =>
      isWithinYesterdayCarryover(h, local.secondsSinceMidnight)
    );
    const activeTodayReg = todayRegular.find((h) =>
      isWithinTodaySession(h, local.secondsSinceMidnight)
    );

    if (activeYestEx) {
      schedulePhase = "open";
      nextClosingLabel = formatClosingForSession(activeYestEx, true);
      nextClosingIso = getClosingIsoForSession(activeYestEx, local, true);
    } else if (activeYestReg) {
      schedulePhase = "open";
      nextClosingLabel = formatClosingForSession(activeYestReg, true);
      nextClosingIso = getClosingIsoForSession(activeYestReg, local, true);
    } else if (todayRegular.length === 0) {
      schedulePhase = "unknown";
      const nextOpen = findNextOpening(
        local,
        [],
        businessHours,
        exceptions,
        false
      );
      nextOpeningLabel = nextOpen?.label ?? null;
      nextOpeningIso = nextOpen?.iso ?? null;
    } else if (todayRegular.some((h) => h.isClosed)) {
      schedulePhase = "closed";
      const nextOpen = findNextOpening(
        local,
        todayRegular,
        businessHours,
        exceptions,
        false
      );
      nextOpeningLabel = nextOpen?.label ?? null;
      nextOpeningIso = nextOpen?.iso ?? null;
    } else if (activeTodayReg) {
      schedulePhase = "open";
      nextClosingLabel = formatClosingForSession(activeTodayReg, false);
      nextClosingIso = getClosingIsoForSession(activeTodayReg, local, false);
    } else {
      const between = detectBetweenSessions(
        todayRegular,
        local.secondsSinceMidnight
      );
      schedulePhase = between ? "between_sessions" : "closed";
      const nextOpen = findNextOpening(
        local,
        todayRegular,
        businessHours,
        exceptions,
        between
      );
      nextOpeningLabel = nextOpen?.label ?? null;
      nextOpeningIso = nextOpen?.iso ?? null;
    }
  }

  const nextTransitionLabel =
    schedulePhase === "open" ? nextClosingLabel : nextOpeningLabel;
  const nextTransitionIso =
    schedulePhase === "open" ? nextClosingIso : nextOpeningIso;

  // 1. Active manual override
  if (liveStatus && liveStatus.status !== "unknown") {
    const expiresMs = liveStatus.expiresAt
      ? Date.parse(liveStatus.expiresAt)
      : null;
    const isActive =
      expiresMs === null || (!Number.isNaN(expiresMs) && expiresMs > nowMs);

    if (isActive) {
      const freshnessLabel = formatRelativeFreshness(liveStatus.updatedAt, now);
      return {
        status: liveStatus.status,
        label: buildManualLabel(liveStatus.status),
        sourceLabel: freshnessLabel
          ? `Confirmed ${freshnessLabel}`
          : "Confirmed by shop update",
        source: "manual",
        isConfirmed: true,
        message: liveStatus.statusMessage,
        updatedAt: liveStatus.updatedAt,
        expiresAt: liveStatus.expiresAt,
        todayHoursSummary,
        schedulePhase,
        nextOpeningLabel,
        nextClosingLabel,
        nextTransitionLabel,
        nextTransitionIso,
        freshnessLabel,
        statusSummaryLine: buildManualSummaryLine(
          liveStatus.status,
          freshnessLabel,
          liveStatus.statusMessage
        ),
      };
    }
  }

  // 2. Dated exception rules (today's exception replaces all regular intervals)
  if (todayExceptions.length > 0) {
    const closedException = todayExceptions.find((e) => e.isClosed);
    if (closedException) {
      return {
        status: "closed",
        label: "Closed today (special hours)",
        sourceLabel: "Special-date exception",
        source: "exception",
        isConfirmed: false,
        message: closedException.reason,
        updatedAt: null,
        expiresAt: null,
        todayHoursSummary,
        schedulePhase,
        nextOpeningLabel,
        nextClosingLabel,
        nextTransitionLabel,
        nextTransitionIso,
        freshnessLabel: null,
        statusSummaryLine: closedException.reason
          ? `Closed today (special schedule) — ${closedException.reason}`
          : "Closed today per special schedule",
      };
    }

    if (schedulePhase === "open") {
      return {
        status: "open",
        label: "Expected open",
        sourceLabel: "Based on special hours today",
        source: "exception",
        isConfirmed: false,
        message: todayExceptions.find((e) => e.reason)?.reason ?? null,
        updatedAt: null,
        expiresAt: null,
        todayHoursSummary,
        schedulePhase,
        nextOpeningLabel,
        nextClosingLabel,
        nextTransitionLabel,
        nextTransitionIso,
        freshnessLabel: null,
        statusSummaryLine: "Scheduled to be open (special hours today)",
      };
    }

    return {
      status: "closed",
      label: "Expected closed",
      sourceLabel:
        schedulePhase === "between_sessions"
          ? "Between special-hours sessions"
          : "Outside special hours today",
      source: "exception",
      isConfirmed: false,
      message: todayExceptions.find((e) => e.reason)?.reason ?? null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine:
        schedulePhase === "between_sessions"
          ? "Scheduled closed — between special-hours sessions"
          : "Scheduled to be closed (special hours today)",
    };
  }

  // Also honor overnight carryover from yesterday's exception when today has no exception.
  if (
    yesterdayExceptions.some((e) =>
      isWithinYesterdayCarryover(e, local.secondsSinceMidnight)
    )
  ) {
    return {
      status: "open",
      label: "Expected open",
      sourceLabel: "Based on previous day's special hours",
      source: "exception",
      isConfirmed: false,
      message:
        yesterdayExceptions.find((e) => e.closesNextDay && e.reason)?.reason ??
        null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine: "Scheduled to be open (overnight special hours)",
    };
  }

  // 3. Regular weekly schedule + yesterday's overnight carryover
  if (
    yesterdayRegular.some((h) =>
      isWithinYesterdayCarryover(h, local.secondsSinceMidnight)
    )
  ) {
    return {
      status: "open",
      label: "Expected open",
      sourceLabel: "Based on overnight schedule",
      source: "schedule",
      isConfirmed: false,
      message: null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine: "Scheduled to be open (overnight hours)",
    };
  }

  if (todayEffectiveRows.length === 0) {
    return {
      status: "unknown",
      label: "Hours unknown",
      sourceLabel: "No published hours for today",
      source: "unknown",
      isConfirmed: false,
      message: null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine: "Status unknown — opening hours not provided",
    };
  }

  if (todayRegular.some((h) => h.isClosed)) {
    return {
      status: "closed",
      label: "Expected closed",
      sourceLabel: "Closed today per schedule",
      source: "schedule",
      isConfirmed: false,
      message: todayRegular.find((h) => h.note)?.note ?? null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine: "Scheduled closed today",
    };
  }

  if (schedulePhase === "open") {
    return {
      status: "open",
      label: "Expected open",
      sourceLabel: "Based on published hours",
      source: "schedule",
      isConfirmed: false,
      message: null,
      updatedAt: null,
      expiresAt: null,
      todayHoursSummary,
      schedulePhase,
      nextOpeningLabel,
      nextClosingLabel,
      nextTransitionLabel,
      nextTransitionIso,
      freshnessLabel: null,
      statusSummaryLine: "Scheduled to be open",
    };
  }

  return {
    status: "closed",
    label: "Expected closed",
    sourceLabel:
      schedulePhase === "between_sessions"
        ? "Between operating sessions"
        : "Outside published hours",
    source: "schedule",
    isConfirmed: false,
    message: null,
    updatedAt: null,
    expiresAt: null,
    todayHoursSummary,
    schedulePhase,
    nextOpeningLabel,
    nextClosingLabel,
    nextTransitionLabel,
    nextTransitionIso,
    freshnessLabel: null,
    statusSummaryLine:
      schedulePhase === "between_sessions"
        ? "Scheduled closed — between operating sessions"
        : "Scheduled to be closed",
  };
}
