import { PageContainer } from "@/components/layout/page-container";
import { LoadingState } from "@/components/layout/state-blocks";
import { Skeleton } from "@/components/ui/skeleton";

export default function ShopsDirectoryLoading() {
  return (
    <main>
      <PageContainer spacing="md" className="space-y-8">
        <div className="space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-9 w-72" />
          <Skeleton className="h-5 w-full max-w-xl" />
        </div>
        <Skeleton className="h-14 w-full rounded-xl" />
        <LoadingState cards={6} />
      </PageContainer>
    </main>
  );
}
