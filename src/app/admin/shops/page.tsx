import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  Search,
  Store,
} from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";
import { requirePermission } from "@/features/authorization/server";
import { getAdminShopsDirectory } from "@/features/admin/lib/dashboard-server";
import {
  formatShopTypeLabel,
  getShopPublicationMeta,
} from "@/features/shopkeeper/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Campus Shops | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function buildShopsHref(params: {
  q?: string;
  publication?: string;
  verification?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.publication && params.publication !== "all")
    sp.set("publication", params.publication);
  if (params.verification && params.verification !== "all")
    sp.set("verification", params.verification);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/admin/shops?${qs}` : "/admin/shops";
}

export default async function AdminShopsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    publication?: string;
    verification?: string;
    page?: string;
  }>;
}) {
  await requirePermission("admin:access");
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const publication = params.publication ?? "all";
  const verification = params.verification ?? "all";

  const result = await getAdminShopsDirectory({
    q,
    publication,
    verification,
    page: params.page,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Campus management
        </p>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Campus shops
        </h1>
        <p className="text-sm text-muted-foreground">
          Administrative inspection directory including both public listings and
          private drafts. Complete shop creation, editing, and publishing
          controls launch in Step 20.
        </p>
      </div>

      {/* Filters */}
      <form
        action="/admin/shops"
        method="GET"
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search by shop name or slug…"
            className="pl-9"
          />
        </div>

        <select
          name="publication"
          aria-label="Filter by publication state"
          defaultValue={publication}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        >
          <option value="all">All visibility</option>
          <option value="published">Published</option>
          <option value="draft">Draft (private)</option>
          <option value="archived">Archived</option>
        </select>

        <select
          name="verification"
          aria-label="Filter by verification state"
          defaultValue={verification}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        >
          <option value="all">All verification</option>
          <option value="verified">Verified</option>
          <option value="unverified">Unverified</option>
          <option value="pending">Pending</option>
          <option value="rejected">Rejected</option>
        </select>

        <div className="flex items-center gap-2">
          <Button type="submit" size="sm">
            Apply
          </Button>
          {(q || publication !== "all" || verification !== "all") && (
            <Button asChild type="button" size="sm" variant="ghost">
              <Link href="/admin/shops">Reset</Link>
            </Button>
          )}
        </div>
      </form>

      {result.status !== "ok" ? (
        <ErrorState
          title="Unable to load campus shops"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
        />
      ) : result.shops.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title="No shops found"
          description={
            q || publication !== "all" || verification !== "all"
              ? "Try adjusting your search or filter criteria."
              : "No campus shop records exist yet. Draft shops can be created when approving proposed-shop applications or once Step 20 launches."
          }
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
            shops
          </p>

          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Shop</th>
                    <th className="px-4 py-3 font-medium">Type &amp; Location</th>
                    <th className="px-4 py-3 font-medium">Visibility</th>
                    <th className="px-4 py-3 font-medium">Assigned Shopkeepers</th>
                    <th className="px-4 py-3 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.shops.map((shop) => {
                    const pub = getShopPublicationMeta(
                      shop.publicationStatus,
                      shop.verificationStatus
                    );
                    return (
                      <tr key={shop.id} className="hover:bg-secondary/20">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-heading font-semibold text-foreground">
                              {shop.name}
                            </span>
                            {pub.isPubliclyDiscoverable && (
                              <Link
                                href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                                aria-label={`View public page for ${shop.name}`}
                                className="text-primary hover:underline"
                              >
                                <ExternalLink
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            /{shop.slug}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-foreground">
                            {formatShopTypeLabel(shop.shopType)}
                            {shop.categoryNames.length > 0
                              ? ` · ${shop.categoryNames.join(", ")}`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-muted-foreground">
                            {shop.locationLabel || "Location not set"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant={pub.publicationVariant}>
                              {pub.publicationLabel}
                            </Badge>
                            <Badge variant={pub.verificationVariant}>
                              {pub.verificationLabel}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {shop.assignedShopkeepers.length === 0 ? (
                            <span className="text-muted-foreground">
                              Unassigned
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {shop.assignedShopkeepers.map((k) => (
                                <Link
                                  key={k.userId}
                                  href={`/admin/shopkeepers/${k.userId}/assignments`}
                                  className="rounded-full border border-border bg-secondary/40 px-2.5 py-0.5 font-medium text-foreground hover:border-primary/40"
                                >
                                  {k.name}
                                </Link>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {formatDate(shop.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile / tablet cards */}
          <div className="space-y-3 lg:hidden">
            {result.shops.map((shop) => {
              const pub = getShopPublicationMeta(
                shop.publicationStatus,
                shop.verificationStatus
              );
              return (
                <Card key={shop.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-heading text-base font-semibold text-foreground">
                          {shop.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatShopTypeLabel(shop.shopType)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={pub.publicationVariant}>
                          {pub.publicationLabel}
                        </Badge>
                        <Badge variant={pub.verificationVariant}>
                          {pub.verificationLabel}
                        </Badge>
                      </div>
                    </div>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{shop.locationLabel || "Location not set"}</span>
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                      <span className="text-muted-foreground">
                        {shop.assignedShopkeepers.length > 0
                          ? `Assigned: ${shop.assignedShopkeepers.map((k) => k.name).join(", ")}`
                          : "Unassigned"}
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {formatDate(shop.updatedAt)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {result.pagination.totalPages > 1 && (
            <nav
              aria-label="Shops pagination"
              className="flex items-center justify-between gap-3 pt-2"
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                disabled={!result.pagination.hasPrev}
              >
                <Link
                  href={buildShopsHref({
                    q,
                    publication,
                    verification,
                    page: result.pagination.page - 1,
                  })}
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
                  href={buildShopsHref({
                    q,
                    publication,
                    verification,
                    page: result.pagination.page + 1,
                  })}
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
