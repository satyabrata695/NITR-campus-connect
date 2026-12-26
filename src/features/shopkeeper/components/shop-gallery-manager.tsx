"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Image as ImageIcon,
  LoaderCircle,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { ImageUploader } from "@/features/media/components/image-uploader";
import { setShopCoverImage } from "../dashboard-actions";
import type { ShopkeeperMediaItem } from "../lib/dashboard-server";

interface ShopGalleryManagerProps {
  shopId: string;
  shopName: string;
  isPubliclyDiscoverable: boolean;
  media: ShopkeeperMediaItem[];
}

export function ShopGalleryManager({
  shopId,
  shopName,
  isPubliclyDiscoverable,
  media,
}: ShopGalleryManagerProps) {
  const router = useRouter();
  const [uploadPurpose, setUploadPurpose] = React.useState<
    "cover" | "gallery" | "menu"
  >(media.length === 0 ? "cover" : "gallery");
  const [replacingId, setReplacingId] = React.useState<string | null>(null);
  const [deletingTarget, setDeletingTarget] =
    React.useState<ShopkeeperMediaItem | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function handleSetCover(mediaId: string) {
    if (busyId) return;
    setBusyId(mediaId);
    try {
      const formData = new FormData();
      formData.set("shopId", shopId);
      formData.set("mediaId", mediaId);
      const res = await setShopCoverImage(formData);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update cover image.");
        return;
      }
      toast.success(res.message ?? "Cover image updated.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deletingTarget || busyId) return;
    setBusyId(deletingTarget.id);
    try {
      const response = await fetch(
        `/api/media/shop/${encodeURIComponent(deletingTarget.id)}`,
        { method: "DELETE", cache: "no-store" }
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        toast.error(body.error ?? "Could not delete photograph.");
        return;
      }
      setDeletingTarget(null);
      toast.success("Photograph removed.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload new photograph */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-lg">
            Upload a shop photograph
          </CardTitle>
          <CardDescription>
            Images are automatically validated, stripped of metadata, converted
            to WebP, and stored in the private campus-images bucket.{" "}
            {isPubliclyDiscoverable
              ? "Published shop photographs are served through short-lived authorized URLs."
              : "Because this shop is not publicly published yet, photographs remain private to authorized managers and administrators."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Photo type:
            </span>
            {(
              [
                ["cover", "Cover photo"],
                ["gallery", "Gallery photo"],
                ["menu", "Menu photo"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={uploadPurpose === key ? "default" : "outline"}
                onClick={() => setUploadPurpose(key)}
              >
                {label}
              </Button>
            ))}
          </div>

          <ImageUploader
            purpose={uploadPurpose}
            shopId={shopId}
            onUploaded={() => {
              toast.success("Photograph uploaded.");
              router.refresh();
            }}
          />
        </CardContent>
      </Card>

      {/* Existing gallery */}
      <section aria-labelledby="shop-gallery-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              id="shop-gallery-heading"
              className="font-heading text-lg font-semibold text-foreground"
            >
              Current photographs ({media.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Signed preview links refresh automatically on page reload (60s
              private TTL).
            </p>
          </div>
        </div>

        {media.length === 0 ? (
          <EmptyState
            icon={<ImageIcon className="h-5 w-5" aria-hidden="true" />}
            title="No photographs uploaded yet"
            description={`Upload a cover or gallery photograph for ${shopName} using the uploader above.`}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {media.map((item) => {
              const isReplacing = replacingId === item.id;
              const isBusy = busyId === item.id;
              return (
                <Card key={item.id} className="overflow-hidden">
                  <div className="relative aspect-[16/10] w-full border-b border-border bg-secondary">
                    <AuthorizedImage
                      src={item.signedUrl}
                      alt={item.altText}
                      fallbackLabel="Preview unavailable"
                      fallbackSublabel="Reload to refresh private link"
                    />
                    {item.isCover && (
                      <Badge
                        variant="default"
                        className="absolute top-2.5 left-2.5 shadow-xs"
                      >
                        <Star className="h-3 w-3" aria-hidden="true" />
                        <span>Cover photo</span>
                      </Badge>
                    )}
                  </div>
                  <CardContent className="space-y-3 p-4">
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {item.altText}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isCover && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleSetCover(item.id)}
                        >
                          {isBusy ? (
                            <LoaderCircle
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Star
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          <span>Set as cover</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() =>
                          setReplacingId(isReplacing ? null : item.id)
                        }
                      >
                        <RefreshCw
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>{isReplacing ? "Close" : "Replace"}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        className="text-destructive hover:bg-destructive-subtle hover:text-destructive"
                        onClick={() => setDeletingTarget(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </Button>
                    </div>

                    {isReplacing && (
                      <div className="pt-2">
                        <ImageUploader
                          purpose={item.isCover ? "cover" : "gallery"}
                          shopId={shopId}
                          mediaId={item.id}
                          onUploaded={() => {
                            setReplacingId(null);
                            toast.success("Photograph replaced.");
                            router.refresh();
                          }}
                          onDeleted={() => {
                            setReplacingId(null);
                            toast.success("Photograph removed.");
                            router.refresh();
                          }}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete confirmation dialog */}
      <Dialog
        open={Boolean(deletingTarget)}
        onOpenChange={(open) => {
          if (!open) setDeletingTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove shop photograph?</DialogTitle>
            <DialogDescription>
              This permanently removes the photograph from{" "}
              <strong>{shopName}</strong> and deletes the stored file from
              private Storage.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busyId !== null}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={busyId !== null}
              onClick={confirmDelete}
            >
              {busyId !== null && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{busyId !== null ? "Deleting…" : "Delete photograph"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
