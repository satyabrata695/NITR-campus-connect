"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Info,
  Loader2,
  MessageSquare,
  PauseCircle,
  Radio,
  RotateCcw,
  ShieldAlert,
  X,
  XCircle,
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
import { PUBLIC_ROUTES } from "@/config/routes";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import { cn } from "@/lib/utils";
import type { ShopLiveStatusWorkspaceData } from "../lib/status-server";
import {
  formatChangeSourceLabel,
  formatExpiryPreview,
  formatManualStatusLabel,
  LONG_OVERRIDE_CONFIRM_HOURS,
  MAX_OVERRIDE_HOURS,
  resolveOverrideExpiryIso,
  STATUS_MESSAGE_MAX_LENGTH,
  STATUS_MESSAGE_PRESETS,
  type DurationPreset,
} from "../lib/status-validation";
import {
  clearShopLiveStatusAction,
  setShopLiveStatusAction,
} from "../status-actions";

interface LiveStatusWorkspaceProps {
  data: ShopLiveStatusWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

type StatusChoice = "open" | "closed" | "temporarily_closed" | "auto";

function getInitialChoice(data: ShopLiveStatusWorkspaceData): StatusChoice {
  if (!data.effectiveStatus.isConfirmed) return "auto";
  if (data.effectiveStatus.status === "open") return "open";
  if (data.effectiveStatus.status === "closed") return "closed";
  if (data.effectiveStatus.status === "temporarily_closed") {
    return "temporarily_closed";
  }
  return "open";
}

function defaultCustomTimeIst(nowIso: string): { date: string; time: string } {
  const target = new Date(Date.parse(nowIso) + 3 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(target);
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "";
  const rawHour = get("hour");
  const hh = rawHour === "24" ? "00" : rawHour;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hh}:${get("minute")}`,
  };
}

export function LiveStatusWorkspace({
  data,
  actorMode,
}: LiveStatusWorkspaceProps) {
  const router = useRouter();
  const { shop, liveStatus, effectiveStatus, history } = data;
  const pubMeta = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );
  const isArchived = shop.publicationStatus === "archived";

  const initialCustom = React.useMemo(
    () => defaultCustomTimeIst(data.evaluatedAtIso),
    [data.evaluatedAtIso]
  );

  const [selectedChoice, setSelectedChoice] = React.useState<StatusChoice>(() =>
    getInitialChoice(data)
  );
  const [durationPreset, setDurationPreset] =
    React.useState<DurationPreset>("2h");
  const [customDate, setCustomDate] = React.useState<string>(
    initialCustom.date
  );
  const [customTime, setCustomTime] = React.useState<string>(
    initialCustom.time
  );
  const [statusMessage, setStatusMessage] = React.useState<string>(
    effectiveStatus.isConfirmed ? (liveStatus?.statusMessage ?? "") : ""
  );
  const [confirmLongOverride, setConfirmLongOverride] = React.useState(false);

  const [isPending, startTransition] = React.useTransition();
  const inFlightRef = React.useRef(false);
  const [feedback, setFeedback] = React.useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Evaluate whether "next scheduled transition" is a valid future instant within 5m..72h.
  const nextTransitionPreview = React.useMemo(() => {
    if (!effectiveStatus.nextTransitionIso) return null;
    const res = resolveOverrideExpiryIso({
      preset: "next_transition",
      nextTransitionIso: effectiveStatus.nextTransitionIso,
      now: new Date(data.evaluatedAtIso),
    });
    return res.ok ? res : null;
  }, [effectiveStatus.nextTransitionIso, data.evaluatedAtIso]);

  // Live preview of selected expiry (computed from current time when rendering).
  const expiryPreview = React.useMemo(() => {
    if (selectedChoice === "auto") return null;
    return resolveOverrideExpiryIso({
      preset: durationPreset,
      customDateIso: customDate,
      customTime,
      nextTransitionIso: effectiveStatus.nextTransitionIso,
      now: new Date(data.evaluatedAtIso),
    });
  }, [
    selectedChoice,
    durationPreset,
    customDate,
    customTime,
    effectiveStatus.nextTransitionIso,
    data.evaluatedAtIso,
  ]);

  // Reset confirmation checkbox whenever duration changes to shorter than threshold.
  React.useEffect(() => {
    if (!expiryPreview || !expiryPreview.ok || !expiryPreview.requiresLongConfirmation) {
      setConfirmLongOverride(false);
    }
  }, [expiryPreview]);

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlightRef.current || isArchived) return;
    setFeedback(null);

    if (selectedChoice === "auto") {
      inFlightRef.current = true;
      startTransition(async () => {
        try {
          const result = await clearShopLiveStatusAction({
            shopId: shop.id,
            changeSource: actorMode === "admin" ? "admin" : "workspace",
            expectedUpdatedAt: liveStatus?.updatedAt ?? null,
            checkConcurrency: true,
          });
          if (!result.ok) {
            setFeedback({
              kind: "error",
              text: result.error ?? "Unable to return to automatic hours.",
            });
          } else {
            setStatusMessage("");
            setFeedback({
              kind: "success",
              text:
                result.message ??
                "Manual override cleared. Shop now follows automatic opening hours.",
            });
            router.refresh();
          }
        } finally {
          inFlightRef.current = false;
        }
      });
      return;
    }

    // Recompute expiry against fresh client clock at submission time.
    const freshExpiry = resolveOverrideExpiryIso({
      preset: durationPreset,
      customDateIso: customDate,
      customTime,
      nextTransitionIso: effectiveStatus.nextTransitionIso,
      now: new Date(),
    });

    if (!freshExpiry.ok) {
      setFeedback({ kind: "error", text: freshExpiry.error });
      return;
    }

    if (freshExpiry.requiresLongConfirmation && !confirmLongOverride) {
      setFeedback({
        kind: "error",
        text: `Please check the confirmation box before applying an override longer than ${LONG_OVERRIDE_CONFIRM_HOURS} hours.`,
      });
      return;
    }

    inFlightRef.current = true;
    startTransition(async () => {
      try {
        const result = await setShopLiveStatusAction({
          shopId: shop.id,
          status: selectedChoice,
          statusMessage: statusMessage.trim() || null,
          expiresAtIso: freshExpiry.expiresAtIso,
          confirmLongOverride,
          changeSource: actorMode === "admin" ? "admin" : "workspace",
          expectedUpdatedAt: liveStatus?.updatedAt ?? null,
          checkConcurrency: true,
        });
        if (!result.ok) {
          setFeedback({
            kind: "error",
            text: result.error ?? "Unable to update live status.",
          });
        } else {
          setFeedback({
            kind: "success",
            text: `${result.message ?? "Live status updated."} Active until ${formatExpiryPreview(result.expiresAt ?? freshExpiry.expiresAtIso)}.`,
          });
          router.refresh();
        }
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  function handleEndOverrideEarly() {
    if (inFlightRef.current || isArchived) return;
    inFlightRef.current = true;
    setFeedback(null);

    startTransition(async () => {
      try {
        const result = await clearShopLiveStatusAction({
          shopId: shop.id,
          changeSource: actorMode === "admin" ? "admin" : "workspace",
          expectedUpdatedAt: liveStatus?.updatedAt ?? null,
          checkConcurrency: true,
        });
        if (!result.ok) {
          setFeedback({
            kind: "error",
            text: result.error ?? "Unable to end override early.",
          });
        } else {
          setSelectedChoice("auto");
          setStatusMessage("");
          setFeedback({
            kind: "success",
            text:
              result.message ??
              "Override ended early. Shop now follows automatic opening hours.",
          });
          router.refresh();
        }
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  const hoursHref =
    actorMode === "admin"
      ? `/admin/shops/${shop.id}/hours`
      : `/shopkeeper/shops/${shop.id}/hours`;

  const sourceBadgeLabel =
    effectiveStatus.source === "manual"
      ? "Manually confirmed"
      : effectiveStatus.source === "exception"
        ? "Special schedule"
        : effectiveStatus.source === "schedule"
          ? "Automatic weekly hours"
          : "Unknown (no hours)";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pubMeta.publicationVariant}>
              {pubMeta.publicationLabel}
            </Badge>
            <Badge variant={pubMeta.verificationVariant}>
              {pubMeta.verificationLabel}
            </Badge>
            {actorMode === "admin" && (
              <Badge variant="info">Admin Mode · Audited</Badge>
            )}
            <OpeningStatusBadge
              status={effectiveStatus.status}
              label={effectiveStatus.label}
            />
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Live Shop Status — {shop.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Confirm whether your shop is open, closed, or temporarily unavailable
            right now. Manual updates override opening hours until they expire or
            you switch back to automatic hours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={hoursHref}>
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>Opening hours</span>
            </Link>
          </Button>
          {pubMeta.isPubliclyDiscoverable && (
            <Button asChild size="sm" variant="outline">
              <Link
                href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Preview public page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Archived Shop Guard */}
      {isArchived && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-destructive"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">This shop is archived</p>
            <p className="mt-0.5 text-xs">
              Live status updates are disabled while a shop is archived. Restore
              the shop to draft first before publishing status updates.
            </p>
          </div>
        </div>
      )}

      {/* Current Effective Status Summary Strip */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-primary/20">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Current effective status
            </CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <OpeningStatusBadge
                status={effectiveStatus.status}
                label={effectiveStatus.label}
              />
              <Badge variant="outline" className="text-[11px]">
                {sourceBadgeLabel}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">
              {effectiveStatus.statusSummaryLine ?? effectiveStatus.sourceLabel}
            </p>
            {effectiveStatus.isConfirmed && effectiveStatus.message ? (
              <p className="rounded-md bg-secondary/50 px-2.5 py-1.5 text-foreground">
                &ldquo;{effectiveStatus.message}&rdquo;
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Confirmation &amp; expiry (IST)
            </CardDescription>
            <CardTitle className="font-heading text-base">
              {effectiveStatus.isConfirmed
                ? effectiveStatus.expiresAt
                  ? `Active until ${formatCampusTimestamp(effectiveStatus.expiresAt)}`
                  : "Active manual override"
                : "Following automatic schedule"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              Last confirmed:{" "}
              <span className="font-mono text-foreground">
                {liveStatus?.updatedAt
                  ? `${formatCampusTimestamp(liveStatus.updatedAt)} IST`
                  : "Never confirmed yet"}
              </span>
            </p>
            {effectiveStatus.isConfirmed && !isArchived && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={handleEndOverrideEarly}
                className="h-7 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>End override early</span>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Today&apos;s scheduled hours (IST)
            </CardDescription>
            <CardTitle className="font-mono text-sm font-semibold tabular-nums">
              {effectiveStatus.todayHoursSummary}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            <p>
              Next transition:{" "}
              <span className="font-medium text-foreground">
                {effectiveStatus.nextTransitionLabel ??
                  "No upcoming schedule found"}
              </span>
            </p>
            <p>
              Precedence: Manual override &rarr; Special date &rarr; Weekly
              hours &rarr; Unknown.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Editor + History Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Control Panel */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-lg">
              <Radio className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>Update Live Status</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Select a status below, choose how long the override should remain
              active (up to {MAX_OVERRIDE_HOURS} hours), and optionally share a
              short public note for students.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSave} className="space-y-6">
              {/* 4 Primary Status Choices */}
              <fieldset className="space-y-2.5" disabled={isArchived || isPending}>
                <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  1. Choose status
                </legend>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      {
                        value: "open" as const,
                        title: "Open now",
                        desc: "Confirm the shop is currently open and serving.",
                        icon: CheckCircle2,
                        activeClasses:
                          "border-status-open bg-status-open-bg text-status-open ring-2 ring-status-open/25",
                        iconColor: "text-status-open",
                      },
                      {
                        value: "closed" as const,
                        title: "Closed",
                        desc: "Confirm the shop is closed right now.",
                        icon: XCircle,
                        activeClasses:
                          "border-status-closed bg-status-closed-bg text-status-closed ring-2 ring-status-closed/25",
                        iconColor: "text-status-closed",
                      },
                      {
                        value: "temporarily_closed" as const,
                        title: "Temporarily unavailable",
                        desc: "Short break, lunch pause, or brief maintenance.",
                        icon: PauseCircle,
                        activeClasses:
                          "border-status-unavailable bg-status-unavailable-bg text-status-unavailable ring-2 ring-status-unavailable/25",
                        iconColor: "text-status-unavailable",
                      },
                      {
                        value: "auto" as const,
                        title: "Follow automatic opening hours",
                        desc: "Clear any manual override and rely on your schedule.",
                        icon: RotateCcw,
                        activeClasses:
                          "border-primary bg-secondary/70 text-foreground ring-2 ring-primary/25",
                        iconColor: "text-primary",
                      },
                    ] as const
                  ).map((option) => {
                    const Icon = option.icon;
                    const isSelected = selectedChoice === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedChoice(option.value);
                          setFeedback(null);
                        }}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
                          isSelected
                            ? option.activeClasses
                            : "border-border bg-background hover:border-primary/40 hover:bg-secondary/35"
                        )}
                      >
                        <Icon
                          className={cn(
                            "mt-0.5 h-5 w-5 shrink-0",
                            isSelected ? "currentColor" : option.iconColor
                          )}
                          aria-hidden="true"
                        />
                        <span className="space-y-0.5">
                          <span className="block font-heading text-sm font-semibold">
                            {option.title}
                          </span>
                          <span className="block text-xs opacity-85">
                            {option.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* Expiry & Optional Public Message (shown when manual override selected) */}
              {selectedChoice !== "auto" ? (
                <>
                  <div className="space-y-3 rounded-xl border border-border bg-secondary/25 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        2. Override duration (max {MAX_OVERRIDE_HOURS} hours)
                      </Label>
                      <span className="text-[11px] text-muted-foreground">
                        Auto-reverts to opening hours on expiry
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: "30m" as const, label: "30 minutes" },
                          { id: "1h" as const, label: "1 hour" },
                          { id: "2h" as const, label: "2 hours" },
                          {
                            id: "next_transition" as const,
                            label: nextTransitionPreview
                              ? `Until ${effectiveStatus.nextTransitionLabel}`
                              : "Next scheduled transition",
                            disabled: !nextTransitionPreview,
                          },
                          { id: "custom" as const, label: "Custom date & time" },
                        ] as const
                      ).map((preset) => {
                        const active = durationPreset === preset.id;
                        const isDisabled =
                          isArchived ||
                          isPending ||
                          ("disabled" in preset && preset.disabled);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => {
                              setDurationPreset(preset.id);
                              setFeedback(null);
                            }}
                            className={cn(
                              "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                              active
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {durationPreset === "custom" && (
                      <div className="grid gap-3 pt-1 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="custom-expiry-date"
                            className="text-xs"
                          >
                            Expiry date (IST)
                          </Label>
                          <Input
                            id="custom-expiry-date"
                            type="date"
                            value={customDate}
                            min={data.todayIso}
                            disabled={isArchived || isPending}
                            onChange={(e) => setCustomDate(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="custom-expiry-time"
                            className="text-xs"
                          >
                            Expiry time (IST)
                          </Label>
                          <Input
                            id="custom-expiry-time"
                            type="time"
                            value={customTime}
                            disabled={isArchived || isPending}
                            onChange={(e) => setCustomTime(e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    {/* Expiry Preview / Validation */}
                    {expiryPreview && (
                      <div className="pt-1 text-xs">
                        {expiryPreview.ok ? (
                          <p className="flex items-center gap-1.5 text-foreground">
                            <CalendarClock
                              className="h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                            <span>
                              Will stay active until{" "}
                              <strong className="font-mono font-semibold">
                                {formatExpiryPreview(expiryPreview.expiresAtIso)}
                              </strong>{" "}
                              (about{" "}
                              {expiryPreview.durationHours < 1
                                ? `${Math.round(expiryPreview.durationHours * 60)} min`
                                : `${expiryPreview.durationHours.toFixed(1)} hrs`}
                              )
                            </span>
                          </p>
                        ) : (
                          <p className="flex items-center gap-1.5 text-destructive">
                            <AlertCircle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{expiryPreview.error}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {/* Explicit confirmation for unusually long overrides (> 12h) */}
                    {expiryPreview?.ok &&
                      expiryPreview.requiresLongConfirmation && (
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-warning-border bg-warning-subtle/50 p-3 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={confirmLongOverride}
                            onChange={(e) =>
                              setConfirmLongOverride(e.target.checked)
                            }
                            className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                          />
                          <span>
                            <strong className="flex items-center gap-1 font-semibold text-warning">
                              <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Long override confirmation (
                              {expiryPreview.durationHours.toFixed(1)} hours)
                            </strong>
                            I confirm keeping this manual override active for
                            more than {LONG_OVERRIDE_CONFIRM_HOURS} hours. For
                            holidays or multi-day changes, consider adding a
                            Special Schedule under Opening Hours instead.
                          </span>
                        </label>
                      )}
                  </div>

                  {/* Optional Public Status Message */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label
                        htmlFor="public-status-message"
                        className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                      >
                        <MessageSquare
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>3. Optional public message</span>
                      </Label>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {statusMessage.length}/{STATUS_MESSAGE_MAX_LENGTH}
                      </span>
                    </div>

                    <div className="relative">
                      <Input
                        id="public-status-message"
                        type="text"
                        maxLength={STATUS_MESSAGE_MAX_LENGTH}
                        value={statusMessage}
                        disabled={isArchived || isPending}
                        onChange={(e) => setStatusMessage(e.target.value)}
                        placeholder="e.g., Closed for lunch, reopening at 3 PM"
                        className="pr-9"
                      />
                      {statusMessage && (
                        <button
                          type="button"
                          onClick={() => setStatusMessage("")}
                          aria-label="Clear public status message"
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {STATUS_MESSAGE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={isArchived || isPending}
                          onClick={() => setStatusMessage(preset)}
                          className="cursor-pointer rounded-full border border-border bg-secondary/45 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-secondary disabled:opacity-50"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                      <Info
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Displayed publicly on your shop page while this override
                        is active. Your personal account identity is never shown
                        to students.
                      </span>
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-border bg-secondary/35 p-4 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">
                    Automatic opening hours mode
                  </p>
                  <p className="mt-1 leading-relaxed">
                    Saving this option clears any active manual override and
                    public status message. Your shop&apos;s status will
                    automatically follow your special-date exceptions and weekly
                    operating hours in Asia/Kolkata (IST).
                  </p>
                </div>
              )}

              {/* Feedback */}
              {feedback && (
                <div
                  role={feedback.kind === "error" ? "alert" : "status"}
                  aria-live="polite"
                  className={
                    feedback.kind === "error"
                      ? "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
                      : "flex items-start gap-2 rounded-lg border border-status-open-border bg-status-open-bg px-3.5 py-2.5 text-xs text-status-open"
                  }
                >
                  {feedback.kind === "error" ? (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Submit Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="text-[11px] text-muted-foreground">
                  {actorMode === "admin"
                    ? "Administrator updates are recorded in both shop status history and the platform audit log."
                    : "All updates are stamped server-side in IST and logged in your private history."}
                </p>
                <Button
                  type="submit"
                  disabled={
                    isArchived ||
                    isPending ||
                    (selectedChoice !== "auto" &&
                      (!expiryPreview || !expiryPreview.ok))
                  }
                >
                  {isPending ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Saving status...</span>
                    </>
                  ) : selectedChoice === "auto" ? (
                    <span>Follow automatic opening hours</span>
                  ) : (
                    <span>
                      Save &ldquo;
                      {formatManualStatusLabel(selectedChoice)}&rdquo;
                    </span>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Append-only Private Status History */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <History className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Status History</span>
              </CardTitle>
              <Badge variant="outline" className="font-mono text-[11px]">
                {history.length}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Private append-only audit trail of manual status updates and
              returns to automatic scheduling. Never shown publicly.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-secondary/25 px-4 py-8 text-center text-xs text-muted-foreground">
                No manual live status changes have been recorded for this shop
                yet.
              </div>
            ) : (
              <ol className="max-h-[34rem] space-y-2.5 overflow-y-auto pr-1">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-border bg-background/80 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-foreground">
                        {formatManualStatusLabel(
                          entry.newStatus,
                          entry.isResetToAuto
                        )}
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
                        {formatChangeSourceLabel(entry.changeSource)}
                      </Badge>
                    </div>

                    {entry.previousStatus && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        From{" "}
                        {formatManualStatusLabel(
                          entry.previousStatus,
                          entry.previousStatus === "unknown"
                        )}
                      </p>
                    )}

                    {entry.newMessage && (
                      <p className="mt-1.5 rounded bg-secondary/45 px-2 py-1 text-foreground">
                        &ldquo;{entry.newMessage}&rdquo;
                      </p>
                    )}

                    {entry.newExpiresAt && !entry.isResetToAuto && (
                      <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                        Expires: {formatCampusTimestamp(entry.newExpiresAt)} IST
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                      <span>By {entry.changedByName}</span>
                      <time className="font-mono tabular-nums">
                        {formatCampusTimestamp(entry.createdAt)} IST
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
