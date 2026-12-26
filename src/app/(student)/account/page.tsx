import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  MailCheck,
  MailWarning,
  MessageSquare,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  Store,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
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
import { Separator } from "@/components/ui/separator";
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { requireUser } from "@/features/auth/lib/server";
import {
  getCurrentAuthorizationContext,
  requireActiveAccount,
} from "@/features/authorization/server";
import {
  getCurrentUserAssignedShops,
  getCurrentUserShopkeeperRequests,
} from "@/features/shopkeeper/lib/requests-server";
import { AvatarManager } from "@/features/student/components/avatar-manager";
import { ProfileNameForm } from "@/features/student/components/profile-name-form";
import { UserAvatar } from "@/features/student/components/user-avatar";
import { getCurrentUserProfile } from "@/features/student/lib/profile-server";
import {
  getFriendlyAccountStatus,
  getFriendlyRoleLabel,
  getUserInitials,
} from "@/features/student/lib/validation";
import { serverEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your account | NITR Campus Connect",
  robots: { index: false },
};

const UPCOMING_CAMPUS_FEATURES = [
  {
    title: "Favourite shops",
    description: "Save campus shops and cafés for quick access.",
    icon: Bookmark,
  },
  {
    title: "Recently viewed",
    description: "Jump back to menus and places you visited.",
    icon: Clock,
  },
  {
    title: "Reviews & feedback",
    description: "Share helpful reviews after visiting campus spots.",
    icon: MessageSquare,
  },
  {
    title: "Notifications",
    description: "Get updates when saved shops post announcements.",
    icon: Bell,
  },
  {
    title: "Lost & found",
    description: "Report and recover misplaced items across campus.",
    icon: PackageSearch,
  },
  {
    title: "Student marketplace",
    description: "Buy and sell books, cycles, and essentials on campus.",
    icon: ShoppingBag,
  },
] as const;

function formatMemberSince(isoDate: string | null | undefined): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string; welcome?: string }>;
}) {
  const user = await requireUser();
  if (serverEnv.AUTHORIZATION_CONTEXT_READY === "true") {
    await requireActiveAccount("/account");
  }

  const params = await searchParams;
  const [profileResult, authContext, shopkeeperRequestsResult, assignedShops] =
    await Promise.all([
      getCurrentUserProfile(),
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true"
        ? getCurrentAuthorizationContext()
        : Promise.resolve(null),
      getCurrentUserShopkeeperRequests(),
      getCurrentUserAssignedShops(),
    ]);

  const isAuthorizedShopkeeper =
    authContext?.account_status === "active" &&
    authContext.role === "shopkeeper" &&
    authContext.assignments.some((a) => a.publication_status !== "archived");

  const shopkeeperRequests =
    shopkeeperRequestsResult.status === "ok"
      ? shopkeeperRequestsResult.requests
      : [];
  const pendingRequestCount = shopkeeperRequests.filter(
    (req) => req.requestStatus === "pending"
  ).length;

  if (profileResult.status === "error") {
    return (
      <PageContainer size="md" spacing="lg">
        <div className="space-y-6">
          <ErrorState
            title="Unable to load your profile"
            description={profileResult.errorMessage}
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button asChild size="sm">
                  <Link href="/account">Try again</Link>
                </Button>
                <LogoutButton />
              </div>
            }
          />
        </div>
      </PageContainer>
    );
  }

  const profile =
    profileResult.status === "ok" ? profileResult.profile : null;
  const avatarUrl =
    profileResult.status === "ok" ? profileResult.avatarUrl : null;

  const displayName = (profile?.full_name ?? "").trim() || "Campus Member";
  const initials = getUserInitials(profile?.full_name, user.email);
  const roleLabel = profile ? getFriendlyRoleLabel(profile.role) : "Campus Member";
  const statusBadge = profile
    ? getFriendlyAccountStatus(profile.account_status)
    : null;
  const emailVerified = Boolean(user.email_confirmed_at);
  const memberSince = formatMemberSince(profile?.created_at ?? user.created_at);

  return (
    <PageContainer size="md" spacing="lg">
      <div className="space-y-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Personal workspace
            </p>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Your account
            </h1>
          </div>
          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href={PUBLIC_ROUTES.SHOPS}>
              <Store className="h-4 w-4" aria-hidden="true" />
              <span>Explore campus shops</span>
            </Link>
          </Button>
        </div>

        {params.verified === "1" && emailVerified && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-lg border border-success-border bg-success-subtle px-4 py-3 text-sm text-success"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Your email address has been confirmed.</span>
          </div>
        )}

        {params.welcome === "invited" && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-success-border bg-success-subtle px-4 py-3 text-sm text-success"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your Campus Connect account is ready. Shop management access will
              become available after administrator verification and shop
              assignment.
            </span>
          </div>
        )}

        {profileResult.status === "missing_profile" && (
          <div
            role="status"
            className="rounded-lg border border-warning-border bg-warning-subtle px-4 py-3 text-sm text-warning"
          >
            Your profile record is not available yet. Some editing options will
            appear once your profile finishes provisioning.
          </div>
        )}

        {/* Section 1: Profile Overview */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="font-heading text-lg">
              Profile overview
            </CardTitle>
            <CardDescription>
              Your campus account identity and current status.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <UserAvatar
                src={avatarUrl}
                initials={initials}
                alt={`${displayName} profile picture`}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <h2 className="truncate font-heading text-xl font-semibold text-foreground">
                  {displayName}
                </h2>
                <p className="break-all text-sm text-muted-foreground">
                  {user.email}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge variant="secondary">{roleLabel}</Badge>
                  {statusBadge && (
                    <Badge variant={statusBadge.variant}>
                      {statusBadge.label}
                    </Badge>
                  )}
                  <Badge variant={emailVerified ? "success" : "warning"}>
                    {emailVerified ? (
                      <>
                        <MailCheck className="h-3 w-3" aria-hidden="true" />
                        <span>Email verified</span>
                      </>
                    ) : (
                      <>
                        <MailWarning className="h-3 w-3" aria-hidden="true" />
                        <span>Email unverified</span>
                      </>
                    )}
                  </Badge>
                </div>
              </div>
            </div>

            <Separator />

            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Account type
                </dt>
                <dd className="mt-1 font-medium text-foreground">{roleLabel}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Account status
                </dt>
                <dd className="mt-1 font-medium text-foreground">
                  {statusBadge?.label ?? "Unavailable"}
                </dd>
              </div>
              {memberSince && (
                <div>
                  <dt className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Member since</span>
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                    {memberSince}
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        {/* Section 2: Personal Information */}
        {profile && (
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="font-heading text-lg">
                Personal information
              </CardTitle>
              <CardDescription>
                Update how your name and optional profile picture appear across
                NITR Campus Connect.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <AvatarManager
                currentAvatarUrl={avatarUrl}
                hasAvatar={Boolean(profile.avatar_storage_path)}
                initials={initials}
                displayName={displayName}
              />
              <Separator />
              <ProfileNameForm initialFullName={profile.full_name ?? ""} />
            </CardContent>
          </Card>
        )}

        {/* Section 3: Shopkeeper Onboarding & Access */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 font-heading text-lg">
              <Store className="h-5 w-5 text-accent" aria-hidden="true" />
              <span>Shopkeeper access</span>
            </CardTitle>
            <CardDescription>
              Separate from your personal campus account. Request or track
              management access for a campus shop.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isAuthorizedShopkeeper ? (
              <div className="space-y-3 rounded-lg border border-success-border bg-success-subtle/35 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">
                      Approved shopkeeper account
                    </p>
                    <p className="text-xs text-muted-foreground">
                      You have active management permissions for{" "}
                      {assignedShops.length}{" "}
                      {assignedShops.length === 1 ? "campus shop" : "campus shops"}.
                    </p>
                  </div>
                  <Button asChild size="sm" className="w-fit">
                    <Link href="/shopkeeper">
                      <span>Open shopkeeper area</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
                {assignedShops.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {assignedShops.map((shop) => (
                      <Link
                        key={shop.assignmentId}
                        href={`/shopkeeper/shops/${shop.shopId}/media`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        <span>{shop.shopName}</span>
                        <span className="text-muted-foreground">
                          ({shop.assignmentRole})
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : pendingRequestCount > 0 ? (
              <div className="flex flex-col justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle/35 p-4 sm:flex-row sm:items-center">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground">
                      Application awaiting review
                    </p>
                    <Badge variant="warning">
                      {`${pendingRequestCount} pending`}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your account remains a {roleLabel} until an administrator
                    approves and assigns your shop.
                  </p>
                </div>
                <Button asChild size="sm" variant="outline" className="w-fit">
                  <Link href="/account/shopkeeper-requests">
                    <span>View requests</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Own or manage a shop on campus? Submit an access request to
                manage your shop listing after administrator verification.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="outline" size="sm">
                <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                  <span>
                    {shopkeeperRequests.length > 0
                      ? "Submit another shop request"
                      : "Request shopkeeper access"}
                  </span>
                </Link>
              </Button>
              {shopkeeperRequests.length > 0 && (
                <Link
                  href="/account/shopkeeper-requests"
                  className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  View all requests ({shopkeeperRequests.length})
                </Link>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Section 4: Account Security */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 font-heading text-lg">
              <ShieldCheck
                className="h-5 w-5 text-primary"
                aria-hidden="true"
              />
              <span>Account security</span>
            </CardTitle>
            <CardDescription>
              Manage your email confirmation, password recovery, and active
              session.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-secondary/35 p-4 sm:flex-row sm:items-center">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  Email verification
                </p>
                <p className="text-xs text-muted-foreground">
                  {emailVerified
                    ? `Confirmed for ${user.email}.`
                    : "Verify your email address to secure your account and receive updates."}
                </p>
              </div>
              {emailVerified ? (
                <Badge variant="success" className="w-fit">
                  Verified
                </Badge>
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link href="/verify-email">Verify email</Link>
                </Button>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-secondary/35 p-4 sm:flex-row sm:items-center">
              <div className="space-y-0.5">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Password</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Need to update your password? Request a secure password reset
                  link via email.
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="w-fit">
                <Link href={AUTH_ROUTES.FORGOT_PASSWORD}>Reset password</Link>
              </Button>
            </div>

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-muted-foreground">
                Sign out on this browser when using a shared campus device.
              </p>
              <LogoutButton />
            </div>
          </CardContent>
        </Card>

        {/* Section 4: Campus Experience */}
        <section aria-labelledby="campus-experience-heading" className="space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2
                id="campus-experience-heading"
                className="font-heading text-lg font-semibold text-foreground"
              >
                Campus experience
              </h2>
              <p className="text-sm text-muted-foreground">
                Personalized tools planned for upcoming NITR Campus Connect
                releases.
              </p>
            </div>
            <Link
              href={PUBLIC_ROUTES.SHOPS}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              <span>Browse directory now</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {UPCOMING_CAMPUS_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <Badge variant="outline">Coming soon</Badge>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      {feature.title}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
