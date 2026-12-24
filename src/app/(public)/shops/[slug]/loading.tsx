import { PageContainer } from "@/components/layout/page-container";
import { LoadingState } from "@/components/layout/state-blocks";
import { Skeleton } from "@/components/ui/skeleton";

export default function ShopDetailLoading() {
  return (
    <main>
      <section className="border-b border-border bg-card/70 py-8">
        <PageContainer className="space-y-6">
          <Skeleton className="h-5 w-64" />
          <div className="grid gap-6 lg:grid-cols-12">
            <Skeleton className="aspect-[16/10] w-full rounded-xl lg:col-span-5" />
            <div className="space-y-4 lg:col-span-7">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-10 w-3/4" />
              <Skeleton className="h-5 w-full max-w-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          </div>
        </PageContainer>
      </section>
      <PageContainer spacing="md">
        <LoadingState cards={4} />
      </PageContainer>
    </main>
  );
}
