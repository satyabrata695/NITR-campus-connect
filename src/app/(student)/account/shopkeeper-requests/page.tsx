import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Clock,
  ExternalLink,
  Plus,
  Store,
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
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { getCurrentUserShopkeeperRequests } from "@/features/shopkeeper/lib/requests-server";
import { getRequestStatusMeta } from "@/features/shopkeeper/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shopkeeper requests | NITR Campus Connect",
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

export default async function AccountShopkeeperRequestsPage() {
  const result = await getCurrentUserShopkeeperRequests();

  return (
    <PageContainer size="md" spacing="lg">
      <div className="space-y-8">
        <div className="space-y-4">
          <Link
            href="/account"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to your account</span>
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Shopkeeper onboarding
              </p>
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Your shopkeeper requests
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track applications you have submitted to manage a campus shop.
              </p>
            </div>
            <Button asChild size="sm" className="w-fit">
              <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New request</span>
              </Link>
            </Button>
          </div>
        </div>

        <div
          role="note"
          className="rounded-xl border border-border bg-secondary/45 px-4 py-3 text-sm text-muted-foreground"
        >
          Submitted applications are stored securely and await administrator
          review. Pending requests do not grant shopkeeper portal access until
          approved and assigned by an administrator.
        </div>

        {result.status === "error" ? (
          <ErrorState
            title="Unable to load your requests"
            description={result.errorMessage}
            action={
              <Button asChild size="sm">
                <Link href="/account/shopkeeper-requests">Try again</Link>
              </Button>
            }
          />
        ) : result.status === "ok" && result.requests.length === 0 ? (
          <EmptyState
            icon={<Store className="h-5 w-5" aria-hidden="true" />}
            title="No shopkeeper requests yet"
            description="If you own or manage a shop on campus, submit an application to request management access."
            action={
              <Button asChild>
                <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                  Request shopkeeper access
                </Link>
              </Button>
            }
          />
        ) : result.status === "ok" ? (
          <div className="space-y-4">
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
                              : "Listed campus shop"}
                          </Badge>
                        </div>
                        <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <Calendar
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Submitted {formatDateTime(req.createdAt)}</span>
                          </span>
                          {req.reviewedAt && (
                            <span className="inline-flex items-center gap-1">
                              <Clock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Reviewed {formatDateTime(req.reviewedAt)}</span>
                            </span>
                          )}
                        </CardDescription>
                      </div>
                      <Badge variant={statusMeta.variant}>
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {req.message && (
                      <div className="rounded-lg border border-border bg-secondary/30 p-3 text-sm whitespace-pre-line text-foreground">
                        {req.message}
                      </div>
                    )}

                    {req.requestStatus === "pending" && (
                      <p className="text-xs text-muted-foreground">
                        Awaiting future administrator review and shop assignment.
                      </p>
                    )}

                    {req.requestStatus === "rejected" && req.rejectionReason && (
                      <div
                        role="note"
                        className="rounded-lg border border-destructive-border bg-destructive-subtle/50 p-3 text-sm text-destructive"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wide">
                          Review note
                        </p>
                        <p className="mt-1">{req.rejectionReason}</p>
                      </div>
                    )}

                    {req.shopSlug && (
                      <div className="pt-1">
                        <Link
                          href={PUBLIC_ROUTES.SHOP_DETAIL(req.shopSlug)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                        >
                          <span>View public shop listing</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : null}
      </div>
    </PageContainer>
  );
}
