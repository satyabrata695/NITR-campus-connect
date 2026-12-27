import Link from "next/link";
import { Compass } from "lucide-react";
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { PageContainer } from "./page-container";

const FOOTER_GROUPS = [
  {
    heading: "Discover",
    links: [
      { label: "Explore Shops", href: PUBLIC_ROUTES.SHOPS },
      { label: "Categories", href: PUBLIC_ROUTES.CATEGORIES },
      { label: "Campus Map", href: PUBLIC_ROUTES.MAP },
      { label: "Campus Live", href: PUBLIC_ROUTES.LIVE },
    ],
  },
  {
    heading: "Campus Life",
    links: [
      { label: "Services", href: PUBLIC_ROUTES.SERVICES },
      { label: "Facilities", href: PUBLIC_ROUTES.FACILITIES },
      { label: "Events", href: PUBLIC_ROUTES.EVENTS },
      { label: "Announcements", href: PUBLIC_ROUTES.ANNOUNCEMENTS },
    ],
  },
  {
    heading: "Get Involved",
    links: [
      { label: "Student Community", href: PUBLIC_ROUTES.COMMUNITY },
      { label: "Register Your Shop", href: AUTH_ROUTES.SHOPKEEPER_REQUEST },
      { label: "Sign In", href: AUTH_ROUTES.LOGIN },
      { label: "Contact & Feedback", href: PUBLIC_ROUTES.CONTACT },
    ],
  },
];

export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "relative border-t border-border bg-card before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/55 before:to-transparent",
        className
      )}
    >
      <PageContainer className="py-10 sm:py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-3 sm:col-span-2">
            <Link
              href={PUBLIC_ROUTES.HOME}
              className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2C190E] text-[#E6AE60] ring-1 ring-brand-caramel/40 dark:bg-[#E6AE60] dark:text-[#20140E]">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-heading text-base font-bold text-foreground">
                {siteConfig.name}
              </span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {siteConfig.description}
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Independent campus discovery platform for students and visitors around{" "}
              {siteConfig.campus.shortName}. Not officially operated by{" "}
              {siteConfig.campus.name}.
            </p>
          </div>

          {FOOTER_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-3">
              <h3 className="font-heading text-xs font-semibold uppercase tracking-wider text-foreground">
                {group.heading}
              </h3>
              <ul className="space-y-2 text-sm">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {siteConfig.name}. All rights reserved.
          </p>
          <p>
            Shop listings and student community posts are maintained in separate sections.
          </p>
        </div>
      </PageContainer>
    </footer>
  );
}
