"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  src?: string | null;
  initials: string;
  alt: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-12 w-12 text-sm",
  lg: "h-20 w-20 text-xl",
};

/**
 * Renders a private signed avatar URL via a plain `<img>` (never the Next.js
 * image optimizer, since signed URLs expire after 60s and are private) with
 * automatic fallback to crisp initials if missing or expired.
 */
export function UserAvatar({
  src,
  initials,
  alt,
  size = "md",
  className,
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const showImage = Boolean(src && src !== failedSrc);

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary/10 font-heading font-semibold text-primary select-none",
        SIZE_CLASSES[size],
        className
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={alt}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
