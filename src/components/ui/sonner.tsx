"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "rounded-lg border border-border bg-card text-card-foreground shadow-md font-sans",
          description: "text-muted-foreground text-xs",
          actionButton:
            "bg-primary text-primary-foreground rounded-md text-xs font-medium",
          cancelButton:
            "bg-secondary text-secondary-foreground rounded-md text-xs font-medium",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
