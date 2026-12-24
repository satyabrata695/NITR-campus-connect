import type {
  DayOfWeek,
  OperatingDaySchedule,
  OperatingSession,
} from "../types/shop";

const DAY_INDEX_MAP: Record<number, DayOfWeek> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday",
};

export function getTodayDayOfWeek(): DayOfWeek {
  return DAY_INDEX_MAP[new Date().getDay()] ?? "monday";
}

export function formatTime12h(time24: string): string {
  const [rawHour = "0", rawMinute = "00"] = time24.split(":");
  const hourNum = Number.parseInt(rawHour, 10);
  const minute = rawMinute.padStart(2, "0");

  if (Number.isNaN(hourNum)) return time24;

  const period = hourNum >= 12 ? "PM" : "AM";
  const displayHour = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${String(displayHour).padStart(2, "0")}:${minute} ${period}`;
}

export function formatSessionLabel(session: OperatingSession): string {
  const base = `${formatTime12h(session.open)} – ${formatTime12h(session.close)}`;
  return session.isOvernight ? `${base} (next day)` : base;
}

export function buildStandardWeek(
  weekdaySessions: OperatingSession[],
  weekendOptions?: {
    saturday?: OperatingSession[] | "closed";
    sunday?: OperatingSession[] | "closed";
  }
): OperatingDaySchedule[] {
  const sat = weekendOptions?.saturday ?? weekdaySessions;
  const sun = weekendOptions?.sunday ?? weekdaySessions;

  return [
    { day: "monday", label: "Monday", isClosed: false, sessions: weekdaySessions },
    { day: "tuesday", label: "Tuesday", isClosed: false, sessions: weekdaySessions },
    { day: "wednesday", label: "Wednesday", isClosed: false, sessions: weekdaySessions },
    { day: "thursday", label: "Thursday", isClosed: false, sessions: weekdaySessions },
    { day: "friday", label: "Friday", isClosed: false, sessions: weekdaySessions },
    {
      day: "saturday",
      label: "Saturday",
      isClosed: sat === "closed",
      sessions: sat === "closed" ? [] : sat,
    },
    {
      day: "sunday",
      label: "Sunday",
      isClosed: sun === "closed",
      sessions: sun === "closed" ? [] : sun,
    },
  ];
}
