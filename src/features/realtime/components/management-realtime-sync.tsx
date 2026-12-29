"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { campusRealtimeManager } from "../lib/realtime-manager";
import {
  manageAdminTopic,
  manageShopTopic,
  manageUserTopic,
  type RealtimeConnectionState,
} from "../lib/realtime-types";
import { useRealtimeEditGuard } from "./realtime-edit-guard";
import { RealtimeStatusBadge } from "./realtime-status-badge";

interface ManagementRealtimeSyncProps {
  mode: "shopkeeper" | "admin";
  userId: string;
  activeShopId?: string | null;
}

const DEBOUNCE_MS = 300;

function hasOpenModalOrDirtyField(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector('[role="dialog"]')) return true;
  const active = document.activeElement;
  if (
    active &&
    (active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT") &&
    active.closest("form")
  ) {
    return true;
  }
  return false;
}

/**
 * Multi-device synchronization & live permission-revocation monitor for
 * Shopkeeper and Administrator dashboards.
 *
 * - Keeps assigned shop & admin dashboards fresh automatically.
 * - Preserves unsaved edits by displaying a clear conflict banner instead of
 *   overwriting open forms or modal dialogs.
 * - Immediately tears down private `manage:*` subscriptions and redirects when
 *   an assignment is revoked or an account is suspended during an active session.
 */
export function ManagementRealtimeSync({
  mode,
  userId,
  activeShopId,
}: ManagementRealtimeSyncProps) {
  const router = useRouter();
  const { hasUnsavedChanges } = useRealtimeEditGuard();
  const [connState, setConnState] =
    React.useState<RealtimeConnectionState>("connecting");
  const [conflictNotice, setConflictNotice] = React.useState<string | null>(
    null
  );
  const [isRefreshing, startTransition] = React.useTransition();

  const hasUnsavedRef = React.useRef(hasUnsavedChanges);
  React.useEffect(() => {
    hasUnsavedRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyingPermRef = React.useRef(false);

  const verifyLiveAccess = React.useCallback(async () => {
    if (verifyingPermRef.current) return;
    verifyingPermRef.current = true;
    try {
      const qs = new URLSearchParams({ mode });
      if (activeShopId) qs.set("shopId", activeShopId);
      const res = await fetch(`/api/realtime/session-check?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        permitted?: boolean;
        redirectTo?: string | null;
      } | null;

      if (!res.ok || !data?.permitted) {
        campusRealtimeManager.teardownPrivateChannels();
        router.replace(data?.redirectTo || "/access-denied");
        return;
      }
      startTransition(() => {
        router.refresh();
      });
    } catch {
      // Keep current state on transient network glitch; backoff handles retry
    } finally {
      verifyingPermRef.current = false;
    }
  }, [mode, activeShopId, router]);

  const scheduleSafeRefresh = React.useCallback(
    (domainLabel: string) => {
      if (hasUnsavedRef.current || hasOpenModalOrDirtyField()) {
        setConflictNotice(
          `Another authorized session updated ${domainLabel}. Your unsaved edits have been preserved — save carefully or refresh to load the latest version.`
        );
        return;
      }

      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        if (hasUnsavedRef.current || hasOpenModalOrDirtyField()) {
          setConflictNotice(
            `Another authorized session updated ${domainLabel}. Your unsaved edits have been preserved — refresh when ready.`
          );
          return;
        }
        startTransition(() => {
          router.refresh();
        });
      }, DEBOUNCE_MS);
    },
    [router]
  );

  // Subscribe to private user permission channel + active shop/admin channel
  React.useEffect(() => {
    const cleanups: Array<() => void> = [];

    // 1. User-level permission revocation / suspension channel
    const userTopic = manageUserTopic(userId);
    cleanups.push(
      campusRealtimeManager.subscribe(userTopic, {
        onEvent: (event) => {
          if (event.domain === "permissions") {
            void verifyLiveAccess();
          }
        },
        onAuthError: () => {
          void verifyLiveAccess();
        },
        onStateChange: (st) => {
          if (!activeShopId && mode !== "admin") setConnState(st);
        },
      })
    );

    // 2. Scoped active shop management channel
    if (activeShopId) {
      const shopTopic = manageShopTopic(activeShopId);
      cleanups.push(
        campusRealtimeManager.subscribe(shopTopic, {
          onStateChange: setConnState,
          onEvent: (event) => {
            if (event.domain === "permissions") {
              void verifyLiveAccess();
              return;
            }
            const labelMap: Record<string, string> = {
              live_status: "live shop status",
              hours: "opening hours",
              catalog: "catalogue items",
              pricing: "item prices",
              availability: "item availability",
              announcements: "announcements & offers",
              media: "shop photos",
              shop_lifecycle: "shop settings",
            };
            scheduleSafeRefresh(labelMap[event.domain] ?? "this shop");
          },
          onReconnect: () => {
            void verifyLiveAccess();
          },
          onAuthError: () => {
            void verifyLiveAccess();
          },
        })
      );
    }

    // 3. Admin global oversight channel
    if (mode === "admin") {
      const adminTopic = manageAdminTopic();
      cleanups.push(
        campusRealtimeManager.subscribe(adminTopic, {
          onStateChange: (st) => {
            if (!activeShopId) setConnState(st);
          },
          onEvent: (event) => {
            if (event.domain === "permissions") {
              void verifyLiveAccess();
              return;
            }
            if (!activeShopId) {
              scheduleSafeRefresh("platform data");
            }
          },
          onReconnect: () => {
            if (!activeShopId) void verifyLiveAccess();
          },
          onAuthError: () => {
            void verifyLiveAccess();
          },
        })
      );
    }

    return () => {
      for (const fn of cleanups) fn();
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [mode, userId, activeShopId, verifyLiveAccess, scheduleSafeRefresh]);

  const handleManualRefresh = React.useCallback(() => {
    setConflictNotice(null);
    if (activeShopId) {
      campusRealtimeManager.retryTopic(manageShopTopic(activeShopId));
    }
    if (mode === "admin") {
      campusRealtimeManager.retryTopic(manageAdminTopic());
    }
    campusRealtimeManager.retryTopic(manageUserTopic(userId));
    startTransition(() => {
      router.refresh();
    });
  }, [activeShopId, mode, userId, router]);

  return (
    <>
      <RealtimeStatusBadge
        state={connState}
        onManualRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
        compact
      />

      {conflictNotice && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-[60] flex max-w-md items-start gap-3 rounded-xl border border-warning-border bg-card p-3.5 text-xs text-foreground shadow-lg"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-semibold">Concurrent update detected</p>
            <p className="leading-relaxed text-muted-foreground">
              {conflictNotice}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={handleManualRefresh}
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Load latest</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => setConflictNotice(null)}
              >
                Keep editing
              </Button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss conflict notice"
            onClick={() => setConflictNotice(null)}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
