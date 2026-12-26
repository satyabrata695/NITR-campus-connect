import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MailCheck, User } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePermission } from "@/features/authorization/server";
import { AssignmentManagerPanel } from "@/features/admin/components/assignment-manager-panel";
import { getAdminUserAssignments } from "@/features/admin/lib/approvals-server";
import {
  getFriendlyAccountStatus,
  getFriendlyRoleLabel,
} from "@/features/student/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Manage Shopkeeper Assignments | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export default async function AdminUserAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ invitation?: string }>;
}) {
  await requirePermission("shopkeepers:manage-assignments");
  const { userId } = await params;
  const query = await searchParams;
  const result = await getAdminUserAssignments(userId);

  if (result.status === "not_found") notFound();
  if (result.status === "error" || result.status === "unauthorized") {
    return (
      <PageContainer size="md" spacing="lg">
        <ErrorState
          title="Unable to load user assignments"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
        />
      </PageContainer>
    );
  }

  const {
    currentAdminId,
    user,
    assignments,
    activatedInvitation,
    assignableShops,
    events,
  } = result;

  const statusBadge = getFriendlyAccountStatus(user.accountStatus);
  const roleLabel = getFriendlyRoleLabel(user.role);
  const isSelf = user.id === currentAdminId;
  const userEligible =
    user.accountStatus === "active" && user.role !== "admin";
  const matchedInvitationId =
    activatedInvitation &&
    (!query.invitation || query.invitation === activatedInvitation.id)
      ? activatedInvitation.id
      : null;

  return (
    <PageContainer size="md" spacing="lg">
      <div className="space-y-8">
        <div className="space-y-4">
          <Link
            href="/admin/shopkeepers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to shopkeepers</span>
          </Link>

          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Shopkeeper assignment management
            </p>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {user.fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="secondary">{roleLabel}</Badge>
              <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
              {user.email && (
                <span className="break-all text-sm text-muted-foreground">
                  {user.email}
                </span>
              )}
            </div>
          </div>
        </div>

        {activatedInvitation && (
          <Card className="border-info-border bg-info-subtle/30">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 font-heading text-base">
                <MailCheck className="h-4 w-4 text-info" aria-hidden="true" />
                <span>Activated administrator invitation</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Activated{" "}
                {activatedInvitation.activated_at
                  ? formatDateTime(activatedInvitation.activated_at)
                  : "confirmed"}
                . Verify ownership manually before assigning a shop below.
              </CardDescription>
            </CardHeader>
            {activatedInvitation.onboarding_note && (
              <CardContent className="text-xs text-foreground">
                Note: {activatedInvitation.onboarding_note}
              </CardContent>
            )}
          </Card>
        )}

        <AssignmentManagerPanel
          userId={user.id}
          userName={user.fullName}
          userEligible={userEligible}
          isSelf={isSelf}
          assignments={assignments}
          assignableShops={assignableShops}
          sourceInvitationId={matchedInvitationId}
        />

        {/* Private administrative event log */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base">
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Administrative history ({events.length})</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Append-only record of approvals, rejections, assignments, and
              revocations for this account. Private to administrators.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {events.length === 0 ? (
              <p className="text-muted-foreground">
                No administrative events recorded for this account yet.
              </p>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-md border border-border bg-secondary/25 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-medium text-foreground">
                      {ev.eventType}
                      {ev.shopName ? ` · ${ev.shopName}` : ""}
                      {ev.assignmentRole ? ` (${ev.assignmentRole})` : ""}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDateTime(ev.createdAt)} · {ev.actorName}
                    </span>
                  </div>
                  {ev.verificationNote && (
                    <p className="mt-1 text-muted-foreground">
                      Note: {ev.verificationNote}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
