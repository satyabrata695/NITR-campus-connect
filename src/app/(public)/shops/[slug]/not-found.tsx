import Link from "next/link";
import { ArrowLeft, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";

export default function ShopNotFound() {
  return (
    <main>
      <PageContainer size="sm" spacing="lg">
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title="Shop not found"
          description="We could not find a campus shop matching this address. It may have been moved or is not listed yet."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button asChild>
                <Link href={PUBLIC_ROUTES.SHOPS}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Explore All Shops
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={PUBLIC_ROUTES.HOME}>Back to Homepage</Link>
              </Button>
            </div>
          }
        />
      </PageContainer>
    </main>
  );
}
