import Link from "next/link";
import { ArrowRight, MailPlus } from "lucide-react";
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
    <PageContainer size="md" spacing="lg">
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Platform operations
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Administration
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The full administrator dashboard will arrive in Step 18. Available
            administrative tools are listed below.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-heading text-lg">
              <MailPlus className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>Shopkeeper invitations</span>
            </CardTitle>
            <CardDescription>
              Invite consenting campus shopkeepers to create their Campus
              Connect accounts before Step 16 verification and shop assignment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link href="/admin/shopkeepers/invite">
                <span>Invite a shopkeeper</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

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
