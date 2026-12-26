"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UserAvatar } from "./user-avatar";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MiB (matches Step 11 server limit)

interface AvatarManagerProps {
  currentAvatarUrl: string | null;
  hasAvatar: boolean;
  initials: string;
  displayName: string;
}

export function AvatarManager({
  currentAvatarUrl,
  hasAvatar,
  initials,
  displayName,
}: AvatarManagerProps) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState<"upload" | "remove" | null>(
    null
  );
  const [removeDialogOpen, setRemoveDialogOpen] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearSelection() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError("");
    setNotice("");
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }
    if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
      setError("Profile pictures must be 2 MB or smaller.");
      event.target.value = "";
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleUpload() {
    if (!selectedFile || busyAction) return;
    setBusyAction("upload");
    setError("");
    setNotice("");

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const response = await fetch("/api/media/avatar", {
        method: "POST",
        body: formData,
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        const message =
          body.error ?? "We could not upload your profile picture.";
        setError(message);
        toast.error(message);
        return;
      }

      clearSelection();
      setNotice("Profile picture updated.");
      toast.success("Profile picture updated.");
      router.refresh();
    } catch {
      const message = "Unable to connect. Please try again shortly.";
      setError(message);
      toast.error(message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRemove() {
    if (busyAction) return;
    setBusyAction("remove");
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/media/avatar", {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        const message =
          body.error ?? "We could not remove your profile picture.";
        setError(message);
        toast.error(message);
        return;
      }

      setRemoveDialogOpen(false);
      clearSelection();
      setNotice("Profile picture removed.");
      toast.success("Profile picture removed.");
      router.refresh();
    } catch {
      const message = "Unable to connect. Please try again shortly.";
      setError(message);
      toast.error(message);
    } finally {
      setBusyAction(null);
    }
  }

  const activePreview = previewUrl ?? currentAvatarUrl;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <UserAvatar
          src={activePreview}
          initials={initials}
          alt={
            previewUrl
              ? `Preview of new profile picture for ${displayName}`
              : `${displayName} profile picture`
          }
          size="lg"
        />

        <div className="flex-1 space-y-2">
          <div>
            <p className="text-sm font-medium text-foreground">
              Profile picture
            </p>
            <p className="text-xs text-muted-foreground">
              Optional. JPEG, PNG, or WebP up to 2 MB. Images are automatically
              optimized and stored privately.
            </p>
          </div>

          <input
            ref={inputRef}
            id="avatar-file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={busyAction !== null}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center gap-2">
            {!selectedFile ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() => inputRef.current?.click()}
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{hasAvatar ? "Replace photo" : "Upload photo"}</span>
                </Button>

                {hasAvatar && (
                  <Dialog
                    open={removeDialogOpen}
                    onOpenChange={setRemoveDialogOpen}
                  >
                    <DialogTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyAction !== null}
                        className="text-destructive hover:bg-destructive-subtle hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Remove photo</span>
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Remove profile picture?</DialogTitle>
                        <DialogDescription>
                          Your stored profile picture will be permanently
                          deleted and your avatar will return to your initials.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busyAction === "remove"}
                          >
                            Cancel
                          </Button>
                        </DialogClose>
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={busyAction === "remove"}
                          onClick={handleRemove}
                        >
                          {busyAction === "remove" && (
                            <LoaderCircle
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {busyAction === "remove"
                              ? "Removing…"
                              : "Remove photo"}
                          </span>
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={handleUpload}
                >
                  {busyAction === "upload" ? (
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === "upload" ? "Uploading…" : "Save photo"}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={clearSelection}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Cancel</span>
                </Button>
              </>
            )}
          </div>

          {selectedFile && (
            <p className="text-xs text-muted-foreground">
              Selected:{" "}
              <span className="font-medium text-foreground">
                {selectedFile.name}
              </span>{" "}
              ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
            </p>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-md border border-success-border bg-success-subtle/60 px-3 py-2 text-sm text-success"
        >
          {notice}
        </p>
      )}
    </div>
  );
}
