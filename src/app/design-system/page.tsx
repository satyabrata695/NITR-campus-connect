import type { Metadata } from "next";
import { DesignSystemShowcase } from "./design-system-showcase";

export const metadata: Metadata = {
  title: "Design System Preview",
  description:
    "Temporary development showcase of NITR Campus Connect design tokens, UI primitives, layout shells, and campus component patterns.",
  robots: { index: false, follow: false },
};

export default function DesignSystemPage() {
  return <DesignSystemShowcase />;
}
