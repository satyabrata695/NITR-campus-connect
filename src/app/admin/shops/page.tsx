import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Search,
  Star,
  Store,
  Users,
} from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";
import { requirePermission } from "@/features/authorization/server";
import { getAdminShopsDirectory } from "@/features/admin/lib/dashboard-server";
import { ShopLifecycleControls } from "@/features/admin/components/shop-lifecycle-controls";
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
  category?: string;
  publication?: string;
  verification?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.category && params.category !== "all")
    sp.set("category", params.category);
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
    category?: string;
    publication?: string;
    verification?: string;
    page?: string;
  }>;
}) {
  await requirePermission("admin:access");
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const category = params.category ?? "all";
  const publication = params.publication ?? "all";
  const verification = params.verification ?? "all";

  const result = await getAdminShopsDirectory({
    q,
    category: category !== "all" ? category : undefined,
    publication,
    verification,
    page: params.page,
  });

  const hasFilters =
    Boolean(q) ||
    category !== "all" ||
    publication !== "all" ||
    verification !== "all";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Campus management
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Campus shops
          </h1>
          <p className="text-sm text-muted-foreground">
            Create, edit, verify, publish, unpublish, archive, and restore
            campus shops. Only verified and published shops appear publicly.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/admin/shops/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add new shop</span>
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/shopkeepers">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Shopkeepers</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <form
            method="GET"
            action="/admin/shops"
            className="grid gap-3 md:grid-cols-12"
          >
            <div className="relative md:col-span-4">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Search by shop name or slug..."
                className="pl-9"
                aria-label="Search campus shops"
              />
            </div>

            <select
              name="category"
              defaultValue={category}
              aria-label="Filter by category"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring md:col-span-3"
            >
              <option value="all">All categories</option>
              {result.status === "ok" &&
                result.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
            </select>

            <select
              name="publication"
              defaultValue={publication}
              aria-label="Filter by publication status"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring md:col-span-2"
            >
              <option value="all">All visibility</option>
              <option value="published">Published</option>
              <option value="draft">Draft (private)</option>
              <option value="archived">Archived</option>
            </select>

            <select
              name="verification"
              defaultValue={verification}
              aria-label="Filter by verification status"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring md:col-span-2"
            >
              <option value="all">All verification</option>
              <option value="verified">Verified</option>
              <option value="unverified">Unverified</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>

            <div className="flex items-center gap-2 md:col-span-1">
              <Button type="submit" size="sm" className="w-full">
                Apply
              </Button>
            </div>
          </form>
          {hasFilters && (
            <div className="mt-2.5 flex justify-end">
              <Link
                href="/admin/shops"
                className="text-xs font-medium text-primary hover:underline"
              >
                Reset all filters
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {result.status !== "ok" ? (
        <ErrorState
          title="Unable to load campus shops"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
          action={
            <Button asChild size="sm">
              <Link href="/admin/shops">Try again</Link>
            </Button>
          }
        />
      ) : result.shops.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title={hasFilters ? "No matching shops" : "No campus shops yet"}
          description={
            hasFilters
              ? "Try clearing your search or adjusting the category, publication, or verification filters."
              : "Add your first campus shop listing to begin building the NIT Rourkela directory."
          }
          action={
            hasFilters ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/shops">Reset filters</Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href="/admin/shops/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add new shop</span>
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing{" "}
              <strong className="font-mono text-foreground">
                {result.pagination.from + 1}–
                {Math.min(
                  result.pagination.from + result.shops.length,
                  result.pagination.totalCount
                )}
              </strong>{" "}
              of{" "}
              <strong className="font-mono text-foreground">
                {result.pagination.totalCount}
              </strong>{" "}
              {result.pagination.totalCount === 1 ? "shop" : "shops"}
            </span>
          </div>

          {/* Desktop management table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Shop</th>
                    <th className="px-4 py-3 font-medium">
                      Categories &amp; Location
                    </th>
                    <th className="px-4 py-3 font-medium">Visibility</th>
                    <th className="px-4 py-3 font-medium">Shopkeepers</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Manage &amp; Lifecycle
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.shops.map((s) => {
                    const pubMeta = getShopPublicationMeta(
                      s.publicationStatus,
                      s.verificationStatus
                    );
                    return (
                      <tr key={s.id} className="hover:bg-secondary/20">
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-1.5 font-medium text-foreground">
                            <Link
                              href={`/admin/shops/${s.id}/edit`}
                              className="hover:text-primary hover:underline"
                            >
                              {s.name}
                            </Link>
                            {s.isFeatured && (
                              <Star
                                className="h-3.5 w-3.5 shrink-0 fill-accent text-accent"
                                aria-label="Featured shop"
                              />
                            )}
                            {pubMeta.isPubliclyDiscoverable && (
                              <Link
                                href={PUBLIC_ROUTES.SHOP_DETAIL(s.slug)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-muted-foreground hover:text-primary"
                                aria-label={`Preview public page for ${s.name}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            /{s.slug}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Updated {formatDate(s.updatedAt)}
                          </p>
                        </td>

                        <td className="px-4 py-3 align-top text-xs">
                          <p className="font-medium text-foreground">
                            {formatShopTypeLabel(s.shopType)}
                          </p>
                          {s.categoryNames.length > 0 && (
                            <p className="mt-0.5 text-muted-foreground">
                              {s.categoryNames.join(" · ")}
                            </p>
                          )}
                          {s.locationLabel && (
                            <p className="mt-0.5 text-muted-foreground">
                              {s.locationLabel}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant={pubMeta.publicationVariant}>
                              {pubMeta.publicationLabel}
                            </Badge>
                            <Badge variant={pubMeta.verificationVariant}>
                              {pubMeta.verificationLabel}
                            </Badge>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top text-xs">
                          {s.assignedShopkeepers.length === 0 ? (
                            <Link
                              href="/admin/shopkeepers"
                              className="text-muted-foreground hover:text-primary hover:underline"
                            >
                              Unassigned
                            </Link>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {s.assignedShopkeepers.map((k) => (
                                <Link
                                  key={k.userId}
                                  href={`/admin/shopkeepers/${k.userId}/assignments`}
                                  className="rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-foreground hover:border-primary/40 hover:text-primary"
                                >
                                  {k.name}
                                </Link>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                            >
                              <Link href={`/admin/shops/${s.id}/edit`}>
                                <Pencil
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Edit</span>
                              </Link>
                            </Button>
                            <ShopLifecycleControls
                              shopId={s.id}
                              shopName={s.name}
                              publicationStatus={s.publicationStatus}
                              verificationStatus={s.verificationStatus}
                              compact
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & tablet cards */}
          <div className="space-y-3 lg:hidden">
            {result.shops.map((s) => {
              const pubMeta = getShopPublicationMeta(
                s.publicationStatus,
                s.verificationStatus
              );
              return (
                <Card key={s.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/admin/shops/${s.id}/edit`}
                            className="font-heading text-base font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {s.name}
                          </Link>
                          {s.isFeatured && (
                            <Star
                              className="h-3.5 w-3.5 fill-accent text-accent"
                              aria-label="Featured"
                            />
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatShopTypeLabel(s.shopType)} ·{" "}
                          <span className="font-mono">/{s.slug}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={pubMeta.publicationVariant}>
                          {pubMeta.publicationLabel}
                        </Badge>
                        <Badge variant={pubMeta.verificationVariant}>
                          {pubMeta.verificationLabel}
                        </Badge>
                      </div>
                    </div>

                    {s.categoryNames.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {s.categoryNames.join(" · ")}
                      </p>
                    )}

                    {s.locationLabel && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{s.locationLabel}</span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                      <span className="text-muted-foreground">
                        {s.assignedShopkeepers.length > 0
                          ? `Assigned: ${s.assignedShopkeepers.map((k) => k.name).join(", ")}`
                          : "Unassigned"}
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {formatDate(s.updatedAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                      >
                        <Link href={`/admin/shops/${s.id}/edit`}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit &amp; Photos</span>
                        </Link>
                      </Button>
                      {pubMeta.isPubliclyDiscoverable && (
                        <Button
                          asChild
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2.5 text-xs"
                        >
                          <Link
                            href={PUBLIC_ROUTES.SHOP_DETAIL(s.slug)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Preview</span>
                          </Link>
                        </Button>
                      )}
                      <ShopLifecycleControls
                        shopId={s.id}
                        shopName={s.name}
                        publicationStatus={s.publicationStatus}
                        verificationStatus={s.verificationStatus}
                        compact
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {result.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-xs text-muted-foreground">
                Page{" "}
                <strong className="font-mono text-foreground">
                  {result.pagination.page}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-foreground">
                  {result.pagination.totalPages}
                </strong>
              </p>
              <div className="flex items-center gap-2">
                {result.pagination.hasPrev ? (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={buildShopsHref({
                        q,
                        category,
                        publication,
                        verification,
                        page: result.pagination.page - 1,
                      })}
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
                {result.pagination.hasNext ? (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={buildShopsHref({
                        q,
                        category,
                        publication,
                        verification,
                        page: result.pagination.page + 1,
                      })}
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
    </div>
  );
}
