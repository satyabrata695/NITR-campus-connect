import Link from "next/link";
import { Info, Phone } from "lucide-react";
import { OpeningStatusBadge } from "@/components/shared/status-indicators";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PUBLIC_ROUTES } from "@/config/routes";
import type { ShopDetail } from "../types/shop";
import { ShopLocationCard } from "./shop-location-card";
import { ShopOperatingHours } from "./shop-operating-hours";

export function ShopInfoSidebar({ shop }: { shop: ShopDetail }) {
  return (
    <aside className="space-y-6">
      {/* Structured Shop Information Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
            Shop Information
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="leading-relaxed text-muted-foreground">
            {shop.longDescription}
          </p>

          <Separator />

          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Category</dt>
              <dd className="font-medium text-foreground">
                <Link
                  href={`${PUBLIC_ROUTES.SHOPS}?category=${shop.categorySlug}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {shop.categoryLabel}
                </Link>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Shop Type</dt>
              <dd className="font-medium text-foreground">
                {shop.shopTypeLabel}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Shop Status</dt>
              <dd>
                <OpeningStatusBadge status={shop.availability} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Price Range</dt>
              <dd className="font-mono font-medium text-foreground">
                {shop.priceRangeLabel}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Last Updated</dt>
              <dd className="text-muted-foreground">{shop.lastUpdatedLabel}</dd>
            </div>
          </dl>

          <Separator />

          <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>{shop.contactNote}</span>
          </div>
        </CardContent>
      </Card>

      <ShopOperatingHours
        schedule={shop.operatingHours}
        availability={shop.availability}
      />

      <ShopLocationCard shop={shop} />
    </aside>
  );
}
