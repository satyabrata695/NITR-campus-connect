import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AUTH_ROUTES } from "@/config/routes";
import { redirectIfAuthenticated } from "@/features/auth/lib/server";
import { safeAuthDestination } from "@/features/auth/lib/validation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Create account | NITR Campus Connect" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  await redirectIfAuthenticated(params.next);
  const next = safeAuthDestination(params.next);
  const isShopkeeperOnboarding = next === AUTH_ROUTES.SHOPKEEPER_REQUEST;
  const loginHref =
    next !== "/account"
      ? `${AUTH_ROUTES.LOGIN}?next=${encodeURIComponent(next)}`
      : AUTH_ROUTES.LOGIN;

  return (
    <div className="flex w-full max-w-md flex-col gap-5">
      {isShopkeeperOnboarding && (
        <div
          role="status"
          className="rounded-lg border border-border bg-secondary/50 px-4 py-3 text-sm text-foreground"
        >
          <p className="font-medium">Shopkeeper onboarding</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Create your account with any valid email address. After confirming
            your email, you can submit your shopkeeper access request.
          </p>
        </div>
      )}

      <AuthForm
        mode="register"
        next={next}
        footer={
          <p>
            Already have an account?{" "}
            <Link
              className="font-medium text-primary underline-offset-4 hover:underline"
              href={loginHref}
            >
              Sign in
            </Link>
          </p>
        }
      />

      {!isShopkeeperOnboarding && (
        <Card className="border-border bg-secondary/45 shadow-none">
          <CardContent className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                <Store className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-heading text-base font-semibold text-foreground">
                Own a shop on campus?
              </h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Shopkeepers can request management access to their campus
              business. Public registration above creates a standard campus
              member account—you can submit a shopkeeper request right after
              signing in.
            </p>
            <div className="pt-1">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
              >
                <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                  <span>Request shopkeeper access</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
