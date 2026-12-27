"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Menu, Search, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { PageContainer } from "./page-container";
import { ThemeToggle } from "./theme-toggle";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { UserAvatar } from "@/features/student/components/user-avatar";

export interface NavItem {
  label: string;
  href: string;
  active?: boolean;
}

export interface HeaderAccountInfo {
  displayName: string;
  initials: string;
  avatarUrl: string | null;
}

const DEFAULT_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: PUBLIC_ROUTES.HOME },
  { label: "Explore Shops", href: PUBLIC_ROUTES.SHOPS },
  { label: "Campus Map", href: PUBLIC_ROUTES.MAP },
  { label: "Campus Live", href: PUBLIC_ROUTES.LIVE },
  { label: "Services", href: PUBLIC_ROUTES.SERVICES },
  { label: "Events", href: PUBLIC_ROUTES.EVENTS },
  { label: "Community", href: PUBLIC_ROUTES.COMMUNITY },
];

interface SiteHeaderProps {
  signedIn?: boolean;
  account?: HeaderAccountInfo;
  managementArea?: "admin" | "shopkeeper";
  navItems?: NavItem[];
  actions?: React.ReactNode;
  className?: string;
}

export function SiteHeader({
  signedIn = false,
  account,
  managementArea,
  navItems = DEFAULT_NAV_ITEMS,
  actions,
  className,
}: SiteHeaderProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const pathname = usePathname();

  const isActive = (item: NavItem) => {
    if (item.active !== undefined) return item.active;
    if (item.href === PUBLIC_ROUTES.HOME) return pathname === "/";
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const accountLabel = account?.displayName?.trim() || "My account";

  const defaultActions = (
    <>
      <Button asChild variant="ghost" size="sm">
        <Link href={PUBLIC_ROUTES.SHOPS} aria-label="Search campus shops">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Search</span>
        </Link>
      </Button>
      {signedIn ? (
        <Button
          asChild
          variant={pathname === "/account" ? "secondary" : "outline"}
          size="sm"
          className="max-w-[11rem] gap-2 pl-1.5"
        >
          <Link href="/account" aria-label={`Account: ${accountLabel}`}>
            <UserAvatar
              src={account?.avatarUrl}
              initials={account?.initials ?? "U"}
              alt={`${accountLabel} avatar`}
              size="sm"
            />
            <span className="truncate">{accountLabel}</span>
          </Link>
        </Button>
      ) : (
        <Button
          asChild
          size="sm"
          className="rounded-full bg-[#2C190E] px-4 text-[#FFFCF5] hover:bg-[#3F2516] dark:bg-[#E6AE60] dark:text-[#20140E] dark:hover:bg-[#EFC07C]"
        >
          <Link href={AUTH_ROUTES.LOGIN}>
            <User className="h-4 w-4" aria-hidden="true" />
            <span>Sign in</span>
          </Link>
        </Button>
      )}
      {signedIn && <LogoutButton />}
      {managementArea && (
        <Button asChild variant="outline" size="sm">
          <Link href={managementArea === "admin" ? "/admin" : "/shopkeeper"}>
            {managementArea === "admin" ? "Administration" : "Shopkeeper area"}
          </Link>
        </Button>
      )}
    </>
  );

  const renderedActions = actions ?? defaultActions;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b border-border/85 bg-background/92 backdrop-blur-md transition-colors duration-200",
        className
      )}
    >
      <PageContainer className="flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-6 xl:gap-8">
          <Link
            href={PUBLIC_ROUTES.HOME}
            className="group flex items-center gap-2.5 rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2C190E] text-[#E6AE60] shadow-xs ring-1 ring-brand-caramel/40 transition-transform duration-200 group-hover:scale-[1.04] dark:bg-[#E6AE60] dark:text-[#20140E]">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-heading text-sm font-bold tracking-tight sm:text-base">
                {siteConfig.name}
              </span>
              <span className="text-[11px] font-medium text-accent-ink">
                Campus Discovery
              </span>
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
            {navItems.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative rounded-md px-2.5 py-2 text-sm font-medium transition-colors duration-200 xl:px-3",
                    active
                      ? "bg-secondary/80 text-secondary-foreground after:absolute after:right-2.5 after:bottom-0.5 after:left-2.5 after:h-0.5 after:rounded-full after:bg-primary"
                      : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            {renderedActions}
          </div>
          <ThemeToggle />

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="flex flex-col gap-6">
              <SheetHeader>
                <SheetTitle>{siteConfig.name}</SheetTitle>
                <SheetDescription>
                  Browse campus shops, services, and updates without signing in.
                </SheetDescription>
              </SheetHeader>
              <nav aria-label="Mobile" className="flex flex-col gap-1">
                {navItems.map((item) => {
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                        active
                          ? "bg-secondary text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
              <div
                onClick={() => setMobileOpen(false)}
                className="mt-auto flex flex-col gap-2 border-t border-border pt-4"
              >
                {renderedActions}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </PageContainer>
    </header>
  );
}
