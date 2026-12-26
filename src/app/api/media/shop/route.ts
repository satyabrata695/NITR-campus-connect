import { NextRequest, NextResponse } from "next/server";
import { appOrigin, getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { canManageShop } from "@/features/authorization/permissions";
import { validateAndOptimizeImage } from "@/features/media/lib/image";
import { IMAGE_BUCKET, shopImagePath } from "@/features/media/lib/paths";
import { freshShopAccess, removeImageObject } from "@/features/media/lib/storage-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin()) return fail(403, "Invalid request origin.");
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 9 * 1024 * 1024) return fail(413, "Upload exceeds the request limit.");
  const user = await getCurrentUser();
  if (!user) return fail(401, "Sign in to upload images.");
  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return fail(403, "Your account is not permitted to upload shop images.");
  }

  let form: FormData;
  try { form = await request.formData(); } catch { return fail(400, "Invalid upload form."); }
  const shopId = form.get("shopId");
  const kind = form.get("kind");
  const itemId = form.get("itemId");
  const altText = form.get("altText");
  const file = form.get("file");
  if (typeof shopId !== "string" || (kind !== "cover" && kind !== "gallery" && kind !== "menu" && kind !== "item") || typeof altText !== "string" || !altText.trim() || altText.length > 240 || !(file instanceof File)) return fail(400, "Invalid image details.");
  if (!canManageShop(context, shopId)) return fail(403, "Shop access denied.");
  if (kind === "item") {
    if (typeof itemId !== "string") return fail(400, "Catalogue item is required.");
    const session = await createSupabaseServerClient();
    const { data: item, error } = await session.from("catalog_items").select("id").eq("id", itemId).eq("shop_id", shopId).single();
    if (error || !item) return fail(403, "Catalogue item access denied.");
  } else if (itemId !== null) return fail(400, "Unexpected catalogue item.");

  let path: string;
  let bytes: Buffer;
  try {
    path = shopImagePath(shopId, kind, kind === "item" ? itemId as string : undefined);
    bytes = await validateAndOptimizeImage(file, kind);
  } catch { return fail(400, "Invalid or unsupported image."); }

  const admin = createSupabaseAdminClient();
  const session = await createSupabaseServerClient();
  const { error: uploadError } = await admin.storage.from(IMAGE_BUCKET).upload(path, bytes, {
    contentType: "image/webp", cacheControl: "60", upsert: false,
  });
  if (uploadError) return fail(502, "Image storage failed.");

  if (!await freshShopAccess(session, user.id, shopId)) {
    await removeImageObject(admin, path);
    return fail(403, "Shop access changed during upload.");
  }

  const { data, error: metadataError } = await session.from("shop_media").insert({
    shop_id: shopId,
    storage_bucket: IMAGE_BUCKET,
    storage_path: path,
    media_type: "image",
    alt_text: altText.trim(),
    ...(kind === "item" ? { catalog_item_id: itemId as string } : {}),
  } as never).select("id").single();
  const mediaId = (data as { id: string } | null)?.id;
  if (metadataError || !mediaId) {
    // The object name was generated in this request; never delete a caller path.
    await removeImageObject(admin, path);
    return fail(409, "Image metadata failed; uploaded object cleanup attempted.");
  }
  return NextResponse.json({ id: mediaId }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
