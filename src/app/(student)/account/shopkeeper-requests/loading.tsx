import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ShopkeeperRequestsLoading() {
  return (
    <PageContainer size="md" spacing="lg">
      <div
        role="status"
        aria-live="polite"
        aria-label="Loading shopkeeper requests"
        className="space-y-6"
      >
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-64" />
        </div>
        {[0, 1].map((idx) => (
          <Card key={idx}>
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <Skeleton className="h-3.5 w-48" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}
