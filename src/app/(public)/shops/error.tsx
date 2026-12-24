"use client";

import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";

export default function ShopsDirectoryError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main>
      <PageContainer size="sm" spacing="lg">
        <ErrorState
          title="Unable to load campus shops"
          description="Something went wrong while loading the shop directory. Please try again."
          action={
            <Button type="button" onClick={() => reset()}>
              Try again
            </Button>
          }
        />
      </PageContainer>
    </main>
  );
}
