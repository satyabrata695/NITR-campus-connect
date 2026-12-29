import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { AnnouncementsWorkspace } from "@/features/announcements/components/announcements-workspace";
import { getShopAnnouncementsWorkspace } from "@/features/announcements/lib/announcements-server";
import { requirePermission } from "@/features/authorization/server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Announcements & Offers | Administration | NITR Campus Connect",
  robots: { index: false },
};

export default async function AdminShopAnnouncementsPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  await requirePermission("announcements:manage-any");
  const { shopId } = await params;

  const result = await getShopAnnouncementsWorkspace(shopId);
  if (result.status === "not_found") notFound();
  if (result.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load announcements and offers"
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
          <span>{`Back to ${result.data.shop.name} settings`}</span>
        </Link>
      </div>
      <AnnouncementsWorkspace data={result.data} actorMode="admin" />
    </div>
  );
}
