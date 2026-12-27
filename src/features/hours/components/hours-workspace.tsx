"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { OpeningStatusBadge } from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicShopOperatingHours } from "@/features/shops/components/public-shop-operating-hours";
import {
  formatCampusDateLabel,
  formatCampusTimestamp,
  formatDbSessionLabel,
  getDayName,
  is24HourSession,
  resolveEffectiveShopStatus,
} from "@/features/shops/lib/effective-status";
import type {
  PublicBusinessHourRow,
  PublicHoursExceptionRow,
} from "@/features/shops/types/public-shop";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import {
  deleteExceptionDateAction,
  saveWeeklyHoursAction,
} from "../hours-actions";
import {
  buildWeeklyDraftFromRows,
  copyScheduleToDays,
  formatNextDayShort,
  normalizeTimeHHMM,
  validateWeeklyScheduleDraft,
  WEEK_DAYS_ORDERED,
  WEEKDAY_NUMS,
  type DayOfWeek,
  type EditableSession,
  type WeeklyDayMode,
  type WeeklyScheduleDraft,
} from "../lib/hours-validation";
import type { HoursWorkspaceData } from "../lib/hours-server";
import { CopyHoursDialog } from "./copy-hours-dialog";
import {
  SpecialScheduleDialog,
  type SpecialScheduleInitial,
} from "./special-schedule-dialog";

interface HoursWorkspaceProps {
  data: HoursWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

export function HoursWorkspace({ data, actorMode }: HoursWorkspaceProps) {
  const router = useRouter();
  const initialDraft = React.useMemo(
    () => buildWeeklyDraftFromRows(data.businessHours),
    [data.businessHours]
  );

  const [draft, setDraft] = React.useState<WeeklyScheduleDraft>(initialDraft);
  const [savingWeekly, setSavingWeekly] = React.useState(false);
  const [weeklyError, setWeeklyError] = React.useState<string | null>(null);
  const [weeklyConflict, setWeeklyConflict] = React.useState(false);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);
  const [showPublicPreview, setShowPublicPreview] = React.useState(false);

  const [copyDialogConfig, setCopyDialogConfig] = React.useState<{
    open: boolean;
    sourceDay: DayOfWeek;
    targetDays: DayOfWeek[];
    title: string;
  }>({
    open: false,
    sourceDay: 1,
    targetDays: [2, 3, 4, 5],
    title: "Copy Schedule",
  });

  const [specialDialogOpen, setSpecialDialogOpen] = React.useState(false);
  const [specialDialogInitial, setSpecialDialogInitial] =
    React.useState<SpecialScheduleInitial | null>(null);
  const [deletingDate, setDeletingDate] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDraft(initialDraft);
  }, [initialDraft]);

  const isDirty = React.useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initialDraft),
    [draft, initialDraft]
  );

  const validationResult = React.useMemo(
    () => validateWeeklyScheduleDraft(draft),
    [draft]
  );

  // Live preview of PublicShopOperatingHours using the current draft!
  const previewBusinessHours = React.useMemo<PublicBusinessHourRow[]>(() => {
    if (!validationResult.ok) return data.businessHours;
    return validationResult.entries.map((e, idx) => ({
      id: `preview-${e.day_of_week}-${idx}`,
      dayOfWeek: e.day_of_week,
      isClosed: e.is_closed,
      opensAt: e.opens_at,
      closesAt: e.closes_at,
      closesNextDay: e.closes_next_day,
      sortOrder: e.sort_order,
      note: e.note,
    }));
  }, [validationResult, data.businessHours]);

  const previewEffectiveStatus = React.useMemo(
    () =>
      resolveEffectiveShopStatus({
        liveStatus: data.liveStatus,
        businessHours: previewBusinessHours,
        exceptions: data.exceptions,
      }),
    [data.liveStatus, previewBusinessHours, data.exceptions]
  );

  const groupedExceptions = React.useMemo(() => {
    const map = new Map<string, PublicHoursExceptionRow[]>();
    for (const ex of data.exceptions) {
      const list = map.get(ex.exceptionDate) ?? [];
      list.push(ex);
      map.set(ex.exceptionDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [data.exceptions]);

  const upcomingExceptionCount = React.useMemo(
    () =>
      groupedExceptions.filter(([dateIso]) => dateIso >= data.campusTodayIso)
        .length,
    [groupedExceptions, data.campusTodayIso]
  );

  const weekSummary = React.useMemo(() => {
    let openDays = 0;
    let closedDays = 0;
    let unlistedDays = 0;
    for (const d of WEEK_DAYS_ORDERED) {
      if (draft[d].mode === "open") openDays += 1;
      else if (draft[d].mode === "closed") closedDays += 1;
      else unlistedDays += 1;
    }
    return { openDays, closedDays, unlistedDays };
  }, [draft]);

  const pubMeta = getShopPublicationMeta(
    data.shop.publicationStatus,
    data.shop.verificationStatus
  );
  const isShopArchived = data.shop.publicationStatus === "archived";

  function setDayMode(dow: DayOfWeek, mode: WeeklyDayMode) {
    setDraft((prev) => {
      const cur = prev[dow];
      const nextSessions =
        mode === "open"
          ? cur.sessions.length > 0
            ? cur.sessions
            : [
                {
                  opensAt: "09:00",
                  closesAt: "21:00",
                  closesNextDay: false,
                  is24Hours: false,
                },
              ]
          : [];
      return {
        ...prev,
        [dow]: {
          ...cur,
          mode,
          sessions: nextSessions,
        },
      };
    });
    setWeeklyError(null);
  }

  function updateSession(
    dow: DayOfWeek,
    idx: number,
    patch: Partial<EditableSession>
  ) {
    setDraft((prev) => {
      const cur = prev[dow];
      const sessions = cur.sessions.map((s, i) => {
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
      });
      return { ...prev, [dow]: { ...cur, sessions } };
    });
    setWeeklyError(null);
  }

  function addSession(dow: DayOfWeek) {
    setDraft((prev) => {
      const cur = prev[dow];
      if (cur.sessions.length >= 8) return prev;
      return {
        ...prev,
        [dow]: {
          ...cur,
          mode: "open",
          sessions: [
            ...cur.sessions,
            {
              opensAt: cur.sessions.length === 0 ? "09:00" : "16:30",
              closesAt: cur.sessions.length === 0 ? "14:00" : "21:30",
              closesNextDay: false,
              is24Hours: false,
            },
          ],
        },
      };
    });
    setWeeklyError(null);
  }

  function removeSession(dow: DayOfWeek, idx: number) {
    setDraft((prev) => {
      const cur = prev[dow];
      const nextSessions = cur.sessions.filter((_, i) => i !== idx);
      return {
        ...prev,
        [dow]: {
          ...cur,
          mode: nextSessions.length === 0 ? "unlisted" : cur.mode,
          sessions: nextSessions,
        },
      };
    });
    setWeeklyError(null);
  }

  function setDayNote(dow: DayOfWeek, note: string) {
    setDraft((prev) => ({
      ...prev,
      [dow]: { ...prev[dow], note },
    }));
  }

  async function handleSaveWeekly() {
    if (savingWeekly || isShopArchived) return;
    if (!validationResult.ok) {
      setWeeklyError(validationResult.error);
      return;
    }

    setSavingWeekly(true);
    setWeeklyError(null);
    setWeeklyConflict(false);
    setBannerMessage(null);

    try {
      const res = await saveWeeklyHoursAction({
        shopId: data.shop.id,
        draft,
        expectedScheduleUpdatedAt: data.shop.scheduleUpdatedAt,
        checkConcurrency: true,
      });

      if (!res.ok) {
        setWeeklyError(res.error ?? "Could not save weekly schedule.");
        setWeeklyConflict(Boolean(res.conflict));
        return;
      }

      setBannerMessage(res.message ?? "Weekly opening hours saved.");
      router.refresh();
    } catch {
      setWeeklyError("Network error while saving weekly opening hours.");
    } finally {
      setSavingWeekly(false);
    }
  }

  function handleResetDraft() {
    if (!isDirty) return;
    const ok = window.confirm("Discard unsaved weekly schedule changes?");
    if (!ok) return;
    setDraft(initialDraft);
    setWeeklyError(null);
    setWeeklyConflict(false);
  }

  async function handleDeleteException(dateIso: string) {
    if (deletingDate || isShopArchived) return;
    const confirmed = window.confirm(
      `Remove the special schedule for ${formatCampusDateLabel(dateIso)} (${dateIso})? Regular weekly hours will apply again.`
    );
    if (!confirmed) return;

    setDeletingDate(dateIso);
    setWeeklyError(null);
    setBannerMessage(null);
    try {
      const res = await deleteExceptionDateAction({
        shopId: data.shop.id,
        targetDate: dateIso,
        expectedScheduleUpdatedAt: data.shop.scheduleUpdatedAt,
        checkConcurrency: true,
      });
      if (!res.ok) {
        setWeeklyError(res.error ?? "Could not remove special schedule.");
        setWeeklyConflict(Boolean(res.conflict));
        return;
      }
      setBannerMessage(res.message ?? "Special schedule removed.");
      router.refresh();
    } catch {
      setWeeklyError("Network error while removing special schedule.");
    } finally {
      setDeletingDate(null);
    }
  }

  function openEditException(dateIso: string, rows: PublicHoursExceptionRow[]) {
    const closed = rows.some((r) => r.isClosed);
    const reason = rows.find((r) => r.reason)?.reason ?? "";
    setSpecialDialogInitial({
      startDate: dateIso,
      endDate: dateIso,
      isClosed: closed,
      reason,
      replaceExisting: true,
      sessions: closed
        ? []
        : rows.map((r) => {
            const is24 = is24HourSession(r);
            return {
              opensAt: is24 ? "00:00" : normalizeTimeHHMM(r.opensAt),
              closesAt: is24 ? "00:00" : normalizeTimeHHMM(r.closesAt),
              closesNextDay: is24 ? true : r.closesNextDay,
              is24Hours: is24,
            };
          }),
    });
    setSpecialDialogOpen(true);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Top header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pubMeta.publicationVariant}>
              {pubMeta.publicationLabel}
            </Badge>
            <Badge variant={pubMeta.verificationVariant}>
              {pubMeta.verificationLabel}
            </Badge>
            <Badge variant="outline">Asia/Kolkata (IST)</Badge>
            {actorMode === "admin" && (
              <Badge variant="outline">Administrator schedule view</Badge>
            )}
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Opening Hours &amp; Special Schedules
          </h1>
          <p className="text-sm text-muted-foreground">
            {data.shop.name} — Configure weekly hours, lunch breaks, overnight
            sessions, 24-hour schedules, and dated holiday or exam overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowPublicPreview((v) => !v)}
          >
            {showPublicPreview ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {showPublicPreview
                ? "Hide schedule preview"
                : "Public schedule preview"}
            </span>
          </Button>
          {!isShopArchived && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setSpecialDialogInitial(null);
                setSpecialDialogOpen(true);
              }}
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>Add special schedule</span>
            </Button>
          )}
        </div>
      </div>

      {/* Archived shop notice */}
      {isShopArchived && (
        <div
          role="note"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          This shop is currently archived. Opening hours and special schedules
          cannot be modified until an administrator restores the shop to draft.
        </div>
      )}

      {/* Feedback banner */}
      {bannerMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-status-open-border bg-status-open-bg px-4 py-3 text-sm text-status-open"
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{bannerMessage}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setBannerMessage(null)}
            className="cursor-pointer rounded-md p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 Practical Summary Cards */}
      <section
        aria-label="Opening hours summary"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Today ({getDayName(data.campusDayOfWeek)})
            </CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <OpeningStatusBadge
                status={previewEffectiveStatus.status}
                label={previewEffectiveStatus.label}
              />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            <p className="font-mono text-foreground">
              {previewEffectiveStatus.todayHoursSummary}
            </p>
            <p>{previewEffectiveStatus.sourceLabel}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Next scheduled transition
            </CardDescription>
            <CardTitle className="font-heading text-base font-semibold">
              {previewEffectiveStatus.nextTransitionLabel ??
                "No upcoming hours listed"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {previewEffectiveStatus.isConfirmed
              ? "Active manual live override takes display priority."
              : "Derived strictly from schedule (live override launches in Step 24)."}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Weekly schedule coverage
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {weekSummary.openDays} / 7
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {weekSummary.openDays} open · {weekSummary.closedDays} closed ·{" "}
            {weekSummary.unlistedDays} unlisted
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Special dates &amp; last update
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-primary">
              {upcomingExceptionCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.shop.scheduleUpdatedAt
              ? `Updated ${formatCampusTimestamp(data.shop.scheduleUpdatedAt)} IST`
              : "Schedule update not recorded yet"}
          </CardContent>
        </Card>
      </section>

      {/* Optional inline Public Schedule Preview */}
      {showPublicPreview && (
        <Card className="border-primary/25 bg-secondary/20">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="font-heading text-base">
                  Public Schedule Preview
                </CardTitle>
                <CardDescription className="text-xs">
                  Live preview of how students see your weekly hours, today
                  highlight, next transition, and upcoming special dates in IST.
                  {isDirty ? " Reflecting unsaved weekly edits." : ""}
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowPublicPreview(false)}
              >
                Close preview
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-w-lg">
              <PublicShopOperatingHours
                businessHours={previewBusinessHours}
                upcomingExceptions={data.exceptions.filter(
                  (e) => e.exceptionDate >= data.campusTodayIso
                )}
                effectiveStatus={previewEffectiveStatus}
                scheduleUpdatedAt={data.shop.scheduleUpdatedAt}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Weekly Opening Hours Editor */}
      <Card>
        <CardHeader className="space-y-3 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Weekly Operating Schedule</span>
                {isDirty && (
                  <Badge variant="warning" className="text-[10px]">
                    Unsaved changes
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                Unlisted days appear as &ldquo;Hours unknown&rdquo; rather than
                closed. Overnight sessions automatically carry past midnight
                into the following day.
              </CardDescription>
            </div>

            {!isShopArchived && (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() =>
                    setCopyDialogConfig({
                      open: true,
                      sourceDay: 1,
                      targetDays: WEEKDAY_NUMS.filter((d) => d !== 1),
                      title: "Copy Monday to Weekdays (Tue–Fri)",
                    })
                  }
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Mon → Weekdays</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() =>
                    setCopyDialogConfig({
                      open: true,
                      sourceDay: 1,
                      targetDays: WEEK_DAYS_ORDERED.filter((d) => d !== 1),
                      title: "Apply Identical Hours to All 7 Days",
                    })
                  }
                >
                  <span>Apply to all 7 days</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() =>
                    setCopyDialogConfig({
                      open: true,
                      sourceDay: 1,
                      targetDays: [],
                      title: "Copy Hours to Selected Days",
                    })
                  }
                >
                  <span>Copy to selected…</span>
                </Button>
              </div>
            )}
          </div>

          {/* Error or validation alert */}
          {(weeklyError || (!validationResult.ok && isDirty)) && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {weeklyError ??
                    (!validationResult.ok ? validationResult.error : "")}
                </span>
              </div>
              {weeklyConflict && (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      setWeeklyConflict(false);
                      setWeeklyError(null);
                      router.refresh();
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh latest schedule</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {WEEK_DAYS_ORDERED.map((dow) => {
            const day = draft[dow];
            const isToday = dow === data.campusDayOfWeek;
            const nextDayName = formatNextDayShort(dow);

            return (
              <div
                key={dow}
                className={`rounded-xl border p-3.5 transition-colors ${
                  isToday
                    ? "border-primary/45 bg-secondary/35"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-heading text-sm font-bold text-foreground">
                      {getDayName(dow)}
                    </span>
                    {isToday && (
                      <Badge variant="default" className="px-2 py-0 text-[10px]">
                        Today
                      </Badge>
                    )}
                  </div>

                  {/* Mode selector */}
                  <div
                    role="group"
                    aria-label={`${getDayName(dow)} schedule status`}
                    className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs"
                  >
                    {(
                      [
                        { id: "open", label: "Open" },
                        { id: "closed", label: "Closed" },
                        { id: "unlisted", label: "Not listed" },
                      ] as const
                    ).map((opt) => {
                      const active = day.mode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isShopArchived}
                          onClick={() => setDayMode(dow, opt.id)}
                          className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                            active
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {day.mode === "open" && (
                  <div className="mt-3 space-y-2.5">
                    {day.sessions.map((session, idx) => (
                      <div
                        key={idx}
                        className="space-y-2 rounded-lg border border-border/80 bg-background/80 p-3"
                      >
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12 sm:items-end">
                          <div className="sm:col-span-4">
                            <Label
                              htmlFor={`day-${dow}-s-${idx}-open`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Session {idx + 1} opens
                            </Label>
                            <Input
                              id={`day-${dow}-s-${idx}-open`}
                              type="time"
                              disabled={isShopArchived || session.is24Hours}
                              value={session.opensAt}
                              onChange={(e) =>
                                updateSession(dow, idx, {
                                  opensAt: e.target.value,
                                })
                              }
                              className="h-9 font-mono text-xs"
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <Label
                              htmlFor={`day-${dow}-s-${idx}-close`}
                              className="text-[11px] text-muted-foreground"
                            >
                              Closes
                              {session.closesNextDay && !session.is24Hours
                                ? ` (${nextDayName})`
                                : ""}
                            </Label>
                            <Input
                              id={`day-${dow}-s-${idx}-close`}
                              type="time"
                              disabled={isShopArchived || session.is24Hours}
                              value={session.closesAt}
                              onChange={(e) =>
                                updateSession(dow, idx, {
                                  closesAt: e.target.value,
                                })
                              }
                              className="h-9 font-mono text-xs"
                            />
                          </div>

                          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-4 sm:justify-end">
                            {session.is24Hours ? (
                              <Badge variant="secondary" className="text-[11px]">
                                Open 24 hours
                              </Badge>
                            ) : session.closesNextDay ? (
                              <Badge variant="info" className="text-[11px]">
                                Next day ({nextDayName})
                              </Badge>
                            ) : null}

                            {!isShopArchived && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-9 w-9 text-destructive hover:bg-destructive/10"
                                aria-label={`Remove ${getDayName(dow)} session ${idx + 1}`}
                                onClick={() => removeSession(dow, idx)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-foreground">
                            <input
                              type="checkbox"
                              disabled={isShopArchived || session.is24Hours}
                              checked={session.closesNextDay}
                              onChange={(e) =>
                                updateSession(dow, idx, {
                                  closesNextDay: e.target.checked,
                                })
                              }
                              className="h-3.5 w-3.5 accent-primary"
                            />
                            <Moon
                              className="h-3 w-3 text-primary"
                              aria-hidden="true"
                            />
                            <span>Closes next day ({nextDayName})</span>
                          </label>

                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-foreground">
                            <input
                              type="checkbox"
                              disabled={isShopArchived}
                              checked={session.is24Hours}
                              onChange={(e) =>
                                updateSession(dow, idx, {
                                  is24Hours: e.target.checked,
                                })
                              }
                              className="h-3.5 w-3.5 accent-primary"
                            />
                            <span>Open 24 hours</span>
                          </label>
                        </div>
                      </div>
                    ))}

                    <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                      {!isShopArchived && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 w-fit text-xs"
                          disabled={day.sessions.length >= 8}
                          onClick={() => addSession(dow)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Add another session (e.g. after lunch break)</span>
                        </Button>
                      )}

                      <Input
                        type="text"
                        maxLength={160}
                        disabled={isShopArchived}
                        value={day.note}
                        onChange={(e) => setDayNote(dow, e.target.value)}
                        placeholder="Optional day note (e.g. Lunch break 2–4 PM)"
                        aria-label={`${getDayName(dow)} optional schedule note`}
                        className="h-8 text-xs sm:max-w-xs"
                      />
                    </div>
                  </div>
                )}

                {day.mode === "closed" && (
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">
                      Marked closed all day. Previous night&apos;s overnight
                      sessions must not carry over into a confirmed closed day.
                    </p>
                    <Input
                      type="text"
                      maxLength={160}
                      disabled={isShopArchived}
                      value={day.note}
                      onChange={(e) => setDayNote(dow, e.target.value)}
                      placeholder="Optional note (e.g. Weekly off)"
                      aria-label={`${getDayName(dow)} closed note`}
                      className="h-8 text-xs sm:max-w-xs"
                    />
                  </div>
                )}

                {day.mode === "unlisted" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No regular schedule listed for {getDayName(dow)} — students
                    will see &ldquo;Hours unknown&rdquo; rather than closed.
                  </p>
                )}
              </div>
            );
          })}

          {/* Save & Reset footer */}
          {!isShopArchived && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">
                Weekly schedule saves atomically in PostgreSQL with overlap and
                concurrency protection.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isDirty || savingWeekly}
                  onClick={handleResetDraft}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Reset changes</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isDirty || !validationResult.ok || savingWeekly}
                  onClick={handleSaveWeekly}
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {savingWeekly ? "Saving schedule..." : "Save weekly schedule"}
                  </span>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Holidays & Special Schedules Section */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <CalendarClock
                  className="h-5 w-5 text-accent"
                  aria-hidden="true"
                />
                <span>Holidays &amp; Special Schedules</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Date-specific closures or custom hours (holidays, exam weeks,
                festivals, vacations). Special schedules override regular weekly
                hours for those exact IST dates.
              </CardDescription>
            </div>
            {!isShopArchived && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSpecialDialogInitial(null);
                  setSpecialDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add holiday / special hours</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent>
          {groupedExceptions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-secondary/20 px-4 py-8 text-center">
              <p className="text-sm font-medium text-foreground">
                No upcoming holidays or special schedules configured
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add full-day holiday closures, exam-week timings, or multi-day
                vacation overrides whenever your shop deviates from its weekly
                hours.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border">
              {groupedExceptions.map(([dateIso, rows]) => {
                const isToday = dateIso === data.campusTodayIso;
                const isPast = dateIso < data.campusTodayIso;
                const closed = rows.some((r) => r.isClosed);
                const reason = rows.find((r) => r.reason)?.reason;

                return (
                  <div
                    key={dateIso}
                    className={`flex flex-col gap-2.5 p-3.5 text-sm sm:flex-row sm:items-center sm:justify-between ${
                      isPast ? "opacity-65" : ""
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading font-semibold text-foreground">
                          {formatCampusDateLabel(dateIso)}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          ({dateIso})
                        </span>
                        {isToday && (
                          <Badge variant="default" className="text-[10px]">
                            Today
                          </Badge>
                        )}
                        {isPast && (
                          <Badge variant="secondary" className="text-[10px]">
                            Recent
                          </Badge>
                        )}
                        <Badge variant={closed ? "destructive" : "info"}>
                          {closed ? "Closed all day" : "Special hours"}
                        </Badge>
                      </div>

                      {!closed && (
                        <p className="font-mono text-xs text-foreground">
                          {rows.map(formatDbSessionLabel).join(" · ")}
                        </p>
                      )}
                      {reason && (
                        <p className="text-xs text-muted-foreground">
                          {reason}
                        </p>
                      )}
                    </div>

                    {!isShopArchived && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => openEditException(dateIso, rows)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs text-destructive hover:bg-destructive/10"
                          disabled={deletingDate === dateIso}
                          onClick={() => handleDeleteException(dateIso)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {deletingDate === dateIso ? "Removing..." : "Remove"}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <CopyHoursDialog
        open={copyDialogConfig.open}
        onOpenChange={(open) =>
          setCopyDialogConfig((prev) => ({ ...prev, open }))
        }
        draft={draft}
        initialSourceDay={copyDialogConfig.sourceDay}
        initialTargetDays={copyDialogConfig.targetDays}
        title={copyDialogConfig.title}
        onConfirmCopy={(src, targets) => {
          setDraft((prev) => copyScheduleToDays(prev, src, targets));
          setWeeklyError(null);
        }}
      />

      <SpecialScheduleDialog
        open={specialDialogOpen}
        onOpenChange={setSpecialDialogOpen}
        shopId={data.shop.id}
        defaultDateIso={data.campusTodayIso}
        scheduleUpdatedAt={data.shop.scheduleUpdatedAt}
        initial={specialDialogInitial}
        onSaved={(msg) => setBannerMessage(msg)}
      />
    </div>
  );
}
