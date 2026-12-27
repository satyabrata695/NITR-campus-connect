import Link from "next/link";
import type { ReactNode } from "react";
import { Compass } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NitrWatermark } from "@/components/shared/nitr-watermark";
import { PUBLIC_ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";

/**
 * Authentication pages share a refined campus shell featuring a subtle
 * low-opacity NIT Rourkela emblem watermark, theme switcher, and
 * independent-platform notice.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* Subtle warm caramel & honey gold ambient wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(640px 420px at 14% 12%, color-mix(in srgb, var(--brand-honey) 22%, transparent), transparent 65%), radial-gradient(520px 380px at 88% 86%, color-mix(in srgb, var(--brand-caramel) 15%, transparent), transparent 65%)",
        }}
      />

      <NitrWatermark variant="auth" />

      <header className="relative z-10 flex items-center justify-between px-4 py-4 sm:px-6">
        <Link
          href={PUBLIC_ROUTES.HOME}
          className="inline-flex items-center gap-2 rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2C190E] text-[#E6AE60] shadow-xs ring-1 ring-brand-caramel/40 dark:bg-[#E6AE60] dark:text-[#20140E]">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-heading text-sm font-bold tracking-tight">
            {siteConfig.name}
          </span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer className="relative z-10 px-4 py-4 text-center text-xs text-muted-foreground">
        Independent campus discovery platform for {siteConfig.campus.shortName}.
        Not officially operated by {siteConfig.campus.name}.
      </footer>
    </div>
  );
}
