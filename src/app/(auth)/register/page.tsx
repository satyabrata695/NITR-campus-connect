import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AUTH_ROUTES } from "@/config/routes";
import { redirectIfAuthenticated } from "@/features/auth/lib/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Create account | NITR Campus Connect" };

export default async function RegisterPage() {
  await redirectIfAuthenticated();
  return (
    <div className="flex w-full max-w-md flex-col gap-5">
      <AuthForm
        mode="register"
        footer={
          <p>
            Already have an account?{" "}
            <Link
              className="font-medium text-primary underline-offset-4 hover:underline"
              href={AUTH_ROUTES.LOGIN}
            >
              Sign in
            </Link>
          </p>
        }
      />

      <Card className="border-border bg-secondary/45 shadow-none">
        <CardContent className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                <Store className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-heading text-base font-semibold text-foreground">
                Own a shop on campus?
              </h2>
            </div>
            <Badge variant="secondary">Preview</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Shopkeepers can request management access to their campus business.
            Dedicated shopkeeper onboarding is coming next—public registration
            above creates a standard campus member account.
          </p>
          <div className="pt-1">
            <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
              <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                <span>View shopkeeper request info</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
