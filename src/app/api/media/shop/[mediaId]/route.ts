import { NextRequest, NextResponse } from "next/server";
import { appOrigin, getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { canManageShop } from "@/features/authorization/permissions";
import { validateAndOptimizeImage } from "@/features/media/lib/image";
import { IMAGE_BUCKET, shopImagePath } from "@/features/media/lib/paths";
import { freshShopAccess, isOwnedShopPath, removeImageObject } from "@/features/media/lib/storage-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
type Params = { params: Promise<{ mediaId: string }> };
type MediaRow = { id: string; shop_id: string; storage_bucket: string; storage_path: string; catalog_item_id: string | null };

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function scopedMedia(mediaId: string) {
  const user = await getCurrentUser();
  const context = await getCurrentAuthorizationContext();
  if (!user || !context || context.user_id !== user.id || context.account_status !== "active") return null;
  const session = await createSupabaseServerClient();
  const { data: row, error } = await session.from("shop_media")
    .select("id,shop_id,storage_bucket,storage_path,catalog_item_id")
    .eq("id", mediaId).single();
  const media = row as unknown as MediaRow | null;
  if (error || !media || media.storage_bucket !== IMAGE_BUCKET || !canManageShop(context, media.shop_id) || !isOwnedShopPath(media.shop_id, media.storage_path)) return null;
  return { user, session, row: media };
}

export async function DELETE(request: NextRequest, { params }: Params) {
  if (request.headers.get("origin") !== appOrigin()) return fail(403, "Invalid request origin.");
  const { mediaId } = await params;
  if (!uuid.test(mediaId)) return fail(400, "Invalid image identifier.");
  const scope = await scopedMedia(mediaId);
  if (!scope) return fail(403, "Image access denied.");
  const { user, session, row } = scope;
  if (!await freshShopAccess(session, user.id, row.shop_id)) return fail(403, "Shop access changed.");
  const { data: deleted, error } = await session.from("shop_media").delete()
    .eq("id", mediaId).eq("shop_id", row.shop_id).eq("storage_path", row.storage_path).select("id").single();
  if (error || !deleted) return fail(409, "Image metadata changed; retry.");
  // A failed removal leaves a non-public, unreferenced object for exact-path cleanup.
  const admin = createSupabaseAdminClient();
  const removed = await removeImageObject(admin, row.storage_path);
  return NextResponse.json({ deleted: true, objectRemoved: removed }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest, { params }: Params) {
  if (request.headers.get("origin") !== appOrigin()) return fail(403, "Invalid request origin.");
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 9 * 1024 * 1024) return fail(413, "Upload exceeds the request limit.");
  const { mediaId } = await params;
  if (!uuid.test(mediaId)) return fail(400, "Invalid image identifier.");
  const scope = await scopedMedia(mediaId);
  if (!scope) return fail(403, "Image access denied.");
  const { user, session, row } = scope;
  let form: FormData;
  try { form = await request.formData(); } catch { return fail(400, "Invalid upload form."); }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "Choose an image.");
  const parts = row.storage_path.split("/");
  const purpose: "item" | "menu" | "cover" | "gallery" = parts[2] === "items" ? "item" : parts[2] === "menus" ? "menu" : parts[2] === "cover" ? "cover" : "gallery";
  let bytes: Buffer;
  try { bytes = await validateAndOptimizeImage(file, purpose); }
  catch { return fail(400, "Invalid or unsupported image."); }
  const path = shopImagePath(row.shop_id, purpose, purpose === "item" ? row.catalog_item_id ?? undefined : undefined);
  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage.from(IMAGE_BUCKET).upload(path, bytes, {
    contentType: "image/webp", cacheControl: "60", upsert: false,
  });
  if (uploadError) return fail(502, "Image storage failed.");
  if (!await freshShopAccess(session, user.id, row.shop_id)) {
    await removeImageObject(admin, path);
    return fail(403, "Shop access changed during upload.");
  }
  const { data: updated, error } = await session.from("shop_media")
    .update({ storage_path: path } as never).eq("id", mediaId).eq("shop_id", row.shop_id)
    .eq("storage_path", row.storage_path).select("id").single();
  if (error || !updated) {
    await removeImageObject(admin, path);
    return fail(409, "Image metadata changed; uploaded object cleanup attempted.");
  }
  const oldRemoved = await removeImageObject(admin, row.storage_path);
  return NextResponse.json({ id: mediaId, oldObjectRemoved: oldRemoved }, { headers: { "Cache-Control": "no-store" } });
}
