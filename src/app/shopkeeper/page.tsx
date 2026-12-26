import Link from "next/link";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { ShopOverviewView } from "@/features/shopkeeper/components/shop-overview-view";
import {
  getShopkeeperAssignedShopsOverview,
  getShopkeeperShopDashboardDetail,
} from "@/features/shopkeeper/lib/dashboard-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shopkeeper Dashboard | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopkeeperOverviewPage() {
  const overviewRes = await getShopkeeperAssignedShopsOverview();

  if (overviewRes.status === "error") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load your dashboard"
          description={overviewRes.errorMessage}
          action={
            <Button asChild size="sm">
              <Link href="/shopkeeper">Try again</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (overviewRes.status !== "ok" || overviewRes.shops.length === 0) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <EmptyState
          title="No active assigned shops"
          description="You do not currently have an active non-archived shop assigned to your account."
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/account">Back to your account</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const primaryShop = overviewRes.shops[0]!;
  const detailRes = await getShopkeeperShopDashboardDetail(primaryShop.shopId);

  if (detailRes.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load shop overview"
          description={
            detailRes.status === "error"
              ? detailRes.errorMessage
              : "This shop is not currently accessible."
          }
          action={
            <Button asChild size="sm">
              <Link href="/shopkeeper/shops">View my shops</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <ShopOverviewView
      shop={detailRes.shop}
      totalAssignedShops={overviewRes.shops.length}
    />
  );
}
