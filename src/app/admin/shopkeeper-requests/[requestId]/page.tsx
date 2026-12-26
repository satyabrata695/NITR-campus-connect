import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  MailCheck,
  MailWarning,
  Store,
  User,
} from "lucide-react";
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
import { Separator } from "@/components/ui/separator";
import { requirePermission } from "@/features/authorization/server";
import { RequestReviewPanel } from "@/features/admin/components/request-review-panel";
import { getAdminShopkeeperRequestDetail } from "@/features/admin/lib/approvals-server";
import { getRequestStatusMeta } from "@/features/shopkeeper/lib/validation";
import {
  getFriendlyAccountStatus,
  getFriendlyRoleLabel,
} from "@/features/student/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Review Application | Administration | NITR Campus Connect",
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

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  await requirePermission("shopkeepers:review-requests");
  const { requestId } = await params;
  const result = await getAdminShopkeeperRequestDetail(requestId);

  if (result.status === "not_found") notFound();
  if (result.status === "error" || result.status === "unauthorized") {
    return (
      <PageContainer size="md" spacing="lg">
        <ErrorState
          title="Unable to load application"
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
    request,
    assignments,
    priorRequests,
    assignableShops,
    events,
  } = result;

  const statusMeta = getRequestStatusMeta(request.requestStatus);
  const accountStatus = getFriendlyAccountStatus(request.requesterAccountStatus);
  const roleLabel = getFriendlyRoleLabel(request.requesterRole);
  const isSelfRequest = request.requesterId === currentAdminId;
  const applicantEligible =
    request.requesterAccountStatus === "active" &&
    request.requesterRole !== "admin";

  return (
    <PageContainer size="md" spacing="lg">
      <div className="space-y-8">
        <div className="space-y-4">
          <Link
            href="/admin/shopkeeper-requests"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to review queue</span>
          </Link>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {request.shopName}
                </h1>
                <Badge variant="outline">
                  {request.isNewShopRequest
                    ? "Proposed new shop"
                    : "Existing shop"}
                </Badge>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submitted {formatDateTime(request.createdAt)}</span>
                </span>
                {request.reviewedAt && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Reviewed {formatDateTime(request.reviewedAt)}
                      {request.reviewerName ? ` by ${request.reviewerName}` : ""}
                    </span>
                  </span>
                )}
              </p>
            </div>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          </div>
        </div>

        {/* Applicant & request details */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 font-heading text-lg">
              <User className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>Applicant summary</span>
            </CardTitle>
            <CardDescription>
              Minimum account information required for manual campus ownership
              verification.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Applicant name
                </dt>
                <dd className="mt-1 font-medium text-foreground">
                  <Link
                    href={`/admin/shopkeepers/${request.requesterId}/assignments`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {request.requesterName}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Email address
                </dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2 break-all text-foreground">
                  <span>{request.requesterEmail ?? "Unavailable"}</span>
                  {request.requesterEmail && (
                    <Badge
                      variant={
                        request.requesterEmailConfirmed ? "success" : "warning"
                      }
                      className="text-[11px]"
                    >
                      {request.requesterEmailConfirmed ? (
                        <>
                          <MailCheck className="h-3 w-3" aria-hidden="true" />
                          <span>Confirmed</span>
                        </>
                      ) : (
                        <>
                          <MailWarning className="h-3 w-3" aria-hidden="true" />
                          <span>Unconfirmed</span>
                        </>
                      )}
                    </Badge>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Current role
                </dt>
                <dd className="mt-1">
                  <Badge variant="secondary">{roleLabel}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Account status
                </dt>
                <dd className="mt-1">
                  <Badge variant={accountStatus.variant}>
                    {accountStatus.label}
                  </Badge>
                </dd>
              </div>
            </dl>

            <Separator />

            <div className="space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Applicant message
              </p>
              <div className="rounded-lg border border-border bg-secondary/30 p-3.5 text-sm whitespace-pre-line text-foreground">
                {request.message || "No message provided."}
              </div>
            </div>

            {request.rejectionReason && (
              <div className="rounded-lg border border-destructive-border bg-destructive-subtle/50 p-3.5 text-sm text-destructive">
                <p className="text-xs font-semibold uppercase tracking-wide">
                  Recorded rejection reason
                </p>
                <p className="mt-1">{request.rejectionReason}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Existing shop assignments & prior requests */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 font-heading text-base">
                <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Existing assignments ({assignments.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {assignments.length === 0 ? (
                <p className="text-muted-foreground">
                  No existing shop assignments for this user.
                </p>
              ) : (
                assignments.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2"
                  >
                    <span className="font-medium text-foreground">
                      {a.shopName}
                    </span>
                    <Badge
                      variant={
                        a.assignmentStatus === "active"
                          ? "success"
                          : "secondary"
                      }
                      className="text-[11px]"
                    >
                      {a.assignmentStatus} · {a.assignmentRole}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">
                Other requests ({priorRequests.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {priorRequests.length === 0 ? (
                <p className="text-muted-foreground">
                  No other applications from this user.
                </p>
              ) : (
                priorRequests.map((p) => {
                  const meta = getRequestStatusMeta(p.requestStatus);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2"
                    >
                      <Link
                        href={`/admin/shopkeeper-requests/${p.id}`}
                        className="truncate font-medium text-primary hover:underline"
                      >
                        {p.shopName}
                      </Link>
                      <Badge variant={meta.variant} className="text-[11px]">
                        {meta.label}
                      </Badge>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Interactive review actions (pending only) */}
        {request.requestStatus === "pending" && (
          <RequestReviewPanel
            requestId={request.id}
            applicantName={request.requesterName}
            isNewShopRequest={request.isNewShopRequest}
            existingShopId={request.shopId}
            shopName={request.shopName}
            assignableShops={assignableShops}
            isSelfRequest={isSelfRequest}
            applicantEligible={applicantEligible}
          />
        )}

        {/* Private administrative event history */}
        {events.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">
                Administrative decision log
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-md border border-border bg-secondary/25 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-medium text-foreground">
                      {ev.eventType}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDateTime(ev.createdAt)}
                    </span>
                  </div>
                  {ev.verificationNote && (
                    <p className="mt-1 text-muted-foreground">
                      Note: {ev.verificationNote}
                    </p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
