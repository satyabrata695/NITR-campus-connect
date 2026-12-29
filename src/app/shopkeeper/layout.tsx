import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireRole } from "@/features/authorization/server";
import {
  ShopkeeperDashboardShell,
  type SwitcherShopOption,
} from "@/features/shopkeeper/components/shopkeeper-dashboard-shell";
import { getShopkeeperAssignedShopsOverview } from "@/features/shopkeeper/lib/dashboard-server";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";

/**
 * Shopkeeper dashboard shell layout.
 * Enforces active `shopkeeper` role AND at least one active non-archived shop
 * assignment before streaming any child route.
 */
export default async function ShopkeeperLayout({
  children,
}: {
  children: ReactNode;
}) {
  const context = await requireRole("shopkeeper");
  const hasActiveAssignment = context.assignments.some(
    (a) => a.publication_status !== "archived"
  );
  if (!hasActiveAssignment) {
    redirect("/access-denied");
  }

  const [overviewRes, header] = await Promise.all([
    getShopkeeperAssignedShopsOverview(),
    getHeaderAccountSummary(),
  ]);

  const switcherShops: SwitcherShopOption[] =
    overviewRes.status === "ok"
      ? overviewRes.shops.map((s) => ({
          shopId: s.shopId,
          name: s.name,
          publicationStatus: s.publicationStatus,
          verificationStatus: s.verificationStatus,
          assignmentRole: s.assignmentRole,
        }))
      : [];

  return (
    <ShopkeeperDashboardShell
      userId={context.user_id}
      shops={switcherShops}
      account={
        header.account ?? {
          displayName: "Shopkeeper",
          initials: "SK",
          avatarUrl: null,
        }
      }
    >
      {children}
    </ShopkeeperDashboardShell>
  );
}
