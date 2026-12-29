import type { ReactNode } from "react";
import { requireRole } from "@/features/authorization/server";
import { AdminDashboardShell } from "@/features/admin/components/admin-dashboard-shell";
import { getAdminPendingRequestCount } from "@/features/admin/lib/dashboard-server";
import { getHeaderAccountSummary } from "@/features/student/lib/profile-server";

/**
 * Administrator dashboard shell layout.
 * Enforces active platform administrator role before streaming any child route.
 */
export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const context = await requireRole("admin");
  const [pendingApplicationsCount, header] = await Promise.all([
    getAdminPendingRequestCount(),
    getHeaderAccountSummary(),
  ]);

  return (
    <AdminDashboardShell
      userId={context.user_id}
      pendingApplicationsCount={pendingApplicationsCount}
      account={
        header.account ?? {
          displayName: "Administrator",
          initials: "AD",
          avatarUrl: null,
        }
      }
    >
      {children}
    </AdminDashboardShell>
  );
}
