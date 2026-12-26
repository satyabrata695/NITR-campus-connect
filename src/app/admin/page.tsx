import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  History,
  MailPlus,
  Store,
  UserCheck,
  Users,
} from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePermission } from "@/features/authorization/server";
import { getAdminEventMeta } from "@/features/admin/lib/dashboard-helpers";
import { getAdminDashboardOverview } from "@/features/admin/lib/dashboard-server";
import { getInvitationStatusMeta } from "@/features/admin/lib/invitation-validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Administrator Dashboard | NITR Campus Connect",
  robots: { index: false },
};

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export default async function AdminDashboardOverviewPage() {
  await requirePermission("admin:access");
  const result = await getAdminDashboardOverview();

  if (result.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load administrator dashboard"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
          action={
            <Button asChild size="sm">
              <Link href="/admin">Try again</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const {
    metrics,
    recentPendingApplications,
    recentInvitations,
    recentEvents,
  } = result.data;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Platform operations
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Administrator Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live database-backed overview of campus shops, accounts, shopkeeper
            onboarding, and administrative activity.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/admin/shopkeeper-requests">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              <span>
                Review applications
                {metrics.pendingApplications > 0
                  ? ` (${metrics.pendingApplications})`
                  : ""}
              </span>
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/shopkeepers/invite">
              <MailPlus className="h-4 w-4" aria-hidden="true" />
              <span>Invite shopkeeper</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Attention / Priority Banner when items await review */}
      {(metrics.pendingApplications > 0 || metrics.activatedInvitations > 0) && (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-xl border border-warning-border bg-warning-subtle/40 px-5 py-4 sm:flex-row sm:items-center"
        >
          <div className="space-y-0.5 text-sm">
            <p className="font-heading font-semibold text-foreground">
              Items awaiting administrator review
            </p>
            <p className="text-xs text-muted-foreground">
              {metrics.pendingApplications} pending shopkeeper{" "}
              {metrics.pendingApplications === 1 ? "application" : "applications"}
              {" · "}
              {metrics.activatedInvitations} activated{" "}
              {metrics.activatedInvitations === 1 ? "invitation" : "invitations"}{" "}
              ready for verification and shop assignment.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {metrics.pendingApplications > 0 && (
              <Button asChild size="sm">
                <Link href="/admin/shopkeeper-requests?status=pending">
                  Open review queue
                </Link>
              </Button>
            )}
            {metrics.activatedInvitations > 0 && (
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/shopkeepers">Review invited accounts</Link>
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Primary exact database-backed metrics */}
      <section aria-label="Platform statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Registered accounts
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {metrics.totalAccounts}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.activeAccounts} active ·{" "}
            <Link
              href="/admin/users"
              className="font-medium text-primary hover:underline"
            >
              Browse users
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Authorized shopkeepers
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {metrics.authorizedShopkeepers}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.activeAssignments} active{" "}
            {metrics.activeAssignments === 1 ? "assignment" : "assignments"} (
            {metrics.shopkeeperRoleProfiles} with shopkeeper role)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Campus shops</CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {metrics.totalShops}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.publishedShops} published · {metrics.draftShops} draft ·{" "}
            {metrics.verifiedShops} verified / {metrics.unverifiedShops} unverified
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Onboarding pipeline
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {metrics.pendingApplications}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            pending apps · {metrics.pendingOrSentInvitations} open invites ·{" "}
            {metrics.activatedInvitations} activated
          </CardContent>
        </Card>
      </section>

      {/* Quick action navigation */}
      <section aria-labelledby="quick-actions-heading" className="space-y-3">
        <h2
          id="quick-actions-heading"
          className="font-heading text-base font-semibold text-foreground"
        >
          Management modules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              title: "Pending applications",
              href: "/admin/shopkeeper-requests?status=pending",
              icon: ClipboardList,
              meta: `${metrics.pendingApplications} pending`,
            },
            {
              title: "Invite shopkeeper",
              href: "/admin/shopkeepers/invite",
              icon: MailPlus,
              meta: `${metrics.pendingOrSentInvitations} open`,
            },
            {
              title: "Shop assignments",
              href: "/admin/shopkeepers",
              icon: UserCheck,
              meta: `${metrics.activeAssignments} active`,
            },
            {
              title: "Campus shops",
              href: "/admin/shops",
              icon: Store,
              meta: `${metrics.totalShops} total`,
            },
            {
              title: "Activity history",
              href: "/admin/activity",
              icon: History,
              meta: "Audit log",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-secondary/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <p className="font-heading text-sm font-semibold text-foreground">
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.meta}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent pending applications, invitations, and activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="font-heading text-base">
                Pending applications
              </CardTitle>
              <Link
                href="/admin/shopkeeper-requests"
                className="text-xs font-medium text-primary hover:underline"
              >
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5">
            {recentPendingApplications.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-3 py-6 text-center text-xs text-muted-foreground">
                No pending shopkeeper applications.
              </p>
            ) : (
              recentPendingApplications.map((app) => (
                <Link
                  key={app.id}
                  href={`/admin/shopkeeper-requests/${app.id}`}
                  className="block rounded-lg border border-border p-3 transition-colors hover:bg-secondary/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-heading text-sm font-semibold text-foreground">
                      {app.shopName}
                    </span>
                    <Badge variant="warning" className="text-[10px]">
                      Pending
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {app.requesterName} · {formatDateTime(app.createdAt)}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="font-heading text-base">
                Recent invitations
              </CardTitle>
              <Link
                href="/admin/shopkeepers/invite"
                className="text-xs font-medium text-primary hover:underline"
              >
                Manage
              </Link>
            </div>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5">
            {recentInvitations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-3 py-6 text-center text-xs text-muted-foreground">
                No administrator invitations recorded yet.
              </p>
            ) : (
              recentInvitations.map((inv) => {
                const meta = getInvitationStatusMeta(inv.status, inv.expiresAt);
                return (
                  <div
                    key={inv.id}
                    className="rounded-lg border border-border p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-heading text-sm font-semibold text-foreground">
                        {inv.recipientName}
                      </span>
                      <Badge variant={meta.variant} className="text-[10px]">
                        {meta.label}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {inv.recipientEmail}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="font-heading text-base">
                Recent admin activity
              </CardTitle>
              <Link
                href="/admin/activity"
                className="text-xs font-medium text-primary hover:underline"
              >
                Full log
              </Link>
            </div>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5">
            {recentEvents.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-3 py-6 text-center text-xs text-muted-foreground">
                No approval, rejection, assignment, or revocation events
                recorded yet.
              </p>
            ) : (
              recentEvents.map((ev) => {
                const meta = getAdminEventMeta(ev.eventType);
                return (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-border p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={meta.variant} className="text-[10px]">
                        {meta.label}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {formatDateTime(ev.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-foreground">
                      <span className="font-medium">{ev.targetUserName}</span>
                      {ev.shopName ? ` · ${ev.shopName}` : ""}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      By {ev.actorName}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Footer note linking to user directory */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/35 px-4 py-3 text-xs text-muted-foreground">
        <span>
          <strong>Authorized shopkeepers</strong> counts distinct active
          accounts holding at least one active non-archived shop assignment.
        </span>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Inspect all accounts</span>
        </Link>
      </div>
    </div>
  );
}
