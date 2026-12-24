import type { ReactNode } from "react";
import { requireRole } from "@/features/authorization/server";

/**
 * Admin dashboard layout shell.
 * Access will be restricted to authenticated platform administrators via server-side RBAC and RLS.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireRole("admin");
  return <div className="min-h-screen">{children}</div>;
}
