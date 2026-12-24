import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { ImageUploader } from "@/features/media/components/image-uploader";
import { requireShopAccess } from "@/features/authorization/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop images | NITR Campus Connect", robots: { index: false } };

export default async function ShopMediaPage({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  await requireShopAccess(shopId);
  return <PageContainer size="sm" spacing="lg">
    <h1 className="font-heading text-2xl font-semibold">Shop images</h1>
    <p className="text-sm text-muted-foreground">Only your actively assigned shops can be managed here. Images remain private until their shop is published and verified.</p>
    <ImageUploader purpose="gallery" shopId={shopId} />
    <Link href="/shopkeeper" className="text-sm text-primary underline">Back to shopkeeper area</Link>
  </PageContainer>;
}
