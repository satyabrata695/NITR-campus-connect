import { CalendarClock, Clock } from "lucide-react";
import { OpeningStatusBadge } from "@/components/shared/status-indicators";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  formatCampusDateLabel,
  formatCampusTimestamp,
  formatDbSessionLabel,
  getCampusLocalNow,
  getDayName,
} from "../lib/effective-status";
import type {
  EffectiveShopStatus,
  PublicBusinessHourRow,
  PublicHoursExceptionRow,
} from "../types/public-shop";

// Display Monday (1) -> Sunday (0) in familiar campus order.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

interface PublicShopOperatingHoursProps {
  businessHours: PublicBusinessHourRow[];
  upcomingExceptions: PublicHoursExceptionRow[];
  effectiveStatus: EffectiveShopStatus;
  scheduleUpdatedAt?: string | null;
}

export function PublicShopOperatingHours({
  businessHours,
  upcomingExceptions,
  effectiveStatus,
  scheduleUpdatedAt,
}: PublicShopOperatingHoursProps) {
  const local = getCampusLocalNow();

  const groupedExceptions = Array.from(
    upcomingExceptions.reduce((map, ex) => {
      const list = map.get(ex.exceptionDate) ?? [];
      list.push(ex);
      map.set(ex.exceptionDate, list);
      return map;
    }, new Map<string, PublicHoursExceptionRow[]>())
  );

  return (
    <Card>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
            Opening Hours (IST)
          </CardTitle>
          <OpeningStatusBadge
            status={effectiveStatus.status}
            label={effectiveStatus.label}
          />
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            {effectiveStatus.sourceLabel}. Times are shown in Asia/Kolkata (IST).
          </p>
          {effectiveStatus.nextTransitionLabel ? (
            <p className="font-medium text-foreground">
              {effectiveStatus.nextTransitionLabel}
            </p>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {businessHours.length === 0 ? (
          <p className="rounded-lg bg-muted/60 px-3 py-3 text-xs text-muted-foreground">
            Weekly operating hours have not been published for this shop yet.
            Unlisted hours are marked as unknown rather than closed.
          </p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {WEEK_ORDER.map((dow) => {
              const isToday = dow === local.dayOfWeek;
              const rows = businessHours
                .filter((r) => r.dayOfWeek === dow)
                .sort((a, b) => a.sortOrder - b.sortOrder);
              const note = rows.find((r) => r.note)?.note;

              return (
                <li
                  key={dow}
                  className={cn(
                    "flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between",
                    isToday && "-mx-2.5 rounded-md bg-secondary/50 px-2.5"
                  )}
                >
                  <span
                    className={cn(
                      "font-medium",
                      isToday ? "text-primary" : "text-foreground"
                    )}
                  >
                    {getDayName(dow)}
                    {isToday ? (
                      <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
                        Today
                      </span>
                    ) : null}
                  </span>

                  {rows.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      Not listed
                    </span>
                  ) : rows.some((r) => r.isClosed) ? (
                    <div className="flex flex-col items-start gap-0.5 sm:items-end">
                      <span className="text-xs font-medium text-muted-foreground">
                        Closed
                      </span>
                      {note ? (
                        <span className="text-[11px] text-muted-foreground">
                          {note}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-col items-start gap-0.5 sm:items-end">
                      {rows.map((session) => (
                        <span
                          key={session.id}
                          className="font-mono text-xs text-foreground tabular-nums"
                        >
                          {formatDbSessionLabel(session)}
                        </span>
                      ))}
                      {note ? (
                        <span className="text-[11px] text-muted-foreground">
                          {note}
                        </span>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {groupedExceptions.length > 0 ? (
          <>
            <Separator />
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                Upcoming Special Hours
              </p>
              <ul className="space-y-2 text-xs">
                {groupedExceptions.map(([dateIso, rows]) => {
                  const reason = rows.find((r) => r.reason)?.reason;
                  return (
                    <li
                      key={dateIso}
                      className="rounded-lg border border-border bg-background/80 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-medium text-foreground">
                          {formatCampusDateLabel(dateIso)}
                          {dateIso === local.dateIso ? " (Today)" : ""}
                        </span>
                        {rows.some((r) => r.isClosed) ? (
                          <span className="font-medium text-muted-foreground">
                            Closed
                          </span>
                        ) : (
                          <span className="font-mono text-foreground tabular-nums">
                            {rows.map(formatDbSessionLabel).join(", ")}
                          </span>
                        )}
                      </div>
                      {reason ? (
                        <p className="mt-1 text-muted-foreground">{reason}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : null}

        {scheduleUpdatedAt ? (
          <p className="border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground tabular-nums">
            Schedule updated {formatCampusTimestamp(scheduleUpdatedAt)} IST
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
