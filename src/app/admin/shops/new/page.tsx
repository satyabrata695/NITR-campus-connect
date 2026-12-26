import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/features/authorization/server";
import { AdminShopForm } from "@/features/admin/components/admin-shop-form";
import { getShopFormOptions } from "@/features/admin/lib/shop-management-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Add New Shop | Administration | NITR Campus Connect",
  robots: { index: false },
};

export default async function AdminNewShopPage() {
  await requirePermission("shops:create");
  const options = await getShopFormOptions();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-3">
        <Link
          href="/admin/shops"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to campus shops</span>
        </Link>

        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Campus management
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Add a new campus shop
          </h1>
          <p className="text-sm text-muted-foreground">
            Create an official listing for a NIT Rourkela shop, restaurant, or
            service. New listings default to private draft and unverified until
            reviewed.
          </p>
        </div>
      </div>

      <AdminShopForm mode="create" options={options} />
    </div>
  );
}
