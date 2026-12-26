import Link from "next/link";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requirePermission } from "@/features/authorization/server";
import {
  ADMIN_EVENT_TYPES,
  getAdminEventMeta,
} from "@/features/admin/lib/dashboard-helpers";
import { getAdminActivityHistory } from "@/features/admin/lib/dashboard-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Administrative History | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function buildActivityHref(eventType: string, page?: number) {
  const sp = new URLSearchParams();
  if (eventType && eventType !== "all") sp.set("type", eventType);
  if (page && page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/activity?${qs}` : "/admin/activity";
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; page?: string }>;
}) {
  await requirePermission("admin:access");
  const params = await searchParams;
  const activeType = params.type ?? "all";

  const result = await getAdminActivityHistory({
    eventType: activeType,
    page: params.page,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Platform activity
        </p>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Administrative history
        </h1>
        <p className="text-sm text-muted-foreground">
          Read-only, append-only record of shopkeeper application approvals,
          rejections, invitation assignments, shop assignments, and revocations
          (`shopkeeper_admin_events`). Events cannot be modified or deleted.
        </p>
      </div>

      {/* Event type filter chips */}
      <nav
        aria-label="Filter administrative events"
        className="flex flex-wrap items-center gap-1.5"
      >
        <Link
          href="/admin/activity"
          aria-current={activeType === "all" ? "page" : undefined}
          className={
            activeType === "all"
              ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
              : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          }
        >
          All events
        </Link>
        {ADMIN_EVENT_TYPES.map((type) => {
          const meta = getAdminEventMeta(type);
          const selected = activeType === type;
          return (
            <Link
              key={type}
              href={buildActivityHref(type)}
              aria-current={selected ? "page" : undefined}
              className={
                selected
                  ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                  : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              }
            >
              {meta.label}
            </Link>
          );
        })}
      </nav>

      {result.status !== "ok" ? (
        <ErrorState
          title="Unable to load administrative history"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
        />
      ) : result.events.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" aria-hidden="true" />}
          title="No administrative events recorded"
          description="Shopkeeper application reviews, assignments, and revocations performed by administrators will appear here chronologically."
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <span className="font-mono font-medium text-foreground">
              {result.pagination.from + 1}–
              {Math.min(
                result.pagination.to + 1,
                result.pagination.totalCount
              )}
            </span>{" "}
            of{" "}
            <span className="font-mono font-medium text-foreground">
              {result.pagination.totalCount}
            </span>{" "}
            events
          </p>

          <div className="space-y-3">
            {result.events.map((ev) => {
              const meta = getAdminEventMeta(ev.eventType);
              return (
                <Card key={ev.id}>
                  <CardContent className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        {ev.assignmentRole && (
                          <Badge variant="outline" className="text-[11px]">
                            Role: {ev.assignmentRole}
                          </Badge>
                        )}
                      </div>
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatDateTime(ev.createdAt)} IST
                      </span>
                    </div>

                    <p className="text-sm text-foreground">
                      <span className="font-medium">{ev.actorName}</span>{" "}
                      recorded this action for{" "}
                      <Link
                        href={`/admin/shopkeepers/${ev.targetUserId}/assignments`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {ev.targetUserName}
                      </Link>
                      {ev.shopName ? (
                        <>
                          {" "}
                          on <span className="font-medium">{ev.shopName}</span>
                        </>
                      ) : null}
                      .
                    </p>

                    {ev.verificationNote && (
                      <p className="rounded-md border border-border bg-secondary/35 px-3 py-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          Decision note:{" "}
                        </span>
                        {ev.verificationNote}
                      </p>
                    )}

                    {ev.requestId && (
                      <div>
                        <Link
                          href={`/admin/shopkeeper-requests/${ev.requestId}`}
                          className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                        >
                          View associated application
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {result.pagination.totalPages > 1 && (
            <nav
              aria-label="Activity pagination"
              className="flex items-center justify-between gap-3 pt-2"
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                disabled={!result.pagination.hasPrev}
              >
                <Link
                  href={buildActivityHref(
                    activeType,
                    result.pagination.page - 1
                  )}
                  aria-disabled={!result.pagination.hasPrev}
                  className={
                    !result.pagination.hasPrev
                      ? "pointer-events-none opacity-50"
                      : undefined
                  }
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </Link>
              </Button>
              <span className="font-mono text-xs text-muted-foreground">
                Page {result.pagination.page} of {result.pagination.totalPages}
              </span>
              <Button
                asChild
                size="sm"
                variant="outline"
                disabled={!result.pagination.hasNext}
              >
                <Link
                  href={buildActivityHref(
                    activeType,
                    result.pagination.page + 1
                  )}
                  aria-disabled={!result.pagination.hasNext}
                  className={
                    !result.pagination.hasNext
                      ? "pointer-events-none opacity-50"
                      : undefined
                  }
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
