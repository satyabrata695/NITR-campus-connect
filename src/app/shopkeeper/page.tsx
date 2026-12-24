import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
export const metadata = { title: "Shopkeeper area | NITR Campus Connect", robots: { index: false } };
export default function ShopkeeperPage() { return <PageContainer size="sm" spacing="lg"><h1 className="font-heading text-2xl font-semibold">Shopkeeper area</h1><p className="mt-3">Management features are not available yet.</p><Link href="/" className="mt-5 inline-block text-primary underline">Back to directory</Link></PageContainer>; }
