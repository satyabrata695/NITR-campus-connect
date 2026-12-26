import Link from "next/link";
import { ArrowRight, Image as ImageIcon, Store } from "lucide-react";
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
import { getCurrentUserAssignedShops } from "@/features/shopkeeper/lib/requests-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shopkeeper area | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopkeeperPage() {
  const assignedShops = await getCurrentUserAssignedShops();

  return (
    <PageContainer size="md" spacing="lg">
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Authorized shopkeeper portal
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Your assigned shops
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The full shopkeeper dashboard (menus, prices, hours, and live
            status) will launch in Step 17. Your active shop assignments are
            listed below.
          </p>
        </div>

        <div className="space-y-3">
          {assignedShops.map((shop) => (
            <Card key={shop.assignmentId}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Store className="h-5 w-5 text-primary" aria-hidden="true" />
                    <CardTitle className="font-heading text-lg">
                      {shop.shopName}
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="success">{shop.assignmentRole}</Badge>
                    <Badge variant="outline">{shop.publicationStatus}</Badge>
                  </div>
                </div>
                <CardDescription className="text-xs">
                  Scoped access applies strictly to this assigned shop.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button asChild size="sm" variant="outline">
                  <Link href={`/shopkeeper/shops/${shop.shopId}/media`}>
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    <span>Manage shop media</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link
            href="/account"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Back to your account
          </Link>
          <Link
            href="/"
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Campus directory
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
