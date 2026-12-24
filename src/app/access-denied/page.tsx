import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
export const metadata = { title: "Access denied | NITR Campus Connect", robots: { index: false } };
export default function AccessDeniedPage() {
  return <PageContainer size="sm" spacing="lg"><div className="rounded-xl border bg-card p-8"><h1 className="font-heading text-2xl font-semibold">Access denied</h1><p className="mt-3 text-muted-foreground">You don’t have permission to view this area.</p><Link href="/" className="mt-5 inline-block text-primary underline">Back to campus directory</Link></div></PageContainer>;
}
