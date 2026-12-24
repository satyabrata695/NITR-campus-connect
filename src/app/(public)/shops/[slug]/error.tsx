"use client";

import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";

export default function ShopDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main>
      <PageContainer size="sm" spacing="lg">
        <ErrorState
          title="Unable to load shop profile"
          description="Something went wrong while loading this campus shop. Please try again."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button type="button" onClick={() => reset()}>
                Try again
              </Button>
              <Button asChild variant="outline">
                <Link href={PUBLIC_ROUTES.SHOPS}>Back to Explore Shops</Link>
              </Button>
            </div>
          }
        />
      </PageContainer>
    </main>
  );
}
