import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  MailCheck,
  MailPlus,
  Store,
  Users,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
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
import { getAdminShopkeepersOverview } from "@/features/admin/lib/approvals-server";
import { getFriendlyAccountStatus } from "@/features/student/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shopkeepers & Assignments | Administration | NITR Campus Connect",
  robots: { index: false },
};

export default async function AdminShopkeepersPage() {
  await requirePermission("shopkeepers:manage-assignments");
  const result = await getAdminShopkeepersOverview();

  return (
    <PageContainer size="lg" spacing="lg">
      <div className="space-y-8">
        <div className="space-y-4">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to administration</span>
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Shopkeeper assignments
              </p>
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Shopkeepers &amp; invited accounts
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Review activated administrator-invited accounts, assign shops,
                and revoke shopkeeper assignments.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/shopkeeper-requests">Review queue</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/admin/shopkeepers/invite">
                  <MailPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Invite shopkeeper</span>
                </Link>
              </Button>
            </div>
          </div>
        </div>

        {result.status === "error" ? (
          <ErrorState
            title="Unable to load shopkeepers"
            description={result.errorMessage}
          />
        ) : (
          <div className="space-y-10">
            {/* Activated invited accounts */}
            <section
              aria-labelledby="activated-invites-heading"
              className="space-y-4"
            >
              <div>
                <h2
                  id="activated-invites-heading"
                  className="flex items-center gap-2 font-heading text-lg font-semibold text-foreground"
                >
                  <MailCheck
                    className="h-5 w-5 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    Activated invited accounts ({result.activatedInvitations.length})
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Only accounts whose invitation has been genuinely activated
                  appear here. Ownership must still be verified before assigning
                  a shop.
                </p>
              </div>

              {result.activatedInvitations.length === 0 ? (
                <EmptyState
                  icon={<MailCheck className="h-5 w-5" aria-hidden="true" />}
                  title="No activated invitations"
                  description="When invited shopkeepers accept their invitation email and set their password, they will appear here for verification and assignment."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {result.activatedInvitations.map((inv) => {
                    const statusBadge = getFriendlyAccountStatus(
                      inv.accountStatus
                    );
                    return (
                      <Card key={inv.id}>
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <CardTitle className="truncate font-heading text-base">
                                {inv.recipientName}
                              </CardTitle>
                              <CardDescription className="break-all text-xs">
                                {inv.recipientEmail}
                              </CardDescription>
                            </div>
                            <Badge variant={statusBadge.variant}>
                              {statusBadge.label}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {inv.onboardingNote && (
                            <p className="rounded-md border border-border bg-secondary/30 px-2.5 py-2 text-xs text-foreground">
                              {inv.onboardingNote}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">
                              {inv.activeAssignmentCount > 0
                                ? `${inv.activeAssignmentCount} active shop ${inv.activeAssignmentCount === 1 ? "assignment" : "assignments"}`
                                : "Awaiting shop assignment"}
                            </span>
                            <Button asChild size="sm" variant="outline">
                              <Link
                                href={`/admin/shopkeepers/${inv.authUserId}/assignments?invitation=${inv.id}`}
                              >
                                <span>Verify &amp; assign</span>
                                <ArrowRight
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Shopkeeper accounts & assignments */}
            <section
              aria-labelledby="shopkeepers-list-heading"
              className="space-y-4"
            >
              <div>
                <h2
                  id="shopkeepers-list-heading"
                  className="flex items-center gap-2 font-heading text-lg font-semibold text-foreground"
                >
                  <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span>
                    Shopkeeper accounts &amp; assignments (
                    {result.shopkeepers.length})
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Accounts with no active assignments automatically lose
                  shop-management access while retaining ordinary campus member
                  features.
                </p>
              </div>

              {result.shopkeepers.length === 0 ? (
                <EmptyState
                  icon={<Store className="h-5 w-5" aria-hidden="true" />}
                  title="No shopkeeper assignments yet"
                  description="Approve an application or assign a shop to an activated invited account to manage assignments here."
                />
              ) : (
                <div className="space-y-3">
                  {result.shopkeepers.map((keeper) => {
                    const statusBadge = getFriendlyAccountStatus(
                      keeper.accountStatus
                    );
                    return (
                      <Card key={keeper.userId}>
                        <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-heading text-base font-semibold text-foreground">
                                {keeper.fullName}
                              </span>
                              <Badge variant={statusBadge.variant}>
                                {statusBadge.label}
                              </Badge>
                              {keeper.activeAssignments.length === 0 && (
                                <Badge variant="secondary">
                                  No active shops
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {keeper.activeAssignments.map((a) => (
                                <Badge
                                  key={a.id}
                                  variant="outline"
                                  className="text-xs"
                                >
                                  {a.shopName} ({a.assignmentRole})
                                </Badge>
                              ))}
                              {keeper.revokedCount > 0 && (
                                <span className="text-xs text-muted-foreground">
                                  {keeper.revokedCount} revoked
                                </span>
                              )}
                            </div>
                          </div>

                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="w-fit shrink-0"
                          >
                            <Link
                              href={`/admin/shopkeepers/${keeper.userId}/assignments`}
                            >
                              <span>Manage assignments</span>
                              <ArrowRight
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </PageContainer>
  );
}
