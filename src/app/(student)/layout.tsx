import type { ReactNode } from "react";

/**
 * Student account layout shell.
 * Role-based route protection (student role) will be enforced in the auth phase.
 */
export default function StudentLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen">{children}</div>;
}
