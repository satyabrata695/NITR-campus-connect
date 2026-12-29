import { NextRequest, NextResponse } from "next/server";
import { appOrigin, getCurrentUser } from "@/features/auth/lib/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { validateAndOptimizeImage } from "@/features/media/lib/image";
import { announcementImagePath, IMAGE_BUCKET } from "@/features/media/lib/paths";
import {
  freshShopAccess,
  isOwnedAnnouncementPath,
  removeImageObject,
} from "@/features/media/lib/storage-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function fail(status: number, message: string) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin()) {
    return fail(403, "Invalid request origin.");
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 9 * 1024 * 1024) {
    return fail(413, "Upload exceeds the request limit.");
  }

  const user = await getCurrentUser();
  if (!user) return fail(401, "Sign in to upload announcement images.");
  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return fail(403, "Your account is not permitted to upload announcement images.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "Invalid upload form.");
  }

  const shopId = form.get("shopId");
  const announcementId = form.get("announcementId");
  const altText = form.get("altText");
  const file = form.get("file");

  if (
    typeof shopId !== "string" ||
    typeof announcementId !== "string" ||
    !UUID_RE.test(shopId) ||
    !UUID_RE.test(announcementId) ||
    typeof altText !== "string" ||
    !altText.trim() ||
    altText.trim().length > 240 ||
    !(file instanceof File)
  ) {
    return fail(400, "Invalid announcement image details.");
  }

  if (!canManageShop(context, shopId, "announcements:manage-assigned")) {
    return fail(403, "Shop access denied.");
  }

  const session = await createSupabaseServerClient();
  const { data: annRow, error: annErr } = await session
    .from("shop_announcements")
    .select("id, publication_status")
    .eq("id", announcementId)
    .eq("shop_id", shopId)
    .maybeSingle();

  const existing = annRow as { id: string; publication_status: string } | null;
  if (annErr || !existing) {
    return fail(403, "Announcement access denied.");
  }
  if (existing.publication_status === "archived") {
    return fail(409, "Restore archived announcement before uploading a photograph.");
  }

  let path: string;
  let bytes: Buffer;
  try {
    path = announcementImagePath(shopId, announcementId);
    bytes = await validateAndOptimizeImage(file, "announcement");
  } catch {
    return fail(400, "Invalid or unsupported image.");
  }

  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage
    .from(IMAGE_BUCKET)
    .upload(path, bytes, {
      contentType: "image/webp",
      cacheControl: "60",
      upsert: false,
    });
  if (uploadError) return fail(502, "Image storage failed.");

  if (!(await freshShopAccess(session, user.id, shopId))) {
    await removeImageObject(admin, path);
    return fail(403, "Shop access changed during upload.");
  }

  const { data: rpcData, error: rpcErr } = await session.rpc(
    "set_shop_announcement_image" as never,
    {
      target_shop: shopId,
      announcement_id: announcementId,
      new_storage_path: path,
      new_alt_text: altText.trim(),
    } as never
  );

  if (rpcErr || !rpcData) {
    await removeImageObject(admin, path);
    return fail(409, "Announcement image metadata failed; uploaded object cleaned up.");
  }

  const result = rpcData as { previousStoragePath?: string | null };
  let oldObjectRemoved = true;
  if (
    result.previousStoragePath &&
    isOwnedAnnouncementPath(shopId, announcementId, result.previousStoragePath)
  ) {
    oldObjectRemoved = await removeImageObject(admin, result.previousStoragePath);
  }

  return NextResponse.json(
    { id: announcementId, storagePath: path, oldObjectRemoved },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin()) {
    return fail(403, "Invalid request origin.");
  }

  const user = await getCurrentUser();
  if (!user) return fail(401, "Sign in to remove announcement images.");
  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return fail(403, "Account access denied.");
  }

  let body: { shopId?: unknown; announcementId?: unknown };
  try {
    body = (await request.json()) as { shopId?: unknown; announcementId?: unknown };
  } catch {
    return fail(400, "Invalid request body.");
  }

  const shopId = typeof body.shopId === "string" ? body.shopId : "";
  const announcementId =
    typeof body.announcementId === "string" ? body.announcementId : "";
  if (!UUID_RE.test(shopId) || !UUID_RE.test(announcementId)) {
    return fail(400, "Invalid identifiers.");
  }
  if (!canManageShop(context, shopId, "announcements:manage-assigned")) {
    return fail(403, "Shop access denied.");
  }

  const session = await createSupabaseServerClient();
  if (!(await freshShopAccess(session, user.id, shopId))) {
    return fail(403, "Shop access changed.");
  }

  const { data: rpcData, error: rpcErr } = await session.rpc(
    "set_shop_announcement_image" as never,
    {
      target_shop: shopId,
      announcement_id: announcementId,
      new_storage_path: null,
      new_alt_text: null,
    } as never
  );

  if (rpcErr || !rpcData) {
    return fail(409, "Unable to remove announcement image.");
  }

  const result = rpcData as { previousStoragePath?: string | null };
  let objectRemoved = true;
  if (
    result.previousStoragePath &&
    isOwnedAnnouncementPath(shopId, announcementId, result.previousStoragePath)
  ) {
    const admin = createSupabaseAdminClient();
    objectRemoved = await removeImageObject(admin, result.previousStoragePath);
  }

  return NextResponse.json(
    { deleted: true, objectRemoved },
    { headers: { "Cache-Control": "no-store" } }
  );
}
