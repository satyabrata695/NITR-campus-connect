import { ImageIcon } from "lucide-react";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import type { PublicShopMedia } from "../types/public-shop";

interface PublicShopGalleryProps {
  galleryMedia: PublicShopMedia[];
  menuMedia: PublicShopMedia[];
}

export function PublicShopGallery({
  galleryMedia,
  menuMedia,
}: PublicShopGalleryProps) {
  if (galleryMedia.length === 0 && menuMedia.length === 0) {
    return null;
  }

  return (
    <section className="space-y-6">
      {galleryMedia.length > 0 ? (
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-foreground">
            <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
            Photos
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {galleryMedia.map((media) => (
              <div
                key={media.id}
                className="aspect-[16/10] overflow-hidden rounded-lg border border-border bg-muted"
              >
                <AuthorizedImage
                  src={media.signedUrl}
                  alt={media.altText}
                  fallbackLabel="Image unavailable"
                  fallbackSublabel="Refresh page to renew access"
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {menuMedia.length > 0 ? (
        <div className="space-y-3">
          <h2 className="font-heading text-xl font-bold text-foreground">
            Menu Sheets
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {menuMedia.map((media) => (
              <div
                key={media.id}
                className="aspect-[4/3] overflow-hidden rounded-lg border border-border bg-muted"
              >
                <AuthorizedImage
                  src={media.signedUrl}
                  alt={media.altText}
                  fallbackLabel="Menu image unavailable"
                  fallbackSublabel="Refresh page to renew access"
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
