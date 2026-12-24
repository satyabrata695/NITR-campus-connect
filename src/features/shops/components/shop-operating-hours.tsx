import { Clock } from "lucide-react";
import { OpeningStatusBadge } from "@/components/shared/status-indicators";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  formatSessionLabel,
  getTodayDayOfWeek,
} from "../lib/operating-hours";
import type { OperatingDaySchedule, ShopAvailability } from "../types/shop";

interface ShopOperatingHoursProps {
  schedule: OperatingDaySchedule[];
  availability: ShopAvailability;
}

export function ShopOperatingHours({
  schedule,
  availability,
}: ShopOperatingHoursProps) {
  const today = getTodayDayOfWeek();

  return (
    <Card>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
            Opening Hours
          </CardTitle>
          <OpeningStatusBadge status={availability} />
        </div>
        <p className="text-xs text-muted-foreground">
          Illustrative weekly schedule (sample data, not verified live hours).
        </p>
      </CardHeader>

      <CardContent>
        <ul className="divide-y divide-border text-sm">
          {schedule.map((entry) => {
            const isToday = entry.day === today;
            return (
              <li
                key={entry.day}
                className={cn(
                  "flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between",
                  isToday && "rounded-md bg-secondary/50 px-2.5 -mx-2.5"
                )}
              >
                <span
                  className={cn(
                    "font-medium",
                    isToday ? "text-primary" : "text-foreground"
                  )}
                >
                  {entry.label}
                  {isToday ? (
                    <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
                      Today
                    </span>
                  ) : null}
                </span>

                {entry.isClosed || entry.sessions.length === 0 ? (
                  <span className="text-xs font-medium text-muted-foreground">
                    Closed
                  </span>
                ) : (
                  <div className="flex flex-col items-start gap-0.5 sm:items-end">
                    {entry.sessions.map((session, idx) => (
                      <span
                        key={`${entry.day}-${idx}`}
                        className="font-mono text-xs text-foreground tabular-nums"
                      >
                        {formatSessionLabel(session)}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
