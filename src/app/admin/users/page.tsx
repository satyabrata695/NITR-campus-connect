import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/features/authorization/server";
import { getAdminUsersDirectory } from "@/features/admin/lib/dashboard-server";
import {
  getFriendlyAccountStatus,
  getFriendlyRoleLabel,
} from "@/features/student/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Users & Accounts | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function buildUsersHref(params: {
  q?: string;
  role?: string;
  status?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.role && params.role !== "all") sp.set("role", params.role);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/admin/users?${qs}` : "/admin/users";
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    role?: string;
    status?: string;
    page?: string;
  }>;
}) {
  await requirePermission("admin:access");
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const role = params.role ?? "all";
  const status = params.status ?? "all";

  const result = await getAdminUsersDirectory({
    q,
    role,
    status,
    page: params.page,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Account management
        </p>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Users &amp; accounts
        </h1>
        <p className="text-sm text-muted-foreground">
          Read-only directory of registered campus accounts. Shop assignments
          are managed through the verified Step 16 assignment workflow.
        </p>
      </div>

      {/* Filters */}
      <form
        action="/admin/users"
        method="GET"
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search by full name…"
            className="pl-9"
          />
        </div>

        <select
          name="role"
          aria-label="Filter by role"
          defaultValue={role}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        >
          <option value="all">All roles</option>
          <option value="student">Campus Member</option>
          <option value="contributor">Contributor</option>
          <option value="shopkeeper">Shopkeeper</option>
          <option value="admin">Administrator</option>
        </select>

        <select
          name="status"
          aria-label="Filter by account status"
          defaultValue={status}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="disabled">Disabled</option>
        </select>

        <div className="flex items-center gap-2">
          <Button type="submit" size="sm">
            Apply
          </Button>
          {(q || role !== "all" || status !== "all") && (
            <Button asChild type="button" size="sm" variant="ghost">
              <Link href="/admin/users">Reset</Link>
            </Button>
          )}
        </div>
      </form>

      {result.status !== "ok" ? (
        <ErrorState
          title="Unable to load user directory"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
        />
      ) : result.users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
          title="No matching accounts"
          description="Try adjusting your name search, role, or account status filter."
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <span className="font-mono font-medium text-foreground">
              {result.pagination.from + 1}–
              {Math.min(
                result.pagination.to + 1,
                result.pagination.totalCount
              )}
            </span>{" "}
            of{" "}
            <span className="font-mono font-medium text-foreground">
              {result.pagination.totalCount}
            </span>{" "}
            accounts
          </p>

          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Onboarding</th>
                    <th className="px-4 py-3 font-medium">Registered</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.users.map((u) => {
                    const statusBadge = getFriendlyAccountStatus(
                      u.accountStatus
                    );
                    return (
                      <tr key={u.id} className="hover:bg-secondary/20">
                        <td className="px-4 py-3 font-medium text-foreground">
                          {u.fullName}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="secondary">
                            {getFriendlyRoleLabel(u.role)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusBadge.variant}>
                            {statusBadge.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {u.activeAssignmentCount > 0
                            ? `${u.activeAssignmentCount} active ${u.activeAssignmentCount === 1 ? "shop" : "shops"}`
                            : u.pendingRequestCount > 0
                              ? `${u.pendingRequestCount} pending request`
                              : u.role === "shopkeeper"
                                ? "No active shop assignments"
                                : "Standard account"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {formatDate(u.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {u.role !== "admin" ? (
                            <Link
                              href={`/admin/shopkeepers/${u.id}/assignments`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              <span>Assignments</span>
                              <ArrowRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Admin
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {result.users.map((u) => {
              const statusBadge = getFriendlyAccountStatus(u.accountStatus);
              return (
                <Card key={u.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-heading text-base font-semibold text-foreground">
                        {u.fullName}
                      </p>
                      <Badge variant={statusBadge.variant}>
                        {statusBadge.label}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="secondary">
                        {getFriendlyRoleLabel(u.role)}
                      </Badge>
                      <span className="text-muted-foreground">
                        Joined {formatDate(u.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                      <span className="text-muted-foreground">
                        {u.activeAssignmentCount > 0
                          ? `${u.activeAssignmentCount} active ${u.activeAssignmentCount === 1 ? "shop" : "shops"}`
                          : u.pendingRequestCount > 0
                            ? `${u.pendingRequestCount} pending request`
                            : u.role === "shopkeeper"
                              ? "No active shop assignments"
                              : "Standard account"}
                      </span>
                      {u.role !== "admin" && (
                        <Link
                          href={`/admin/shopkeepers/${u.id}/assignments`}
                          className="font-medium text-primary hover:underline"
                        >
                          Manage assignments
                        </Link>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {result.pagination.totalPages > 1 && (
            <nav
              aria-label="Users pagination"
              className="flex items-center justify-between gap-3 pt-2"
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                disabled={!result.pagination.hasPrev}
              >
                <Link
                  href={buildUsersHref({
                    q,
                    role,
                    status,
                    page: result.pagination.page - 1,
                  })}
                  aria-disabled={!result.pagination.hasPrev}
                  className={
                    !result.pagination.hasPrev
                      ? "pointer-events-none opacity-50"
                      : undefined
                  }
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </Link>
              </Button>
              <span className="font-mono text-xs text-muted-foreground">
                Page {result.pagination.page} of {result.pagination.totalPages}
              </span>
              <Button
                asChild
                size="sm"
                variant="outline"
                disabled={!result.pagination.hasNext}
              >
                <Link
                  href={buildUsersHref({
                    q,
                    role,
                    status,
                    page: result.pagination.page + 1,
                  })}
                  aria-disabled={!result.pagination.hasNext}
                  className={
                    !result.pagination.hasNext
                      ? "pointer-events-none opacity-50"
                      : undefined
                  }
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
