"use client";

import * as React from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RealtimeConnectionState } from "../lib/realtime-types";

interface RealtimeStatusBadgeProps {
  state: RealtimeConnectionState;
  onManualRefresh?: () => void;
  isRefreshing?: boolean;
  compact?: boolean;
  className?: string;
}

const STATE_META: Record<
  RealtimeConnectionState,
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    badgeClass: string;
    showRetry: boolean;
  }
> = {
  connected: {
    label: "Live updates connected",
    shortLabel: "Live",
    dotClass: "bg-status-open",
    badgeClass:
      "border-status-open-border bg-status-open-bg/75 text-status-open",
    showRetry: false,
  },
  connecting: {
    label: "Connecting live updates",
    shortLabel: "Connecting…",
    dotClass: "bg-warning animate-pulse",
    badgeClass:
      "border-warning-border bg-warning-subtle/60 text-foreground",
    showRetry: false,
  },
  reconnecting: {
    label: "Reconnecting live updates",
    shortLabel: "Reconnecting…",
    dotClass: "bg-warning animate-pulse",
    badgeClass:
      "border-warning-border bg-warning-subtle/60 text-foreground",
    showRetry: false,
  },
  offline: {
    label: "Offline — live updates paused",
    shortLabel: "Offline",
    dotClass: "bg-status-closed",
    badgeClass:
      "border-status-closed-border bg-status-closed-bg/75 text-status-closed",
    showRetry: true,
  },
  delayed: {
    label: "Updates temporarily delayed",
    shortLabel: "Updates delayed",
    dotClass: "bg-status-unavailable",
    badgeClass:
      "border-status-unavailable-border bg-status-unavailable-bg/75 text-status-unavailable",
    showRetry: true,
  },
};

/**
 * Unobtrusive, accessible Realtime connection indicator.
 * Never displays "Live" when disconnected, offline, reconnecting, or delayed.
 */
export function RealtimeStatusBadge({
  state,
  onManualRefresh,
  isRefreshing = false,
  compact = false,
  className,
}: RealtimeStatusBadgeProps) {
  const meta = STATE_META[state];

  return (
    <span
      role="status"
      aria-live="polite"
      data-realtime-state={state}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors",
        meta.badgeClass,
        className
      )}
    >
      {state === "offline" ? (
        <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : state === "connected" ? (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="animate-live-dot absolute inline-flex h-full w-full rounded-full bg-status-open opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-status-open" />
        </span>
      ) : (
        <span
          className={cn("h-2 w-2 shrink-0 rounded-full", meta.dotClass)}
          aria-hidden="true"
        />
      )}
      <span>{compact ? meta.shortLabel : meta.label}</span>
      {state === "connected" && !compact && (
        <Wifi className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
      )}
      {meta.showRetry && onManualRefresh && (
        <button
          type="button"
          onClick={onManualRefresh}
          disabled={isRefreshing}
          className="ml-1 inline-flex items-center gap-1 rounded-full border border-current/25 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-background/40 disabled:opacity-60"
        >
          <RefreshCw
            className={cn("h-2.5 w-2.5", isRefreshing && "animate-spin")}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      )}
    </span>
  );
}
