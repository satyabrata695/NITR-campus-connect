"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

type Props =
  | { purpose: "avatar"; hasCurrentAvatar?: boolean; onUploaded?: () => void; onDeleted?: () => void }
  | { purpose: "cover" | "gallery" | "menu"; shopId: string; mediaId?: string; onUploaded?: () => void; onDeleted?: () => void }
  | { purpose: "item"; shopId: string; itemId: string; mediaId?: string; onUploaded?: () => void; onDeleted?: () => void };

const limits = { avatar: 2, cover: 5, gallery: 5, menu: 8, item: 5 } as const;
const extensions = new Set(["jpg", "jpeg", "png", "webp"]);
const mime = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Optional dashboard building block; no public upload route/page is mounted. */
export function ImageUploader(props: Props) {
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [altText, setAltText] = React.useState("");
  const [state, setState] = React.useState<"idle" | "uploading" | "done">("idle");
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState("");
  const abort = React.useRef<AbortController | null>(null);
  const input = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(next: File | null) {
    setError("");
    setState("idle");
    if (!next) return;
    const ext = next.name.toLowerCase().split(".").pop() ?? "";
    if (!mime.has(next.type) || !extensions.has(ext) || next.size < 1 || next.size > limits[props.purpose] * 1024 * 1024) {
      setError(`Choose a JPEG, PNG or WebP image up to ${limits[props.purpose]} MB.`);
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function upload() {
    if (!file || state === "uploading") return;
    if (props.purpose !== "avatar" && !altText.trim()) { setError("Describe this image for accessibility."); return; }
    const controller = new AbortController();
    abort.current = controller;
    setState("uploading");
    setError("");
    const body = new FormData();
    body.append("file", file);
    if (props.purpose !== "avatar") {
      body.append("shopId", props.shopId);
      body.append("kind", props.purpose);
      body.append("altText", altText.trim());
      if (props.purpose === "item") body.append("itemId", props.itemId);
    }
    try {
      const endpoint = props.purpose === "avatar" ? "/api/media/avatar" : props.mediaId ? `/api/media/shop/${encodeURIComponent(props.mediaId)}` : "/api/media/shop";
      const response = await fetch(endpoint, {
        method: props.purpose !== "avatar" && props.mediaId ? "PUT" : "POST", body, signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) throw new Error("Upload failed. Please retry or choose a different image.");
      setState("done");
      props.onUploaded?.();
    } catch (cause) {
      setState("idle");
      setError(cause instanceof DOMException && cause.name === "AbortError" ? "Upload cancelled." : "Upload failed. Please retry or choose a different image.");
    } finally { abort.current = null; }
  }

  async function remove() {
    if (state === "uploading" || deleting || !window.confirm("Remove this image? This cannot be undone.")) return;
    setDeleting(true);
    setError("");
    const endpoint = props.purpose === "avatar" ? "/api/media/avatar" : props.mediaId ? `/api/media/shop/${encodeURIComponent(props.mediaId)}` : null;
    if (!endpoint) { setDeleting(false); return; }
    try {
      const response = await fetch(endpoint, { method: "DELETE", cache: "no-store" });
      if (!response.ok) throw new Error("Deletion failed.");
      setFile(null);
      setPreview(null);
      setState("idle");
      props.onDeleted?.();
    } catch { setError("Could not remove the image. Please retry."); }
    finally { setDeleting(false); }
  }

  return <div className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
      onChange={event => choose(event.target.files?.[0] ?? null)} aria-label="Choose image" />
    <div className="rounded-md border border-dashed border-border p-4 text-center"
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); choose(event.dataTransfer.files[0] ?? null); }}>
      <p className="text-sm text-muted-foreground">Drop an image here or choose a file. JPEG, PNG or WebP; maximum {limits[props.purpose]} MB.</p>
      <Button type="button" variant="outline" className="mt-3" onClick={() => input.current?.click()}>Choose image</Button>
    </div>
    {preview && <div className="space-y-2">
      {/* blob: previews are local and must not use Next's shared image optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="Selected image preview" className="max-h-64 w-full rounded-md bg-secondary object-contain" />
      <p className="break-all text-xs text-muted-foreground">{file?.name}</p>
    </div>}
    {props.purpose !== "avatar" && <label className="block text-sm">Alternative text
      <input value={altText} onChange={event => setAltText(event.target.value)} maxLength={240}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-foreground" />
    </label>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {state === "done" && <p role="status" className="text-sm text-primary">Image uploaded.</p>}
    {state === "uploading" && <p role="status" className="text-sm text-muted-foreground">Uploading and processing image…</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={!file || state === "uploading" || deleting} onClick={upload}>{state === "uploading" ? "Uploading…" : props.purpose !== "avatar" && props.mediaId ? "Replace image" : "Upload image"}</Button>
      {state === "uploading" && <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button>}
      {(props.purpose === "avatar" ? props.hasCurrentAvatar : !!props.mediaId) && <Button type="button" variant="outline" disabled={state === "uploading" || deleting} onClick={remove}>{deleting ? "Removing…" : "Remove image"}</Button>}
    </div>
  </div>;
}
