import Link from "next/link";
import { ChevronLeft, ChevronRight, History, Store, Users } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requirePermission } from "@/features/authorization/server";
import {
  ADMIN_EVENT_TYPES,
  getAdminEventMeta,
} from "@/features/admin/lib/dashboard-helpers";
import {
  getAdminActivityHistory,
  getAdminShopAuditHistory,
} from "@/features/admin/lib/dashboard-server";
import {
  SHOP_ADMIN_EVENT_TYPES,
  getShopAdminEventMeta,
} from "@/features/admin/lib/shop-management-validation";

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

function buildActivityHref(scope: "shopkeepers" | "shops", eventType: string, page?: number) {
  const sp = new URLSearchParams();
  if (scope === "shops") sp.set("scope", "shops");
  if (eventType && eventType !== "all") sp.set("type", eventType);
  if (page && page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/activity?${qs}` : "/admin/activity";
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; type?: string; page?: string }>;
}) {
  await requirePermission("admin:access");
  const params = await searchParams;
  const scope: "shopkeepers" | "shops" =
    params.scope === "shops" ? "shops" : "shopkeepers";
  const activeType = params.type ?? "all";

  const keeperResult =
    scope === "shopkeepers"
      ? await getAdminActivityHistory({
          eventType: activeType,
          page: params.page,
        })
      : null;

  const shopResult =
    scope === "shops"
      ? await getAdminShopAuditHistory({
          eventType: activeType,
          page: params.page,
        })
      : null;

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
          Read-only, append-only audit trail for shopkeeper onboarding and
          campus shop lifecycle management. Events cannot be modified or deleted.
        </p>
      </div>

      {/* Audit scope tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <Link
          href="/admin/activity"
          aria-current={scope === "shopkeepers" ? "page" : undefined}
          className={
            scope === "shopkeepers"
              ? "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground"
              : "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          }
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Shopkeeper onboarding &amp; assignments</span>
        </Link>
        <Link
          href="/admin/activity?scope=shops"
          aria-current={scope === "shops" ? "page" : undefined}
          className={
            scope === "shops"
              ? "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground"
              : "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          }
        >
          <Store className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Shop management &amp; lifecycle</span>
        </Link>
      </div>

      {/* Event type filter chips */}
      <nav
        aria-label="Filter administrative events"
        className="flex flex-wrap items-center gap-1.5"
      >
        <Link
          href={buildActivityHref(scope, "all")}
          aria-current={activeType === "all" ? "page" : undefined}
          className={
            activeType === "all"
              ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
              : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          }
        >
          All events
        </Link>
        {(scope === "shopkeepers"
          ? ADMIN_EVENT_TYPES
          : SHOP_ADMIN_EVENT_TYPES
        ).map((type) => {
          const meta =
            scope === "shopkeepers"
              ? getAdminEventMeta(type)
              : getShopAdminEventMeta(type);
          const selected = activeType === type;
          return (
            <Link
              key={type}
              href={buildActivityHref(scope, type)}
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

      {/* Shopkeeper Events Scope */}
      {scope === "shopkeepers" && keeperResult && (
        <>
          {keeperResult.status !== "ok" ? (
            <ErrorState
              title="Unable to load administrative history"
              description={
                keeperResult.status === "error"
                  ? keeperResult.errorMessage
                  : "Administrator authorization required."
              }
              action={
                <Button asChild size="sm">
                  <Link href="/admin/activity">Try again</Link>
                </Button>
              }
            />
          ) : keeperResult.events.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" aria-hidden="true" />}
              title={
                activeType !== "all"
                  ? "No matching activity events"
                  : "No shopkeeper audit events recorded yet"
              }
              description={
                activeType !== "all"
                  ? "No recorded events match this event type filter."
                  : "Approvals, rejections, assignments, and revocations performed through Step 16 workflows will appear here."
              }
              action={
                activeType !== "all" ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/admin/activity">Show all events</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="text-xs text-muted-foreground">
                Showing{" "}
                <strong className="font-mono text-foreground">
                  {keeperResult.pagination.from + 1}–
                  {Math.min(
                    keeperResult.pagination.from + keeperResult.events.length,
                    keeperResult.pagination.totalCount
                  )}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-foreground">
                  {keeperResult.pagination.totalCount}
                </strong>{" "}
                {keeperResult.pagination.totalCount === 1 ? "event" : "events"}
              </div>

              <div className="space-y-3">
                {keeperResult.events.map((ev) => {
                  const meta = getAdminEventMeta(ev.eventType);
                  return (
                    <Card key={ev.id}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            {ev.assignmentRole && (
                              <Badge variant="outline" className="capitalize">
                                {ev.assignmentRole}
                              </Badge>
                            )}
                          </div>
                          <span className="font-mono text-xs text-muted-foreground">
                            {formatDateTime(ev.createdAt)} IST
                          </span>
                        </div>

                        <p className="text-sm text-foreground">
                          <span className="font-medium">{ev.actorName}</span>{" "}
                          recorded{" "}
                          <span className="font-medium">
                            {meta.label.toLowerCase()}
                          </span>{" "}
                          for{" "}
                          <Link
                            href={`/admin/shopkeepers/${ev.targetUserId}/assignments`}
                            className="font-medium text-primary hover:underline"
                          >
                            {ev.targetUserName}
                          </Link>
                          {ev.shopName ? (
                            <>
                              {" "}
                              on{" "}
                              <span className="font-medium">{ev.shopName}</span>
                            </>
                          ) : null}
                          .
                        </p>

                        {ev.verificationNote && (
                          <p className="rounded-md bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                            Note: {ev.verificationNote}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {keeperResult.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-muted-foreground">
                    Page{" "}
                    <strong className="font-mono text-foreground">
                      {keeperResult.pagination.page}
                    </strong>{" "}
                    of{" "}
                    <strong className="font-mono text-foreground">
                      {keeperResult.pagination.totalPages}
                    </strong>
                  </p>
                  <div className="flex items-center gap-2">
                    {keeperResult.pagination.hasPrev ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildActivityHref(
                            "shopkeepers",
                            activeType,
                            keeperResult.pagination.page - 1
                          )}
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          <span>Previous</span>
                        </Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Previous</span>
                      </Button>
                    )}
                    {keeperResult.pagination.hasNext ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildActivityHref(
                            "shopkeepers",
                            activeType,
                            keeperResult.pagination.page + 1
                          )}
                        >
                          <span>Next</span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        <span>Next</span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Shop Lifecycle Events Scope */}
      {scope === "shops" && shopResult && (
        <>
          {shopResult.status !== "ok" ? (
            <ErrorState
              title="Unable to load shop audit history"
              description={
                shopResult.status === "error"
                  ? shopResult.errorMessage
                  : "Administrator authorization required."
              }
              action={
                <Button asChild size="sm">
                  <Link href="/admin/activity?scope=shops">Try again</Link>
                </Button>
              }
            />
          ) : shopResult.events.length === 0 ? (
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title={
                activeType !== "all"
                  ? "No matching shop audit events"
                  : "No shop lifecycle events recorded yet"
              }
              description={
                activeType !== "all"
                  ? "No shop events match this filter."
                  : "Shop creations, edits, verifications, publications, unpublications, archives, and restorations appear here."
              }
              action={
                activeType !== "all" ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/admin/activity?scope=shops">
                      Show all shop events
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="text-xs text-muted-foreground">
                Showing{" "}
                <strong className="font-mono text-foreground">
                  {shopResult.pagination.from + 1}–
                  {Math.min(
                    shopResult.pagination.from + shopResult.events.length,
                    shopResult.pagination.totalCount
                  )}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-foreground">
                  {shopResult.pagination.totalCount}
                </strong>{" "}
                {shopResult.pagination.totalCount === 1 ? "event" : "events"}
              </div>

              <div className="space-y-3">
                {shopResult.events.map((ev) => {
                  const meta = getShopAdminEventMeta(ev.eventType);
                  return (
                    <Card key={ev.id}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            {ev.newPublicationStatus && (
                              <Badge variant="outline" className="capitalize">
                                {ev.newPublicationStatus}
                              </Badge>
                            )}
                            {ev.newVerificationStatus && (
                              <Badge variant="outline" className="capitalize">
                                {ev.newVerificationStatus}
                              </Badge>
                            )}
                          </div>
                          <span className="font-mono text-xs text-muted-foreground">
                            {formatDateTime(ev.createdAt)} IST
                          </span>
                        </div>

                        <p className="text-sm text-foreground">
                          <span className="font-medium">{ev.actorName}</span>{" "}
                          recorded{" "}
                          <span className="font-medium">
                            {meta.label.toLowerCase()}
                          </span>{" "}
                          for{" "}
                          <Link
                            href={`/admin/shops/${ev.shopId}/edit`}
                            className="font-medium text-primary hover:underline"
                          >
                            {ev.shopName}
                          </Link>
                          .
                        </p>

                        {ev.note && (
                          <p className="rounded-md bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                            Note: {ev.note}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {shopResult.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-muted-foreground">
                    Page{" "}
                    <strong className="font-mono text-foreground">
                      {shopResult.pagination.page}
                    </strong>{" "}
                    of{" "}
                    <strong className="font-mono text-foreground">
                      {shopResult.pagination.totalPages}
                    </strong>
                  </p>
                  <div className="flex items-center gap-2">
                    {shopResult.pagination.hasPrev ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildActivityHref(
                            "shops",
                            activeType,
                            shopResult.pagination.page - 1
                          )}
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          <span>Previous</span>
                        </Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Previous</span>
                      </Button>
                    )}
                    {shopResult.pagination.hasNext ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildActivityHref(
                            "shops",
                            activeType,
                            shopResult.pagination.page + 1
                          )}
                        >
                          <span>Next</span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        <span>Next</span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
