import Link from "next/link";
import { Compass, MapPin } from "lucide-react";
import { LocationBlock } from "@/components/shared/display-blocks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";
import type { ShopDetail } from "../types/shop";

export function ShopLocationCard({ shop }: { shop: ShopDetail }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
          Campus Location
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <LocationBlock
          landmark={shop.location.landmark}
          area={shop.location.zoneLabel}
          note={shop.locationDescription}
        />

        {/* Stylized map preview placeholder (no Leaflet or fake coordinates) */}
        <div
          className="relative flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-secondary/50 px-4 py-7 text-center"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0)",
            backgroundSize: "18px 18px",
          }}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-primary shadow-xs">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">
              Interactive Map Preview Coming Later
            </p>
            <p className="max-w-xs text-[11px] text-muted-foreground">
              Leaflet + OpenStreetMap pins will be connected once verified
              campus coordinates are available.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="mt-1">
            <Link href={PUBLIC_ROUTES.MAP}>Explore Campus Map</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
