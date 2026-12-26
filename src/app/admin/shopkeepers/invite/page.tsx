import Link from "next/link";
import { ArrowLeft, Calendar, Mail, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePermission } from "@/features/authorization/server";
import { InviteShopkeeperForm } from "@/features/admin/components/invite-shopkeeper-form";
import { getShopkeeperInvitations } from "@/features/admin/lib/invitations-server";
import { getInvitationStatusMeta } from "@/features/admin/lib/invitation-validation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Invite a Shopkeeper | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export default async function AdminInviteShopkeeperPage() {
  await requirePermission("shopkeepers:invite");
  const invitationsResult = await getShopkeeperInvitations();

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

          <div className="space-y-2">
            <Badge variant="secondary" className="w-fit">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Administrator Onboarding</span>
            </Badge>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Invite a Shopkeeper
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              Help campus shopkeepers create their Campus Connect accounts and
              prepare for business verification.
            </p>
          </div>
        </div>

        <div
          role="note"
          className="rounded-xl border border-border bg-secondary/45 px-5 py-3.5 text-sm text-muted-foreground"
        >
          <span className="font-medium text-foreground">
            Least-privilege onboarding:{" "}
          </span>
          Sending an invitation creates only a standard Campus Member account
          once accepted. Shopkeeper roles and shop assignments are granted
          separately through the Step 16 verification and assignment workflow.
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
          <InviteShopkeeperForm />

          <section aria-labelledby="recent-invitations-heading" className="space-y-4">
            <div>
              <h2
                id="recent-invitations-heading"
                className="font-heading text-lg font-semibold text-foreground"
              >
                Recent invitations
              </h2>
              <p className="text-xs text-muted-foreground">
                Private to administrators. Status reflects only confirmed
                provider and activation events.
              </p>
            </div>

            {invitationsResult.status === "error" ? (
              <ErrorState
                title="Invitation tracking unavailable"
                description={invitationsResult.errorMessage}
              />
            ) : invitationsResult.status === "ok" &&
              invitationsResult.invitations.length === 0 ? (
              <EmptyState
                icon={<Mail className="h-5 w-5" aria-hidden="true" />}
                title="No invitations sent yet"
                description="Invitations you send to consenting campus shopkeepers will appear here with their live status."
              />
            ) : invitationsResult.status === "ok" ? (
              <div className="space-y-3">
                {invitationsResult.invitations.map((inv) => {
                  const meta = getInvitationStatusMeta(inv.status, inv.expiresAt);
                  const sentLabel = formatTimestamp(inv.sentAt ?? inv.createdAt);
                  const activatedLabel = formatTimestamp(inv.activatedAt);
                  return (
                    <Card key={inv.id}>
                      <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="truncate font-heading text-base">
                              {inv.recipientName}
                            </CardTitle>
                            <CardDescription className="break-all text-xs">
                              {inv.recipientEmail}
                            </CardDescription>
                          </div>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs text-muted-foreground">
                        <p>{meta.stageNote}</p>
                        {inv.onboardingNote && (
                          <p className="rounded-md border border-border bg-secondary/35 px-2.5 py-2 text-foreground">
                            {inv.onboardingNote}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                          {sentLabel && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {inv.sentAt ? "Sent" : "Recorded"} {sentLabel}
                              </span>
                            </span>
                          )}
                          {activatedLabel && (
                            <span>Activated {activatedLabel}</span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
