import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { requireRole } from "@/features/authorization/server";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";

/**
 * Shopkeeper portal layout shell.
 * Enforces active `shopkeeper` role AND at least one active non-archived shop
 * assignment before streaming any child route. Revoking a user's last active
 * assignment immediately denies access on the next request.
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

  const header = await getHeaderAccountSummary();
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader
        signedIn={header.signedIn}
        account={header.account}
        managementArea={header.managementArea}
      />
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
