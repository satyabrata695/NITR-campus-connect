"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Moon,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { upsertExceptionRangeAction } from "../hours-actions";
import {
  validateExceptionRangeInput,
  type EditableSession,
} from "../lib/hours-validation";

const REASON_PRESETS = [
  "Holiday closure",
  "Exam-period hours",
  "Festival schedule",
  "Semester vacation hours",
  "Temporary maintenance",
] as const;

export interface SpecialScheduleInitial {
  startDate: string;
  endDate: string;
  isClosed: boolean;
  reason: string;
  sessions: EditableSession[];
  replaceExisting: boolean;
}

interface SpecialScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  defaultDateIso: string;
  scheduleUpdatedAt: string | null;
  initial?: SpecialScheduleInitial | null;
  onSaved: (message: string) => void;
}

export function SpecialScheduleDialog({
  open,
  onOpenChange,
  shopId,
  defaultDateIso,
  scheduleUpdatedAt,
  initial,
  onSaved,
}: SpecialScheduleDialogProps) {
  const router = useRouter();
  const [startDate, setStartDate] = React.useState(defaultDateIso);
  const [endDate, setEndDate] = React.useState(defaultDateIso);
  const [isClosed, setIsClosed] = React.useState(true);
  const [reason, setReason] = React.useState("");
  const [replaceExisting, setReplaceExisting] = React.useState(false);
  const [sessions, setSessions] = React.useState<EditableSession[]>([
    { opensAt: "09:00", closesAt: "18:00", closesNextDay: false, is24Hours: false },
  ]);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [conflict, setConflict] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setStartDate(initial.startDate);
      setEndDate(initial.endDate);
      setIsClosed(initial.isClosed);
      setReason(initial.reason);
      setReplaceExisting(initial.replaceExisting);
      setSessions(
        initial.sessions.length > 0
          ? initial.sessions.map((s) => ({ ...s }))
          : [{ opensAt: "09:00", closesAt: "18:00", closesNextDay: false, is24Hours: false }]
      );
    } else {
      setStartDate(defaultDateIso);
      setEndDate(defaultDateIso);
      setIsClosed(true);
      setReason("");
      setReplaceExisting(false);
      setSessions([
        { opensAt: "09:00", closesAt: "18:00", closesNextDay: false, is24Hours: false },
      ]);
    }
    setError(null);
    setConflict(false);
  }, [open, initial, defaultDateIso]);

  function updateSession(idx: number, patch: Partial<EditableSession>) {
    setSessions((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const next = { ...s, ...patch };
        if (patch.is24Hours) {
          next.opensAt = "00:00";
          next.closesAt = "00:00";
          next.closesNextDay = true;
        } else if (patch.is24Hours === false && s.is24Hours) {
          next.opensAt = "09:00";
          next.closesAt = "21:00";
          next.closesNextDay = false;
        }
        return next;
      })
    );
    setError(null);
  }

  function addSession() {
    if (sessions.length >= 8) return;
    setSessions((prev) => [
      ...prev,
      { opensAt: "16:00", closesAt: "21:00", closesNextDay: false, is24Hours: false },
    ]);
  }

  function removeSession(idx: number) {
    setSessions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const payload = {
      shopId,
      startDate,
      endDate,
      isClosed,
      reason,
      replaceExisting,
      sessions: isClosed ? [] : sessions,
      expectedScheduleUpdatedAt: scheduleUpdatedAt,
      checkConcurrency: true,
    };

    const clientCheck = validateExceptionRangeInput(payload);
    if (!clientCheck.ok) {
      setError(clientCheck.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    setConflict(false);

    try {
      const res = await upsertExceptionRangeAction(payload);
      if (!res.ok) {
        setError(res.error ?? "Could not save special schedule.");
        setConflict(Boolean(res.conflict));
        return;
      }
      router.refresh();
      onSaved(res.message ?? "Special schedule saved.");
      onOpenChange(false);
    } catch {
      setError("Network error while saving special schedule.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              {initial ? "Edit Special Schedule" : "Add Holiday or Special Schedule"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Special schedules override ordinary weekly hours on the selected
            Asia/Kolkata (IST) dates. Supports single-day or multi-day ranges
            (up to 60 days).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
              {conflict && (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      router.refresh();
                      onOpenChange(false);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh latest schedule</span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Date range */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="special-start-date" className="text-sm">
                Start date (IST)
              </Label>
              <Input
                id="special-start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (endDate < val) setEndDate(val);
                  setError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="special-end-date" className="text-sm">
                End date (IST)
              </Label>
              <Input
                id="special-end-date"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setError(null);
                }}
              />
            </div>
          </div>

          {/* Closed whole day switch */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5">
            <div>
              <Label htmlFor="special-closed-switch" className="cursor-pointer text-sm font-medium">
                Closed all day on these dates
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Turn off to enter custom special opening hours (such as exam or
                festival timings).
              </p>
            </div>
            <Switch
              id="special-closed-switch"
              checked={isClosed}
              onCheckedChange={(v) => {
                setIsClosed(v);
                setError(null);
              }}
            />
          </div>

          {/* Custom sessions when open */}
          {!isClosed && (
            <div className="space-y-2.5 rounded-lg border border-border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Special operating sessions
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={sessions.length >= 8}
                  onClick={addSession}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add session</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {sessions.map((session, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-lg border border-border bg-secondary/20 p-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-5">
                        <Label
                          htmlFor={`sp-open-${idx}`}
                          className="text-[11px] text-muted-foreground"
                        >
                          Opens
                        </Label>
                        <Input
                          id={`sp-open-${idx}`}
                          type="time"
                          disabled={session.is24Hours}
                          value={session.opensAt}
                          onChange={(e) =>
                            updateSession(idx, { opensAt: e.target.value })
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <Label
                          htmlFor={`sp-close-${idx}`}
                          className="text-[11px] text-muted-foreground"
                        >
                          Closes
                        </Label>
                        <Input
                          id={`sp-close-${idx}`}
                          type="time"
                          disabled={session.is24Hours}
                          value={session.closesAt}
                          onChange={(e) =>
                            updateSession(idx, { closesAt: e.target.value })
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end">
                        {sessions.length > 1 && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-9 w-9 text-destructive hover:bg-destructive/10"
                            aria-label={`Remove special session ${idx + 1}`}
                            onClick={() => removeSession(idx)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={session.closesNextDay}
                          disabled={session.is24Hours}
                          onChange={(e) =>
                            updateSession(idx, {
                              closesNextDay: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <Moon className="h-3 w-3 text-primary" aria-hidden="true" />
                        <span>Closes next day (overnight)</span>
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={session.is24Hours}
                          onChange={(e) =>
                            updateSession(idx, { is24Hours: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <span>Open 24 hours</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Optional public explanation */}
          <div className="space-y-1.5">
            <Label htmlFor="special-reason" className="text-sm">
              Public explanation (optional)
            </Label>
            <Input
              id="special-reason"
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Extended late-night hours during end-semester exams"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Overwrite toggle */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-secondary/25 p-3 text-xs">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => {
                setReplaceExisting(e.target.checked);
                setError(null);
              }}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="text-foreground">
              Replace any existing special schedule on these exact dates
              <span className="block text-[11px] text-muted-foreground">
                Leave unchecked to prevent accidentally overwriting previously
                configured dates.
              </span>
            </span>
          </label>

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving special schedule..." : "Save special schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
