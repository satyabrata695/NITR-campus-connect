import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  LogIn,
  MailWarning,
  ShieldAlert,
  Store,
  UserPlus,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { ShopkeeperRequestForm } from "@/features/shopkeeper/components/shopkeeper-request-form";
import {
  getCurrentUserShopkeeperRequests,
  getDiscoverableShopsForRequest,
} from "@/features/shopkeeper/lib/requests-server";
import { getCurrentUserProfile } from "@/features/student/lib/profile-server";
import { serverEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Bring Your Campus Shop Online | NITR Campus Connect",
  description:
    "Request shopkeeper management access for your campus shop or restaurant on NITR Campus Connect.",
};

const ONBOARDING_STEPS = [
  {
    step: "1",
    title: "Create an account or sign in",
    description:
      "Use any valid email address. No institutional email is required.",
  },
  {
    step: "2",
    title: "Submit shop details",
    description:
      "Choose your listed campus shop or propose a new listing with a short note.",
  },
  {
    step: "3",
    title: "Administrator verification",
    description:
      "Your application stays pending while administrators verify ownership.",
  },
  {
    step: "4",
    title: "Manage your campus shop",
    description:
      "Once approved and assigned, update menus, prices, hours, and availability.",
  },
] as const;

const NEXT_PARAM = encodeURIComponent(AUTH_ROUTES.SHOPKEEPER_REQUEST);

export default async function ShopkeeperRequestPage() {
  const user = await getCurrentUser();
  const authContext =
    user && serverEnv.AUTHORIZATION_CONTEXT_READY === "true"
      ? await getCurrentAuthorizationContext()
      : null;

  const isEmailConfirmed = Boolean(user?.email_confirmed_at);
  const isAccountActive =
    serverEnv.AUTHORIZATION_CONTEXT_READY !== "true" ||
    authContext?.account_status === "active";

  const isAuthorizedShopkeeper =
    authContext?.account_status === "active" &&
    authContext.role === "shopkeeper" &&
    authContext.assignments.some((a) => a.publication_status !== "archived");

  const [profileResult, requestsResult, shopsResult] = await Promise.all([
    user ? getCurrentUserProfile() : Promise.resolve(null),
    user ? getCurrentUserShopkeeperRequests() : Promise.resolve(null),
    user && isEmailConfirmed && isAccountActive
      ? getDiscoverableShopsForRequest()
      : Promise.resolve(null),
  ]);

  const existingRequestCount =
    requestsResult?.status === "ok" ? requestsResult.requests.length : 0;
  const requesterName =
    profileResult?.status === "ok" && profileResult.profile.full_name?.trim()
      ? profileResult.profile.full_name.trim()
      : "Campus Member";

  return (
    <PageContainer size="lg" spacing="lg">
      <div className="space-y-10">
        {/* Hero header */}
        <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 lg:p-10">
          <div className="max-w-3xl space-y-4">
            <Badge variant="accent" className="w-fit">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Shopkeeper Onboarding</span>
            </Badge>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Bring Your Campus Shop Online.
            </h1>
            <p className="text-base text-muted-foreground sm:text-lg">
              Let students discover your shop, view your menu and prices, and
              stay informed about opening hours and availability.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {!user ? (
                <>
                  <Button asChild size="lg">
                    <Link href={`${AUTH_ROUTES.REGISTER}?next=${NEXT_PARAM}`}>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      <span>Create an account</span>
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link href={`${AUTH_ROUTES.LOGIN}?next=${NEXT_PARAM}`}>
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Sign in</span>
                    </Link>
                  </Button>
                </>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link href="/account/shopkeeper-requests">
                    <ClipboardList className="h-4 w-4" aria-hidden="true" />
                    <span>
                      View submitted requests
                      {existingRequestCount > 0
                        ? ` (${existingRequestCount})`
                        : ""}
                    </span>
                  </Link>
                </Button>
              )}
              <Button asChild variant="ghost" size="sm">
                <Link href={PUBLIC_ROUTES.HOME}>Return to homepage</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-onboarding-works" className="space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2
                id="how-onboarding-works"
                className="font-heading text-xl font-semibold text-foreground"
              >
                How shopkeeper access works
              </h2>
              <p className="text-sm text-muted-foreground">
                Submitting a request never automatically grants management
                access. All applications require administrator review.
              </p>
            </div>
          </div>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ONBOARDING_STEPS.map((item) => (
              <li
                key={item.step}
                className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">
                  {item.step}
                </span>
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Honest review-workflow disclosure */}
        <div
          role="note"
          className="rounded-xl border border-border bg-secondary/45 px-5 py-4 text-sm text-muted-foreground"
        >
          <span className="font-medium text-foreground">
            Administrator review schedule:{" "}
          </span>
          You can submit and track your shopkeeper application today. The
          dedicated administrator approval and shop-assignment workflow is being
          rolled out next, so submitted applications will remain in{" "}
          <span className="font-medium text-foreground">Pending review</span>{" "}
          until reviewed.
        </div>

        {/* Already an authorized shopkeeper notice */}
        {isAuthorizedShopkeeper && (
          <Card className="border-success-border bg-success-subtle/35">
            <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-success"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-heading text-sm font-semibold text-foreground">
                    You already have approved shopkeeper access
                  </p>
                  <p className="text-xs text-muted-foreground">
                    You can open your assigned shopkeeper area or submit a
                    request below to manage an additional campus shop.
                  </p>
                </div>
              </div>
              <Button asChild size="sm" className="w-fit shrink-0">
                <Link href="/shopkeeper">
                  <span>Open shopkeeper area</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Main interactive area */}
        <section aria-label="Shopkeeper application">
          {!user ? (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-xl">
                  Sign in or create an account to apply
                </CardTitle>
                <CardDescription>
                  NITR Campus Connect uses one shared account system. Any valid
                  email address is accepted—no NIT Rourkela email is required.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button asChild>
                  <Link href={`${AUTH_ROUTES.REGISTER}?next=${NEXT_PARAM}`}>
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Create an account</span>
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`${AUTH_ROUTES.LOGIN}?next=${NEXT_PARAM}`}>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>Sign in to existing account</span>
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : !isEmailConfirmed ? (
            <Card className="border-warning-border bg-warning-subtle/30">
              <CardHeader>
                <div className="flex items-center gap-2 text-warning">
                  <MailWarning className="h-5 w-5" aria-hidden="true" />
                  <CardTitle className="font-heading text-lg text-foreground">
                    Confirm your email before applying
                  </CardTitle>
                </div>
                <CardDescription>
                  Only email-confirmed accounts can submit a shopkeeper access
                  request. Check your inbox for{" "}
                  <span className="font-medium text-foreground">
                    {user.email}
                  </span>{" "}
                  or request a fresh confirmation email.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button asChild>
                  <Link href={`/verify-email?next=${NEXT_PARAM}`}>
                    <span>Verify email address</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/account">View your account</Link>
                </Button>
              </CardContent>
            </Card>
          ) : !isAccountActive ? (
            <Card className="border-destructive-border bg-destructive-subtle/35">
              <CardHeader>
                <div className="flex items-center gap-2 text-destructive">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  <CardTitle className="font-heading text-lg text-foreground">
                    Account not eligible
                  </CardTitle>
                </div>
                <CardDescription>
                  Your account is currently suspended or disabled and cannot
                  submit shopkeeper access requests.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline">
                  <Link href={PUBLIC_ROUTES.HOME}>Return to homepage</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <ShopkeeperRequestForm
              shops={shopsResult?.shops ?? []}
              shopsLoadError={shopsResult?.errorMessage}
              requesterName={requesterName}
              requesterEmail={user.email ?? ""}
            />
          )}
        </section>
      </div>
    </PageContainer>
  );
}
