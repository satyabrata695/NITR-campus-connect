import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";

/**
 * Public layout shell for unauthenticated campus discovery routes.
 * Mounts the shared SiteHeader (with responsive mobile drawer) and SiteFooter.
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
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
