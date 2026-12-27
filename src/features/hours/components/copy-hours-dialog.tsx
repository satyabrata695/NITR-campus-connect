"use client";

import * as React from "react";
import { AlertTriangle, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getDayName } from "@/features/shops/lib/effective-status";
import {
  countTargetDaysWithExistingSchedule,
  WEEK_DAYS_ORDERED,
  type DayOfWeek,
  type WeeklyScheduleDraft,
} from "../lib/hours-validation";

interface CopyHoursDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: WeeklyScheduleDraft;
  initialSourceDay: DayOfWeek;
  initialTargetDays: DayOfWeek[];
  title: string;
  onConfirmCopy: (sourceDay: DayOfWeek, targetDays: DayOfWeek[]) => void;
}

export function CopyHoursDialog({
  open,
  onOpenChange,
  draft,
  initialSourceDay,
  initialTargetDays,
  title,
  onConfirmCopy,
}: CopyHoursDialogProps) {
  const [sourceDay, setSourceDay] = React.useState<DayOfWeek>(initialSourceDay);
  const [selectedTargets, setSelectedTargets] = React.useState<Set<DayOfWeek>>(
    new Set(initialTargetDays)
  );

  React.useEffect(() => {
    if (!open) return;
    setSourceDay(initialSourceDay);
    setSelectedTargets(
      new Set(initialTargetDays.filter((d) => d !== initialSourceDay))
    );
  }, [open, initialSourceDay, initialTargetDays]);

  const targetList = React.useMemo(
    () =>
      WEEK_DAYS_ORDERED.filter(
        (d) => d !== sourceDay && selectedTargets.has(d)
      ),
    [sourceDay, selectedTargets]
  );

  const overwriteCount = React.useMemo(
    () => countTargetDaysWithExistingSchedule(draft, sourceDay, targetList),
    [draft, sourceDay, targetList]
  );

  function toggleTarget(day: DayOfWeek) {
    setSelectedTargets((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <Copy className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Choose a source day and the days to copy its sessions and status
            into. Changes remain in your draft until you click Save Weekly
            Schedule.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="copy-source-day"
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Copy schedule from
            </label>
            <select
              id="copy-source-day"
              value={sourceDay}
              onChange={(e) => {
                const nextSrc = Number(e.target.value) as DayOfWeek;
                setSourceDay(nextSrc);
                setSelectedTargets((prev) => {
                  const next = new Set(prev);
                  next.delete(nextSrc);
                  return next;
                });
              }}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {WEEK_DAYS_ORDERED.map((d) => (
                <option key={d} value={d}>
                  {getDayName(d)} (
                  {draft[d].mode === "open"
                    ? `${draft[d].sessions.length} session${draft[d].sessions.length === 1 ? "" : "s"}`
                    : draft[d].mode === "closed"
                      ? "Closed"
                      : "Not listed"}
                  )
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Apply to days
            </span>
            <div className="grid grid-cols-2 gap-2">
              {WEEK_DAYS_ORDERED.filter((d) => d !== sourceDay).map((d) => {
                const checked = selectedTargets.has(d);
                const hasExisting = draft[d].mode !== "unlisted";
                return (
                  <label
                    key={d}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-foreground hover:border-primary/40"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTarget(d)}
                        className="h-3.5 w-3.5 accent-primary"
                      />
                      <span>{getDayName(d)}</span>
                    </span>
                    {hasExisting && (
                      <span className="text-[10px] text-muted-foreground">
                        Configured
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          {overwriteCount > 0 && (
            <div
              role="note"
              className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-subtle/40 p-3 text-xs text-foreground"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                This will overwrite existing schedule settings on{" "}
                <strong>
                  {overwriteCount} {overwriteCount === 1 ? "day" : "days"}
                </strong>
                . Confirm to apply to your draft.
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={targetList.length === 0}
            onClick={() => {
              onConfirmCopy(sourceDay, targetList);
              onOpenChange(false);
            }}
          >
            Apply to {targetList.length}{" "}
            {targetList.length === 1 ? "day" : "days"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
