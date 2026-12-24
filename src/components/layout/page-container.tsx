import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const containerVariants = cva("mx-auto w-full px-4 sm:px-6 lg:px-8", {
  variants: {
    size: {
      sm: "max-w-3xl",
      md: "max-w-5xl",
      lg: "max-w-7xl",
      full: "max-w-none",
    },
    spacing: {
      none: "",
      sm: "py-6 sm:py-8",
      md: "py-8 sm:py-12",
      lg: "py-12 sm:py-16",
    },
  },
  defaultVariants: {
    size: "lg",
    spacing: "none",
  },
});

export interface PageContainerProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof containerVariants> {}

export function PageContainer({
  className,
  size,
  spacing,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={cn(containerVariants({ size, spacing }), className)}
      {...props}
    />
  );
}
