import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { requireShopAccess } from "@/features/authorization/server";
import { getShopFormOptions } from "@/features/admin/lib/shop-management-server";
import { ShopkeeperInfoForm } from "@/features/shopkeeper/components/shopkeeper-info-form";
import {
  formatShopTypeLabel,
  getShopPublicationMeta,
} from "@/features/shopkeeper/lib/dashboard-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database.generated";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Shop Information | Shopkeeper Portal | NITR Campus Connect",
  robots: { index: false },
};

export default async function ShopkeeperShopInfoPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = await params;
  await requireShopAccess(shopId);

  const client = await createSupabaseServerClient();
  const [shopRes, catsRes, options] = await Promise.all([
    client
      .from("shops")
      .select(
        "id, name, slug, shop_type, short_description, description, campus_zone_id, location_description, nearby_landmark, contact_phone, contact_email, contact_note, price_range, publication_status, verification_status"
      )
      .eq("id", shopId)
      .maybeSingle(),
    client
      .from("shop_category_assignments")
      .select("category_id, is_primary")
      .eq("shop_id", shopId)
      .order("is_primary", { ascending: false }),
    getShopFormOptions(),
  ]);

  if (shopRes.error) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load shop information"
          description="We could not retrieve your shop details right now."
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={`/shopkeeper/shops/${shopId}`}>Back to overview</Link>
            </Button>
          }
        />
      </div>
    );
  }
  if (!shopRes.data) notFound();

  type Row = {
    id: string;
    name: string;
    slug: string;
    shop_type: Enums<"shop_type">;
    short_description: string | null;
    description: string | null;
    campus_zone_id: string | null;
    location_description: string | null;
    nearby_landmark: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    contact_note: string | null;
    price_range: Enums<"price_range"> | null;
    publication_status: Enums<"publication_status">;
    verification_status: Enums<"verification_status">;
  };
  const s = shopRes.data as unknown as Row;
  const pubMeta = getShopPublicationMeta(
    s.publication_status,
    s.verification_status
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-3">
        <Link
          href={`/shopkeeper/shops/${s.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to {s.name} overview</span>
        </Link>

        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Shop information
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Edit {s.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Update permitted business details, location, categories, and public
            contact details for your assigned shop.
          </p>
        </div>
      </div>

      <ShopkeeperInfoForm
        options={options}
        initial={{
          shopId: s.id,
          name: s.name,
          slug: s.slug,
          shopTypeLabel: formatShopTypeLabel(s.shop_type),
          publicationLabel: pubMeta.publicationLabel,
          verificationLabel: pubMeta.verificationLabel,
          shortDescription: s.short_description ?? "",
          description: s.description ?? "",
          campusZoneId: s.campus_zone_id ?? "",
          locationDescription: s.location_description ?? "",
          nearbyLandmark: s.nearby_landmark ?? "",
          contactPhone: s.contact_phone ?? "",
          contactEmail: s.contact_email ?? "",
          contactNote: s.contact_note ?? "",
          priceRange: s.price_range ?? "",
          categoryIds: (
            (catsRes.data ?? []) as Array<{ category_id: string }>
          ).map((c) => c.category_id),
        }}
      />
    </div>
  );
}
