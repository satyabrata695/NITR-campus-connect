import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";

/**
 * Public layout shell for unauthenticated campus discovery routes.
 * Mounts the shared SiteHeader (with responsive mobile drawer) and SiteFooter.
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const context = user && serverEnv.AUTHORIZATION_CONTEXT_READY === "true" ? await getCurrentAuthorizationContext() : null;
  const managementArea = context?.account_status === "active" && context.role === "admin" ? "admin" : context?.account_status === "active" && context.role === "shopkeeper" && context.assignments.some(a => a.publication_status !== "archived") ? "shopkeeper" : undefined;
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader signedIn={Boolean(user)} managementArea={managementArea} />
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
