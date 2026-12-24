import type { ReactNode } from "react";

/** Authentication pages share a compact, accessible account shell. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground sm:px-6">
      {children}
    </div>
  );
}
