import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireShopAccess } from "@/features/authorization/server";
import { ShopGalleryManager } from "@/features/shopkeeper/components/shop-gallery-manager";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import { getShopkeeperShopDashboardDetail } from "@/features/shopkeeper/lib/dashboard-server";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Photos & Gallery | Shopkeeper Dashboard | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopMediaPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = await params;
  await requireShopAccess(shopId);

  const detailRes = await getShopkeeperShopDashboardDetail(shopId);
  if (detailRes.status === "not_found") notFound();
  if (detailRes.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load shop photographs"
          description={
            detailRes.status === "error"
              ? detailRes.errorMessage
              : "You do not have access to manage photographs for this shop."
          }
          action={
            <Button asChild size="sm">
              <Link href="/shopkeeper/shops">Back to my shops</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { shop } = detailRes;
  const pub = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-3">
        <Link
          href={`/shopkeeper/shops/${shop.shopId}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to {shop.name} overview</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Photos &amp; Gallery
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload, replace, delete, or choose the cover photograph for{" "}
              <span className="font-medium text-foreground">{shop.name}</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={pub.publicationVariant}>{pub.publicationLabel}</Badge>
            <Badge variant={pub.verificationVariant}>
              {pub.verificationLabel}
            </Badge>
          </div>
        </div>
      </div>

      <ShopGalleryManager
        shopId={shop.shopId}
        shopName={shop.name}
        isPubliclyDiscoverable={pub.isPubliclyDiscoverable}
        media={shop.media}
      />
    </div>
  );
}
