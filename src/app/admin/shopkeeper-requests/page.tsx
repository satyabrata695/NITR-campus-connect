import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ClipboardList,
  Search,
  User,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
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
import { requirePermission } from "@/features/authorization/server";
import { getAdminShopkeeperRequests } from "@/features/admin/lib/approvals-server";
import { getRequestStatusMeta } from "@/features/shopkeeper/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shopkeeper Applications | Administration | NITR Campus Connect",
  robots: { index: false },
};

const STATUS_TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "all", label: "All" },
] as const;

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

export default async function AdminShopkeeperRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requirePermission("shopkeepers:review-requests");
  const params = await searchParams;
  const activeStatus =
    params.status &&
    ["all", "pending", "approved", "rejected", "withdrawn"].includes(
      params.status
    )
      ? params.status
      : "pending";
  const query = (params.q ?? "").trim();

  const result = await getAdminShopkeeperRequests({
    status: activeStatus,
    q: query,
  });

  return (
    <PageContainer size="lg" spacing="lg">
      <div className="space-y-8">
        <div className="space-y-4">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to administration</span>
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Shopkeeper verification
              </p>
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Shopkeeper applications
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Review self-service shopkeeper applications, verify ownership,
                and assign campus shops.
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="w-fit">
              <Link href="/admin/shopkeepers">
                <span>Invited accounts &amp; assignments</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Filter tabs & search */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <nav
            aria-label="Filter applications by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {STATUS_TABS.map((tab) => {
              const count =
                result.status === "ok" ? result.counts[tab.key] : null;
              const isSelected = activeStatus === tab.key;
              const href = query
                ? `/admin/shopkeeper-requests?status=${tab.key}&q=${encodeURIComponent(query)}`
                : `/admin/shopkeeper-requests?status=${tab.key}`;
              return (
                <Link
                  key={tab.key}
                  href={href}
                  aria-current={isSelected ? "page" : undefined}
                  className={
                    isSelected
                      ? "inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                      : "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }
                >
                  <span>{tab.label}</span>
                  {count !== null && (
                    <span className="font-mono text-[11px] opacity-85">
                      ({count})
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <form
            action="/admin/shopkeeper-requests"
            method="GET"
            className="flex w-full max-w-xs items-center gap-2"
          >
            <input type="hidden" name="status" value={activeStatus} />
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search applicant or shop…"
                className="pl-9"
              />
            </div>
            <Button type="submit" size="sm" variant="outline">
              Search
            </Button>
          </form>
        </div>

        {result.status === "error" ? (
          <ErrorState
            title="Unable to load applications"
            description={result.errorMessage}
          />
        ) : result.requests.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
            title={
              query
                ? `No matching applications for "${query}"`
                : `No ${activeStatus === "all" ? "" : activeStatus + " "}applications`
            }
            description="Applications submitted via /shopkeeper-request will appear here automatically."
          />
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Showing{" "}
              <span className="font-mono font-medium text-foreground">
                {result.requests.length}
              </span>{" "}
              {result.requests.length === 1 ? "application" : "applications"}
            </p>
            {result.requests.map((req) => {
              const statusMeta = getRequestStatusMeta(req.requestStatus);
              return (
                <Card key={req.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="font-heading text-lg">
                            {req.shopName}
                          </CardTitle>
                          <Badge variant="outline" className="text-[11px]">
                            {req.isNewShopRequest
                              ? "Proposed new shop"
                              : "Existing shop"}
                          </Badge>
                        </div>
                        <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="font-medium text-foreground">
                              {req.requesterName}
                            </span>
                            <span>({req.requesterAccountStatus})</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Submitted {formatDateTime(req.createdAt)}</span>
                          </span>
                        </CardDescription>
                      </div>
                      <Badge variant={statusMeta.variant}>
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <p className="line-clamp-2 max-w-2xl text-sm text-muted-foreground">
                      {req.message || "No additional note provided."}
                    </p>
                    <Button asChild size="sm" className="w-fit shrink-0">
                      <Link href={`/admin/shopkeeper-requests/${req.id}`}>
                        <span>
                          {req.requestStatus === "pending"
                            ? "Review application"
                            : "View details"}
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
