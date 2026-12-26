import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { requireShopAccess } from "@/features/authorization/server";
import { ShopOverviewView } from "@/features/shopkeeper/components/shop-overview-view";
import {
  getShopkeeperAssignedShopsOverview,
  getShopkeeperShopDashboardDetail,
} from "@/features/shopkeeper/lib/dashboard-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shop Overview | Shopkeeper Dashboard | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopkeeperShopOverviewPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = await params;
  await requireShopAccess(shopId);

  const [detailRes, overviewRes] = await Promise.all([
    getShopkeeperShopDashboardDetail(shopId),
    getShopkeeperAssignedShopsOverview(),
  ]);

  if (detailRes.status === "not_found") notFound();
  if (detailRes.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load shop overview"
          description={
            detailRes.status === "error"
              ? detailRes.errorMessage
              : "You do not have access to this shop."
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

  return (
    <ShopOverviewView
      shop={detailRes.shop}
      totalAssignedShops={
        overviewRes.status === "ok" ? overviewRes.shops.length : 1
      }
    />
  );
}
