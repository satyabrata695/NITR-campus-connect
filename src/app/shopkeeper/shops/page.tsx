import Link from "next/link";
import {
  ArrowRight,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Store,
} from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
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
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import {
  formatShopTypeLabel,
  getShopPublicationMeta,
} from "@/features/shopkeeper/lib/dashboard-helpers";
import { getShopkeeperAssignedShopsOverview } from "@/features/shopkeeper/lib/dashboard-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Shops | Shopkeeper Dashboard | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopkeeperMyShopsPage() {
  const result = await getShopkeeperAssignedShopsOverview();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Assigned businesses
        </p>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          My Shops
        </h1>
        <p className="text-sm text-muted-foreground">
          Only campus shops actively assigned to your account appear here.
          Select a shop to view its overview or manage photographs.
        </p>
      </div>

      {result.status === "error" ? (
        <ErrorState
          title="Unable to load your shops"
          description={result.errorMessage}
          action={
            <Button asChild size="sm">
              <Link href="/shopkeeper/shops">Try again</Link>
            </Button>
          }
        />
      ) : result.status !== "ok" || result.shops.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title="No assigned shops"
          description="Ask an administrator to assign your campus shop or check your submitted requests."
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/account/shopkeeper-requests">
                View my requests
              </Link>
            </Button>
          }
        />
      ) : (
        <div
          className={
            result.shops.length === 1
              ? "grid max-w-2xl gap-6"
              : "grid gap-6 md:grid-cols-2"
          }
        >
          {result.shops.map((shop) => {
            const pub = getShopPublicationMeta(
              shop.publicationStatus,
              shop.verificationStatus
            );
            return (
              <Card key={shop.shopId} className="flex flex-col overflow-hidden">
                <div className="relative aspect-[16/9] w-full border-b border-border bg-secondary">
                  <AuthorizedImage
                    src={shop.coverImageUrl}
                    alt={shop.coverImageAlt ?? `${shop.name} cover`}
                    fallbackLabel={shop.name}
                    fallbackSublabel="No cover photograph yet"
                  />
                  <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    <Badge variant={pub.publicationVariant}>
                      {pub.publicationLabel}
                    </Badge>
                    <Badge variant={pub.verificationVariant}>
                      {pub.verificationLabel}
                    </Badge>
                  </div>
                </div>

                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="font-heading text-xl">
                        {shop.name}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {formatShopTypeLabel(shop.shopType)}
                        {shop.categoryNames.length > 0
                          ? ` · ${shop.categoryNames.join(", ")}`
                          : ""}
                      </CardDescription>
                    </div>
                    <OpeningStatusBadge
                      status={shop.effectiveStatus.status}
                      label={shop.effectiveStatus.label}
                    />
                  </div>
                </CardHeader>

                <CardContent className="mt-auto space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{shop.locationLabel || "Location not set"}</span>
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                      Role: {shop.assignmentRole}
                    </Badge>
                  </div>

                  {!pub.isPubliclyDiscoverable && (
                    <p className="rounded-md border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                      Hidden from public directory until verified and published
                      by an administrator.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button asChild size="sm">
                      <Link href={`/shopkeeper/shops/${shop.shopId}`}>
                        <span>Open overview</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/shopkeeper/shops/${shop.shopId}/media`}>
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                        <span>Photos</span>
                      </Link>
                    </Button>
                    {pub.isPubliclyDiscoverable && (
                      <Button asChild size="sm" variant="ghost">
                        <Link href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}>
                          <span>Public page</span>
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
