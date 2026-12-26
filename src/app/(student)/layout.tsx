import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { requireUser } from "@/features/auth/lib/server";
import { requireActiveAccount } from "@/features/authorization/server";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";
import { serverEnv } from "@/lib/env.server";

/**
 * Authenticated student/member account layout shell.
 * Enforces authentication and active account status before streaming child routes,
 * and shares the main responsive SiteHeader and SiteFooter with public routes.
 */
export default async function StudentLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireUser("/account");
  if (serverEnv.AUTHORIZATION_CONTEXT_READY === "true") {
    await requireActiveAccount("/account");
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
