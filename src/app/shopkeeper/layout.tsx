import type { ReactNode } from "react";
import { requireRole } from "@/features/authorization/server";

/**
 * Shopkeeper portal layout shell.
 * Access will be restricted to authenticated shopkeepers and scoped to assigned shops via RLS.
 */
export default async function ShopkeeperLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireRole("shopkeeper");
  return <div className="min-h-screen">{children}</div>;
}
