"use client";

import * as React from "react";
import { Store } from "lucide-react";
import { cn } from "@/lib/utils";

interface AuthorizedImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallbackSublabel?: string;
  icon?: React.ReactNode;
  loading?: "lazy" | "eager";
}

/**
 * Renders a private Storage signed URL directly via <img> (never Next's shared
 * image optimization cache) with graceful fallback when absent or expired.
 */
export function AuthorizedImage({
  src,
  alt,
  className,
  fallbackLabel,
  fallbackSublabel,
  icon,
  loading = "lazy",
}: AuthorizedImageProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null);

  const canRender = Boolean(src) && failedSrc !== src;
  const isLoaded = Boolean(src) && loadedSrc === src;

  if (!canRender) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          "flex h-full w-full flex-col items-center justify-center gap-2 bg-secondary/75 p-4 text-center",
          className
        )}
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0)",
          backgroundSize: "18px 18px",
        }}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-primary shadow-xs">
          {icon ?? <Store className="h-5 w-5" aria-hidden="true" />}
        </span>
        {fallbackLabel ? (
          <span className="text-xs font-medium text-foreground">
            {fallbackLabel}
          </span>
        ) : null}
        {fallbackSublabel ? (
          <span className="text-[11px] text-muted-foreground">
            {fallbackSublabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-muted", className)}>
      {!isLoaded ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-muted"
        />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src!}
        alt={alt}
        loading={loading}
        referrerPolicy="no-referrer"
        onLoad={() => setLoadedSrc(src!)}
        onError={() => setFailedSrc(src!)}
        className={cn(
          "h-full w-full object-cover transition-opacity duration-200",
          isLoaded ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}
