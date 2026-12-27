import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/features/authorization/server";
import { HoursWorkspace } from "@/features/hours/components/hours-workspace";
import { getShopHoursWorkspace } from "@/features/hours/lib/hours-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Opening Hours Management | Administration | NITR Campus Connect",
  robots: { index: false },
};

export default async function AdminShopHoursPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  await requirePermission("hours:manage-any");
  const { shopId } = await params;

  const result = await getShopHoursWorkspace(shopId);
  if (result.status === "not_found") notFound();
  if (result.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load opening hours"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shopId}/edit`}>Back to shop</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-6xl">
        <Link
          href={`/admin/shops/${shopId}/edit`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to {result.data.shop.name} settings</span>
        </Link>
      </div>
      <HoursWorkspace data={result.data} actorMode="admin" />
    </div>
  );
}
