import type * as React from "react";
import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  /** Optional italic Bodoni Moda accent phrase appended to editorial headings. */
  italicAccent?: string;
  description?: string;
  action?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  editorial?: boolean;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  italicAccent,
  description,
  action,
  as: Heading = "h2",
  editorial = false,
  className,
}: SectionHeadingProps) {
  const titleSize = editorial
    ? Heading === "h1"
      ? "font-heading text-3xl sm:text-4xl lg:text-[2.85rem] font-extrabold tracking-[-0.035em] leading-[1.08]"
      : Heading === "h2"
        ? "font-heading text-2xl sm:text-3xl lg:text-[2.2rem] font-extrabold tracking-[-0.03em] leading-[1.14]"
        : "font-heading text-xl sm:text-2xl font-bold tracking-[-0.02em] leading-snug"
    : Heading === "h1"
      ? "font-heading text-2xl sm:text-3xl lg:text-4xl font-bold"
      : Heading === "h2"
        ? "font-heading text-xl sm:text-2xl font-bold"
        : "font-heading text-lg sm:text-xl font-semibold";

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="space-y-2">
        {eyebrow ? (
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-accent-ink">
            {editorial ? (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-brand-caramel"
              />
            ) : null}
            <span>{eyebrow}</span>
          </p>
        ) : null}
        <Heading className={cn("text-foreground", titleSize)}>
          {title}
          {italicAccent ? (
            <>
              {" "}
              <span className="font-editorial font-medium italic tracking-[-0.01em] text-brand-amber dark:text-brand-honey">
                {italicAccent}
              </span>
            </>
          ) : null}
        </Heading>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
