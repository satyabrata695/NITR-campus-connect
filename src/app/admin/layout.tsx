import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { requireRole } from "@/features/authorization/server";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";

/**
 * Admin dashboard layout shell.
 * Enforces active platform administrator role before streaming any child route.
 */
export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireRole("admin");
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
