import Link from "next/link";
import { ArrowRight, ClipboardList, MailPlus, Users } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Administration | NITR Campus Connect",
  robots: { index: false },
};

export default function AdminPage() {
  return (
    <PageContainer size="lg" spacing="lg">
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Platform operations
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Administration
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The full administrator dashboard will arrive in Step 18. Shopkeeper
            onboarding, verification, and assignment tools are available below.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <ClipboardList
                  className="h-5 w-5 text-primary"
                  aria-hidden="true"
                />
                <span>Application review queue</span>
              </CardTitle>
              <CardDescription>
                Review self-service shopkeeper applications, verify ownership,
                and approve or reject requests.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm">
                <Link href="/admin/shopkeeper-requests">
                  <span>Review applications</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Shopkeepers &amp; assignments</span>
              </CardTitle>
              <CardDescription>
                Review activated invited accounts, assign additional shops, or
                revoke shopkeeper assignments.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/shopkeepers">
                  <span>Manage assignments</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <MailPlus
                  className="h-5 w-5 text-accent"
                  aria-hidden="true"
                />
                <span>Invite a shopkeeper</span>
              </CardTitle>
              <CardDescription>
                Send secure account invitations to consenting campus shopkeepers
                before verification and assignment.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/shopkeepers/invite">
                  <span>Send invitation</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        <Link
          href="/"
          className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Back to campus directory
        </Link>
      </div>
    </PageContainer>
  );
}
