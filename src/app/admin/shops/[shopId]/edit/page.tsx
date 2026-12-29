import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  History,
  Megaphone,
  PackageCheck,
  Radio,
  ShieldCheck,
  Tag,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";
import { requirePermission } from "@/features/authorization/server";
import { AdminShopForm } from "@/features/admin/components/admin-shop-form";
import { ShopLifecycleControls } from "@/features/admin/components/shop-lifecycle-controls";
import { getAdminShopForEdit } from "@/features/admin/lib/shop-management-server";
import { getShopAdminEventMeta } from "@/features/admin/lib/shop-management-validation";
import { ShopGalleryManager } from "@/features/shopkeeper/components/shop-gallery-manager";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Edit Campus Shop | Administration | NITR Campus Connect",
  robots: { index: false },
};

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export default async function AdminEditShopPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  await requirePermission("shops:update-any");
  const { shopId } = await params;
  const result = await getAdminShopForEdit(shopId);

  if (result.status === "not_found") notFound();
  if (result.status !== "ok") {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <ErrorState
          title="Unable to load shop"
          description={
            result.status === "error"
              ? result.errorMessage
              : "Administrator authorization required."
          }
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/shops">Back to shops</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { shop } = result;
  const pubMeta = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {/* Header */}
      <div className="space-y-4">
        <Link
          href="/admin/shops"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to campus shops</span>
        </Link>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={pubMeta.publicationVariant}>
                {pubMeta.publicationLabel}
              </Badge>
              <Badge variant={pubMeta.verificationVariant}>
                {pubMeta.verificationLabel}
              </Badge>
              {shop.isFeatured && <Badge variant="info">Featured</Badge>}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {shop.name}
            </h1>
            <p className="font-mono text-xs text-muted-foreground">
              /shops/{shop.slug} · Last updated {formatDateTime(shop.updatedAt)} IST
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="default">
              <Link href={`/admin/shops/${shop.id}/menu`}>
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                <span>Manage catalogue</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shop.id}/pricing`}>
                <Tag className="h-4 w-4" aria-hidden="true" />
                <span>Manage pricing</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shop.id}/hours`}>
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>Manage hours</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shop.id}/status`}>
                <Radio className="h-4 w-4" aria-hidden="true" />
                <span>Manage live status</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shop.id}/availability`}>
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
                <span>Manage availability</span>
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/admin/shops/${shop.id}/announcements`}>
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                <span>Manage announcements</span>
              </Link>
            </Button>
            {pubMeta.isPubliclyDiscoverable && (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Preview public profile</span>
                </Link>
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/shopkeepers">
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Manage shopkeepers</span>
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Lifecycle Controls */}
      <Card
        className={
          shop.publicationStatus === "archived"
            ? "border-destructive/30 bg-destructive/5"
            : "border-primary/20 bg-secondary/20"
        }
      >
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-base">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Verification, Publication &amp; Archiving Controls</span>
          </CardTitle>
          <CardDescription className="text-xs">
            {shop.publicationStatus === "archived"
              ? "This shop is archived. It is hidden from public discovery and shopkeeper editing, while preserving all assignments, menus, media, and audit records. Restore to draft when ready to review."
              : pubMeta.isPubliclyDiscoverable
                ? "This shop is verified and publicly discoverable across NITR Campus Connect."
                : "This shop is private until it is both verified and published. All lifecycle transitions are recorded in the audit log."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ShopLifecycleControls
            shopId={shop.id}
            shopName={shop.name}
            publicationStatus={shop.publicationStatus}
            verificationStatus={shop.verificationStatus}
          />
        </CardContent>
      </Card>

      {/* Main Edit Form */}
      <AdminShopForm
        mode="edit"
        options={shop.options}
        initialValues={{
          shopId: shop.id,
          name: shop.name,
          slug: shop.slug,
          shopType: shop.shopType,
          catalogMode: shop.catalogMode,
          shortDescription: shop.shortDescription ?? "",
          description: shop.description ?? "",
          campusZoneId: shop.campusZoneId ?? "",
          locationDescription: shop.locationDescription ?? "",
          nearbyLandmark: shop.nearbyLandmark ?? "",
          contactPhone: shop.contactPhone ?? "",
          contactEmail: shop.contactEmail ?? "",
          contactNote: shop.contactNote ?? "",
          priceRange: shop.priceRange ?? "",
          isFeatured: shop.isFeatured,
          categoryIds: shop.categoryIds,
          publicationStatus: shop.publicationStatus,
          verificationStatus: shop.verificationStatus,
        }}
      />

      {/* Private Photographs & Cover Management (reuses Step 11 private Storage) */}
      <section aria-label="Shop photographs" className="space-y-3 pt-2">
        <div>
          <h2 className="font-heading text-lg font-bold text-foreground">
            Shop Photographs &amp; Cover Image
          </h2>
          <p className="text-xs text-muted-foreground">
            Upload, preview, replace, set cover, or delete photographs through
            the private `campus-images` Storage pipeline.
          </p>
        </div>
        <ShopGalleryManager
          shopId={shop.id}
          shopName={shop.name}
          isPubliclyDiscoverable={pubMeta.isPubliclyDiscoverable}
          media={shop.media}
        />
      </section>

      {/* Assigned Shopkeepers & Audit History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base">
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Assigned Shopkeepers ({shop.assignedShopkeepers.length})</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Historical assignments are preserved even when a shop is archived.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {shop.assignedShopkeepers.length === 0 ? (
              <p className="text-muted-foreground">
                No shopkeepers assigned yet. Assign verified accounts from{" "}
                <Link
                  href="/admin/shopkeepers"
                  className="font-medium text-primary hover:underline"
                >
                  Shopkeepers &amp; Assignments
                </Link>
                .
              </p>
            ) : (
              shop.assignedShopkeepers.map((k) => (
                <div
                  key={k.userId}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/20 px-3 py-2"
                >
                  <div>
                    <Link
                      href={`/admin/shopkeepers/${k.userId}/assignments`}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {k.name}
                    </Link>
                    <p className="text-[11px] capitalize text-muted-foreground">
                      Role: {k.assignmentRole}
                    </p>
                  </div>
                  <Badge
                    variant={
                      k.assignmentStatus === "active" ? "success" : "secondary"
                    }
                  >
                    {k.assignmentStatus}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base">
              <History className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Shop Audit History ({shop.auditEvents.length})</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Append-only administrative log of creation, edits, verification,
              publication, archiving, and restoration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {shop.auditEvents.length === 0 ? (
              <p className="text-muted-foreground">
                No shop lifecycle events recorded yet.
              </p>
            ) : (
              shop.auditEvents.map((ev) => {
                const meta = getShopAdminEventMeta(ev.eventType);
                return (
                  <div
                    key={ev.id}
                    className="rounded-md border border-border bg-secondary/20 px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(ev.createdAt)} · {ev.actorName}
                      </span>
                    </div>
                    {ev.note && (
                      <p className="mt-1.5 text-muted-foreground">
                        Note: {ev.note}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
