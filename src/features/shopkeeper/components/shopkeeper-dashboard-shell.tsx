"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Clock,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  Info,
  LayoutDashboard,
  Megaphone,
  Menu,
  PackageCheck,
  Radio,
  Store,
  Tag,
  User,
  UtensilsCrossed,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { siteConfig } from "@/config/site";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { UserAvatar } from "@/features/student/components/user-avatar";
import { cn } from "@/lib/utils";
import type { Enums } from "@/types/database.generated";

export interface SwitcherShopOption {
  shopId: string;
  name: string;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
  assignmentRole: Enums<"assignment_role">;
}

interface ShopkeeperDashboardShellProps {
  shops: SwitcherShopOption[];
  account: {
    displayName: string;
    initials: string;
    avatarUrl: string | null;
  };
  children: React.ReactNode;
}

const UPCOMING_NAV_MODULES = [
  { label: "Announcements & Offers", icon: Megaphone, step: "Step 26" },
] as const;

export function ShopkeeperDashboardShell({
  shops,
  account,
  children,
}: ShopkeeperDashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Determine the currently selected shop from URL, falling back to first assigned shop.
  const matchedShopId = pathname.match(
    /^\/shopkeeper\/shops\/([0-9a-f-]{36})/i
  )?.[1];
  const activeShop =
    shops.find((s) => s.shopId === matchedShopId) ?? shops[0] ?? null;

  const isOnMediaRoute = Boolean(
    matchedShopId && pathname.endsWith("/media")
  );
  const isOnInfoRoute = Boolean(
    matchedShopId && pathname.endsWith("/info")
  );
  const isOnMenuRoute = Boolean(
    matchedShopId && pathname.endsWith("/menu")
  );
  const isOnPricingRoute = Boolean(
    matchedShopId && pathname.endsWith("/pricing")
  );
  const isOnHoursRoute = Boolean(
    matchedShopId && pathname.endsWith("/hours")
  );
  const isOnStatusRoute = Boolean(
    matchedShopId && pathname.endsWith("/status")
  );
  const isOnAvailabilityRoute = Boolean(
    matchedShopId && pathname.endsWith("/availability")
  );

  function handleSwitchShop(nextShopId: string) {
    if (!nextShopId || !shops.some((s) => s.shopId === nextShopId)) return;
    setMobileOpen(false);
    const target = isOnMediaRoute
      ? `/shopkeeper/shops/${nextShopId}/media`
      : isOnInfoRoute
        ? `/shopkeeper/shops/${nextShopId}/info`
        : isOnMenuRoute
          ? `/shopkeeper/shops/${nextShopId}/menu`
          : isOnPricingRoute
            ? `/shopkeeper/shops/${nextShopId}/pricing`
            : isOnHoursRoute
              ? `/shopkeeper/shops/${nextShopId}/hours`
              : isOnStatusRoute
                ? `/shopkeeper/shops/${nextShopId}/status`
                : isOnAvailabilityRoute
                  ? `/shopkeeper/shops/${nextShopId}/availability`
                  : `/shopkeeper/shops/${nextShopId}`;
    router.push(target);
  }

  const activeNavItems = activeShop
    ? [
        {
          label: "Overview",
          href: `/shopkeeper/shops/${activeShop.shopId}`,
          icon: LayoutDashboard,
          active:
            pathname === "/shopkeeper" ||
            pathname === `/shopkeeper/shops/${activeShop.shopId}`,
        },
        {
          label: "My Shops",
          href: "/shopkeeper/shops",
          icon: Store,
          badge: String(shops.length),
          active: pathname === "/shopkeeper/shops",
        },
        {
          label: "Shop Information",
          href: `/shopkeeper/shops/${activeShop.shopId}/info`,
          icon: Info,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/info`,
        },
        {
          label: "Menu & Catalogue",
          href: `/shopkeeper/shops/${activeShop.shopId}/menu`,
          icon: UtensilsCrossed,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/menu`,
        },
        {
          label: "Prices & Discounts",
          href: `/shopkeeper/shops/${activeShop.shopId}/pricing`,
          icon: Tag,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/pricing`,
        },
        {
          label: "Opening Hours",
          href: `/shopkeeper/shops/${activeShop.shopId}/hours`,
          icon: Clock,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/hours`,
        },
        {
          label: "Live Status",
          href: `/shopkeeper/shops/${activeShop.shopId}/status`,
          icon: Radio,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/status`,
        },
        {
          label: "Item Availability",
          href: `/shopkeeper/shops/${activeShop.shopId}/availability`,
          icon: PackageCheck,
          active:
            pathname === `/shopkeeper/shops/${activeShop.shopId}/availability`,
        },
        {
          label: "Photos & Gallery",
          href: `/shopkeeper/shops/${activeShop.shopId}/media`,
          icon: ImageIcon,
          active: pathname === `/shopkeeper/shops/${activeShop.shopId}/media`,
        },
      ]
    : [
        {
          label: "My Shops",
          href: "/shopkeeper/shops",
          icon: Store,
          badge: String(shops.length),
          active: pathname === "/shopkeeper/shops",
        },
      ];

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-5">
      {/* Brand */}
      <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-heading text-sm font-bold tracking-tight text-foreground">
              {siteConfig.name}
            </span>
            <span className="mt-0.5 text-[11px] font-medium text-muted-foreground">
              Shopkeeper Portal
            </span>
          </span>
        </Link>
      </div>

      {/* Assigned-shop selector */}
      {activeShop && (
        <div className="space-y-1.5">
          <label
            htmlFor="shopkeeper-shop-switcher"
            className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {shops.length > 1 ? "Active shop" : "Assigned shop"}
          </label>
          {shops.length > 1 ? (
            <select
              id="shopkeeper-shop-switcher"
              aria-label="Switch assigned shop"
              value={activeShop.shopId}
              onChange={(e) => handleSwitchShop(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {shops.map((shop) => (
                <option key={shop.shopId} value={shop.shopId}>
                  {shop.name}
                  {shop.publicationStatus === "draft" ? " (Draft)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <div className="rounded-lg border border-border bg-secondary/45 px-3 py-2.5">
              <p className="truncate font-heading text-sm font-semibold text-foreground">
                {activeShop.name}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {activeShop.publicationStatus === "published" &&
                activeShop.verificationStatus === "verified"
                  ? "Public listing"
                  : `${activeShop.publicationStatus} · ${activeShop.verificationStatus}`}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Working navigation */}
      <nav aria-label="Shopkeeper navigation" className="space-y-1">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Workspace
        </p>
        {activeNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                item.active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
                    item.active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  )}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Upcoming modules (honestly non-interactive until Steps 20-26) */}
      <div className="space-y-1">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Upcoming tools
        </p>
        <div className="space-y-0.5">
          {UPCOMING_NAV_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.label}
                aria-disabled="true"
                className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground/75 select-none"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{mod.label}</span>
                </span>
                <Badge
                  variant="outline"
                  className="px-1.5 py-0 text-[10px] font-normal text-muted-foreground"
                >
                  Soon
                </Badge>
              </div>
            );
          })}
        </div>
      </div>

      {/* Account & logout footer */}
      <div className="mt-auto space-y-2 border-t border-border pt-4">
        <Link
          href="/account"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          <UserAvatar
            src={account.avatarUrl}
            initials={account.initials}
            alt={`${account.displayName} avatar`}
            size="sm"
          />
          <span className="min-w-0 flex-1 truncate">{account.displayName}</span>
          <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        </Link>

        <div className="flex items-center justify-between gap-2 px-1">
          <Button asChild variant="ghost" size="sm" className="text-xs">
            <Link href="/" onClick={onNavigate}>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Public site</span>
            </Link>
          </Button>
          <LogoutButton />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-border bg-card p-4 lg:flex">
        {sidebarContent()}
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact responsive top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0 lg:hidden"
                  aria-label="Open shopkeeper navigation"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 overflow-y-auto p-4">
                <SheetHeader className="sr-only">
                  <SheetTitle>Shopkeeper navigation</SheetTitle>
                  <SheetDescription>
                    Switch assigned shops and navigate your workspace.
                  </SheetDescription>
                </SheetHeader>
                {sidebarContent(() => setMobileOpen(false))}
              </SheetContent>
            </Sheet>

            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-semibold text-foreground">
                {activeShop ? activeShop.name : "Shopkeeper Portal"}
              </p>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                {shops.length > 1
                  ? `${shops.length} assigned shops`
                  : "Authorized shopkeeper workspace"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
              <Link href="/account">Account</Link>
            </Button>
            <div className="hidden sm:block">
              <LogoutButton />
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
