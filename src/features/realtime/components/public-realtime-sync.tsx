"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { campusRealtimeManager } from "../lib/realtime-manager";
import type {
  RealtimeConnectionState,
  RealtimeDomain,
} from "../lib/realtime-types";
import {
  computeNextBoundaryDelayMs,
  computeServerClockOffset,
  findEarliestFutureBoundary,
} from "../lib/time-transitions";
import { RealtimeStatusBadge } from "./realtime-status-badge";

interface PublicRealtimeSyncProps {
  /** Scoped Realtime broadcast topic, e.g. `public:campus` or `public:shop:<uuid>` */
  topic: string;
  /** Optional domain whitelist; if omitted, all public invalidations trigger a debounced refresh */
  domains?: ReadonlyArray<RealtimeDomain>;
  /** Server-evaluated UTC ISO timestamp from the latest SSR render */
  evaluatedAtIso?: string;
  /** Known future UTC ISO timestamps (schedule transitions, override expiries, offer starts/expiries) */
  transitionTimestamps?: ReadonlyArray<string | null | undefined>;
  /** Whether to render the compact status pill inline */
  showBadge?: boolean;
  compact?: boolean;
  className?: string;
}

const DEBOUNCE_MS = 250;
const VISIBLE_BOUNDARY_SWEEP_MS = 5 * 60 * 1000; // Gentle 5-min sweep while visible for hidden scheduled starts
const MIN_HIDDEN_CATCHUP_MS = 4000;

export function PublicRealtimeSync({
  topic,
  domains,
  evaluatedAtIso,
  transitionTimestamps = [],
  showBadge = true,
  compact = true,
  className,
}: PublicRealtimeSyncProps) {
  const router = useRouter();
  const [connState, setConnState] =
    React.useState<RealtimeConnectionState>("connecting");
  const [isRefreshing, startTransition] = React.useTransition();

  const clockOffsetRef = React.useRef<number>(
    computeServerClockOffset(evaluatedAtIso)
  );
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const pendingHiddenRefreshRef = React.useRef(false);
  const hiddenAtRef = React.useRef<number | null>(null);
  const domainFilterRef = React.useRef<Set<RealtimeDomain> | null>(
    domains ? new Set(domains) : null
  );

  React.useEffect(() => {
    domainFilterRef.current = domains ? new Set(domains) : null;
  }, [domains]);

  // Keep server-clock offset synchronized with every fresh SSR payload
  React.useEffect(() => {
    if (!evaluatedAtIso) return;
    clockOffsetRef.current = computeServerClockOffset(evaluatedAtIso);
  }, [evaluatedAtIso]);

  const triggerRefresh = React.useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) {
      pendingHiddenRefreshRef.current = true;
      return;
    }
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      startTransition(() => {
        router.refresh();
      });
    }, DEBOUNCE_MS);
  }, [router]);

  const syncServerClock = React.useCallback(async () => {
    try {
      const res = await fetch("/api/time", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { nowIso?: string };
      if (body.nowIso) {
        clockOffsetRef.current = computeServerClockOffset(body.nowIso);
      }
    } catch {
      // Fall back gracefully to previous SSR evaluatedAtIso offset
    }
  }, []);

  // 1. Subscribe to the scoped public topic through the centralized singleton manager
  React.useEffect(() => {
    const unsubscribe = campusRealtimeManager.subscribe(topic, {
      onStateChange: setConnState,
      onEvent: (event) => {
        const allowed = domainFilterRef.current;
        if (allowed && !allowed.has(event.domain)) return;
        triggerRefresh();
      },
      onReconnect: () => {
        void syncServerClock();
        triggerRefresh();
      },
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [topic, triggerRefresh, syncServerClock]);

  // 2. Schedule exact time-based revalidation at earliest known transition boundary
  const transitionKey = transitionTimestamps
    .filter((t): t is string => Boolean(t))
    .sort()
    .join("|");

  React.useEffect(() => {
    const candidates = transitionKey ? transitionKey.split("|") : [];
    const serverNowMs = Date.now() + clockOffsetRef.current;
    const earliest = findEarliestFutureBoundary(candidates, serverNowMs);
    const boundaryDelay = computeNextBoundaryDelayMs(earliest, serverNowMs);
    const delay =
      boundaryDelay !== null
        ? Math.min(boundaryDelay, VISIBLE_BOUNDARY_SWEEP_MS)
        : VISIBLE_BOUNDARY_SWEEP_MS;

    const timer = setTimeout(() => {
      if (typeof document !== "undefined" && document.hidden) {
        pendingHiddenRefreshRef.current = true;
        return;
      }
      void syncServerClock();
      triggerRefresh();
    }, delay);

    return () => clearTimeout(timer);
  }, [transitionKey, evaluatedAtIso, triggerRefresh, syncServerClock]);

  // 3. Recalculate and recover cleanly when an inactive browser tab returns to foreground
  React.useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenDuration =
        hiddenAtRef.current !== null ? Date.now() - hiddenAtRef.current : 0;
      hiddenAtRef.current = null;

      if (
        pendingHiddenRefreshRef.current ||
        hiddenDuration >= MIN_HIDDEN_CATCHUP_MS
      ) {
        pendingHiddenRefreshRef.current = false;
        void syncServerClock();
        triggerRefresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [triggerRefresh, syncServerClock]);

  const handleManualRefresh = React.useCallback(() => {
    campusRealtimeManager.retryTopic(topic);
    void syncServerClock();
    startTransition(() => {
      router.refresh();
    });
  }, [topic, router, syncServerClock]);

  if (!showBadge) return null;

  return (
    <RealtimeStatusBadge
      state={connState}
      onManualRefresh={handleManualRefresh}
      isRefreshing={isRefreshing}
      compact={compact}
      className={className}
    />
  );
}
