"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  Compass,
  ExternalLink,
  History,
  LayoutDashboard,
  MailPlus,
  Menu,
  ShieldCheck,
  Store,
  User,
  Users,
  UserCheck,
} from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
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
import { LogoutButton } from "@/features/auth/components/logout-button";
import { ManagementRealtimeSync } from "@/features/realtime/components/management-realtime-sync";
import { RealtimeEditGuardProvider } from "@/features/realtime/components/realtime-edit-guard";
import { UserAvatar } from "@/features/student/components/user-avatar";
import { cn } from "@/lib/utils";

interface AdminDashboardShellProps {
  userId: string;
  pendingApplicationsCount: number;
  account: {
    displayName: string;
    initials: string;
    avatarUrl: string | null;
  };
  children: React.ReactNode;
}

interface NavGroup {
  heading: string;
  items: Array<{
    label: string;
    href: string;
    icon: typeof LayoutDashboard;
    badge?: string;
    match: (pathname: string) => boolean;
  }>;
}

export function AdminDashboardShell({
  userId,
  pendingApplicationsCount,
  account,
  children,
}: AdminDashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const activeShopId =
    pathname.match(/^\/admin\/shops\/([0-9a-f-]{36})/i)?.[1] ?? null;

  const navGroups: NavGroup[] = [
    {
      heading: "Overview",
      items: [
        {
          label: "Dashboard",
          href: "/admin",
          icon: LayoutDashboard,
          match: (p) => p === "/admin",
        },
      ],
    },
    {
      heading: "Campus management",
      items: [
        {
          label: "Shops",
          href: "/admin/shops",
          icon: Store,
          match: (p) => p === "/admin/shops" || p.startsWith("/admin/shops/"),
        },
        {
          label: "Shopkeepers & Assignments",
          href: "/admin/shopkeepers",
          icon: UserCheck,
          match: (p) =>
            p === "/admin/shopkeepers" ||
            (p.startsWith("/admin/shopkeepers/") &&
              !p.startsWith("/admin/shopkeepers/invite")),
        },
        {
          label: "Shopkeeper Applications",
          href: "/admin/shopkeeper-requests",
          icon: ClipboardList,
          badge:
            pendingApplicationsCount > 0
              ? String(pendingApplicationsCount)
              : undefined,
          match: (p) =>
            p === "/admin/shopkeeper-requests" ||
            p.startsWith("/admin/shopkeeper-requests/"),
        },
        {
          label: "Invitations",
          href: "/admin/shopkeepers/invite",
          icon: MailPlus,
          match: (p) => p.startsWith("/admin/shopkeepers/invite"),
        },
      ],
    },
    {
      heading: "Account management",
      items: [
        {
          label: "Users & Accounts",
          href: "/admin/users",
          icon: Users,
          match: (p) => p === "/admin/users" || p.startsWith("/admin/users/"),
        },
      ],
    },
    {
      heading: "Platform activity",
      items: [
        {
          label: "Administrative History",
          href: "/admin/activity",
          icon: History,
          match: (p) =>
            p === "/admin/activity" || p.startsWith("/admin/activity/"),
        },
      ],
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
            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>Administration</span>
            </span>
          </span>
        </Link>
      </div>

      {/* Navigation groups */}
      <nav aria-label="Administrator navigation" className="flex-1 space-y-5 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.heading} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.heading}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                    active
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
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-accent-subtle text-accent"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* General & account footer */}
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
    <RealtimeEditGuardProvider>
      <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-border bg-card p-4 lg:flex">
        {sidebarContent()}
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0 lg:hidden"
                  aria-label="Open administrator navigation"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 overflow-y-auto p-4">
                <SheetHeader className="sr-only">
                  <SheetTitle>Administrator navigation</SheetTitle>
                  <SheetDescription>
                    Navigate campus management, users, and activity logs.
                  </SheetDescription>
                </SheetHeader>
                {sidebarContent(() => setMobileOpen(false))}
              </SheetContent>
            </Sheet>

            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-semibold text-foreground">
                Administration
              </p>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                Signed in as {account.displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ManagementRealtimeSync
              mode="admin"
              userId={userId}
              activeShopId={activeShopId}
            />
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
    </RealtimeEditGuardProvider>
  );
}
