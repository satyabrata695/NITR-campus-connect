"use client";

import * as React from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface SidebarNavItem {
  label: string;
  href: string;
  icon?: React.ReactNode;
  active?: boolean;
  badge?: string;
}

interface SidebarNavProps {
  items: SidebarNavItem[];
  onNavigate?: () => void;
}

export function SidebarNav({ items, onNavigate }: SidebarNavProps) {
  return (
    <nav aria-label="Portal navigation" className="flex flex-col gap-1">
      {items.map((item) => (
        <Link
          key={item.href + item.label}
          href={item.href}
          onClick={onNavigate}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
            item.active
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            {item.icon ? (
              <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
                {item.icon}
              </span>
            ) : null}
            <span className="truncate">{item.label}</span>
          </span>
          {item.badge ? (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                item.active
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              )}
            >
              {item.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

interface DashboardShellProps {
  portalTitle: string;
  portalSubtitle?: string;
  navItems: SidebarNavItem[];
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function DashboardShell({
  portalTitle,
  portalSubtitle,
  navItems,
  headerActions,
  children,
  className,
}: DashboardShellProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className={cn("flex min-h-screen w-full bg-background", className)}>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <div className="border-b border-border px-5 py-4">
          <p className="font-heading text-sm font-bold text-foreground">
            {portalTitle}
          </p>
          {portalSubtitle ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {portalSubtitle}
            </p>
          ) : null}
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <SidebarNav items={navItems} />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 lg:hidden"
                  aria-label="Open portal sidebar"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-4">
                <SheetHeader className="mb-4 text-left">
                  <SheetTitle>{portalTitle}</SheetTitle>
                </SheetHeader>
                <SidebarNav items={navItems} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <span className="font-heading text-sm font-semibold text-foreground lg:hidden">
              {portalTitle}
            </span>
          </div>
          {headerActions ? (
            <div className="flex items-center gap-2">{headerActions}</div>
          ) : null}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
