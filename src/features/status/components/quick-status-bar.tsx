"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  Radio,
  RotateCcw,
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
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import type { EffectiveShopStatus } from "@/features/shops/types/public-shop";
import {
  QUICK_STATUS_DEFAULT_MINUTES,
} from "../lib/status-validation";
import {
  clearShopLiveStatusAction,
  setShopLiveStatusAction,
} from "../status-actions";

interface QuickStatusBarProps {
  shopId: string;
  shopName: string;
  isArchived?: boolean;
  totalAssignedShops: number;
  effectiveStatus: EffectiveShopStatus;
  liveStatusUpdatedAt: string | null;
}

type PendingAction =
  | "open"
  | "closed"
  | "temporarily_closed"
  | "auto"
  | null;

export function QuickStatusBar({
  shopId,
  shopName,
  isArchived = false,
  totalAssignedShops,
  effectiveStatus,
  liveStatusUpdatedAt,
}: QuickStatusBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [feedback, setFeedback] = React.useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const inFlightRef = React.useRef(false);

  function triggerQuickOverride(
    nextStatus: "open" | "closed" | "temporarily_closed"
  ) {
    if (inFlightRef.current || isArchived) return;
    inFlightRef.current = true;
    setPendingAction(nextStatus);
    setFeedback(null);

    const minutes = QUICK_STATUS_DEFAULT_MINUTES[nextStatus];
    const expiresAtIso = new Date(
      Date.now() + minutes * 60 * 1000
    ).toISOString();

    startTransition(async () => {
      try {
        const result = await setShopLiveStatusAction({
          shopId,
          status: nextStatus,
          statusMessage: null,
          expiresAtIso,
          confirmLongOverride: false,
          changeSource: "quick",
          expectedUpdatedAt: liveStatusUpdatedAt,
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
            text: `${shopName}: ${result.message ?? "Live status updated."}`,
          });
          router.refresh();
        }
      } finally {
        inFlightRef.current = false;
        setPendingAction(null);
      }
    });
  }

  function triggerAutoSchedule() {
    if (inFlightRef.current || isArchived) return;
    inFlightRef.current = true;
    setPendingAction("auto");
    setFeedback(null);

    startTransition(async () => {
      try {
        const result = await clearShopLiveStatusAction({
          shopId,
          changeSource: "quick",
          expectedUpdatedAt: liveStatusUpdatedAt,
          checkConcurrency: true,
        });
        if (!result.ok) {
          setFeedback({
            kind: "error",
            text: result.error ?? "Unable to switch to automatic hours.",
          });
        } else {
          setFeedback({
            kind: "success",
            text: `${shopName}: ${result.message ?? "Now following automatic opening hours."}`,
          });
          router.refresh();
        }
      } finally {
        inFlightRef.current = false;
        setPendingAction(null);
      }
    });
  }

  const busy = isPending || pendingAction !== null;

  return (
    <Card className="border-primary/25 bg-card shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-base sm:text-lg">
                <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Quick Live Status</span>
              </CardTitle>
              <OpeningStatusBadge
                status={effectiveStatus.status}
                label={effectiveStatus.label}
              />
              {totalAssignedShops > 1 && (
                <Badge variant="secondary" className="text-[11px]">
                  {`Target: ${shopName}`}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs leading-relaxed">
              {effectiveStatus.statusSummaryLine ?? effectiveStatus.sourceLabel}
              {effectiveStatus.isConfirmed && effectiveStatus.expiresAt
                ? ` · Override active until ${formatCampusTimestamp(effectiveStatus.expiresAt)} IST`
                : effectiveStatus.nextTransitionLabel
                  ? ` · ${effectiveStatus.nextTransitionLabel}`
                  : ""}
            </CardDescription>
          </div>

          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link href={`/shopkeeper/shops/${shopId}/status`}>
              <span>Expiry, message &amp; history</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Button
            type="button"
            variant="outline"
            disabled={busy || isArchived}
            onClick={() => triggerQuickOverride("open")}
            aria-label={`Set ${shopName} to Open now for 2 hours`}
            className="h-auto min-h-12 flex-col items-start gap-0.5 border-status-open-border bg-status-open-bg/70 px-3 py-2.5 text-left text-status-open hover:bg-status-open-bg hover:text-status-open"
          >
            <span className="flex w-full items-center justify-between gap-1.5 text-xs font-semibold sm:text-sm">
              <span className="flex items-center gap-1.5">
                {pendingAction === "open" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                Open now
              </span>
              <span className="font-mono text-[10px] opacity-80">2h</span>
            </span>
            <span className="text-[11px] font-normal opacity-85">
              Confirm open for 2 hrs
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={busy || isArchived}
            onClick={() => triggerQuickOverride("closed")}
            aria-label={`Set ${shopName} to Closed for 2 hours`}
            className="h-auto min-h-12 flex-col items-start gap-0.5 border-status-closed-border bg-status-closed-bg/70 px-3 py-2.5 text-left text-status-closed hover:bg-status-closed-bg hover:text-status-closed"
          >
            <span className="flex w-full items-center justify-between gap-1.5 text-xs font-semibold sm:text-sm">
              <span className="flex items-center gap-1.5">
                {pendingAction === "closed" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                )}
                Closed
              </span>
              <span className="font-mono text-[10px] opacity-80">2h</span>
            </span>
            <span className="text-[11px] font-normal opacity-85">
              Mark closed for 2 hrs
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={busy || isArchived}
            onClick={() => triggerQuickOverride("temporarily_closed")}
            aria-label={`Set ${shopName} to Temporarily unavailable for 1 hour`}
            className="h-auto min-h-12 flex-col items-start gap-0.5 border-status-unavailable-border bg-status-unavailable-bg/70 px-3 py-2.5 text-left text-status-unavailable hover:bg-status-unavailable-bg hover:text-status-unavailable"
          >
            <span className="flex w-full items-center justify-between gap-1.5 text-xs font-semibold sm:text-sm">
              <span className="flex items-center gap-1.5">
                {pendingAction === "temporarily_closed" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <PauseCircle className="h-4 w-4" aria-hidden="true" />
                )}
                Temp. unavailable
              </span>
              <span className="font-mono text-[10px] opacity-80">1h</span>
            </span>
            <span className="text-[11px] font-normal opacity-85">
              Short pause for 1 hr
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={busy || isArchived || !effectiveStatus.isConfirmed}
            onClick={triggerAutoSchedule}
            aria-label={`Return ${shopName} to automatic opening hours`}
            className="h-auto min-h-12 flex-col items-start gap-0.5 border-border bg-secondary/50 px-3 py-2.5 text-left text-foreground hover:bg-secondary"
          >
            <span className="flex w-full items-center justify-between gap-1.5 text-xs font-semibold sm:text-sm">
              <span className="flex items-center gap-1.5">
                {pendingAction === "auto" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                Follow schedule
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">
                Auto
              </span>
            </span>
            <span className="text-[11px] font-normal text-muted-foreground">
              {effectiveStatus.isConfirmed
                ? "Clear active override"
                : "Already using hours"}
            </span>
          </Button>
        </div>

        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Updates apply to <strong className="font-medium text-foreground">{shopName}</strong> immediately and revert to your opening hours automatically when the override expires.
          </span>
        </p>

        {feedback && (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={
              feedback.kind === "error"
                ? "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                : "flex items-start gap-2 rounded-lg border border-status-open-border bg-status-open-bg px-3 py-2 text-xs text-status-open"
            }
          >
            {feedback.kind === "error" ? (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
