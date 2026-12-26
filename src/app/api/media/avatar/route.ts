import { NextRequest, NextResponse } from "next/server";
import { appOrigin, getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { validateAndOptimizeImage } from "@/features/media/lib/image";
import { IMAGE_BUCKET, avatarImagePath } from "@/features/media/lib/paths";
import { freshActiveAccount, isOwnedAvatarPath, removeImageObject } from "@/features/media/lib/storage-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin()) return fail(403, "Invalid request origin.");
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 3 * 1024 * 1024) return fail(413, "Avatar exceeds the request limit.");
  const user = await getCurrentUser();
  if (!user) return fail(401, "Sign in to update your avatar.");
  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return fail(403, "Your account is not permitted to update an avatar.");
  }

  let form: FormData;
  try { form = await request.formData(); } catch { return fail(400, "Invalid upload form."); }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "Choose an image.");
  let bytes: Buffer;
  try { bytes = await validateAndOptimizeImage(file, "avatar"); }
  catch { return fail(400, "Invalid or unsupported avatar image."); }

  const path = avatarImagePath(user.id);
  const admin = createSupabaseAdminClient();
  const session = await createSupabaseServerClient();
  const { error: uploadError } = await admin.storage.from(IMAGE_BUCKET).upload(path, bytes, {
    contentType: "image/webp", cacheControl: "60", upsert: false,
  });
  if (uploadError) return fail(502, "Avatar storage failed.");

  if (!await freshActiveAccount(session, user.id)) {
    await removeImageObject(admin, path);
    return fail(403, "Account access changed during upload.");
  }

  const { data: existing, error: readError } = await admin.from("profiles")
    .select("avatar_storage_path").eq("id", user.id).single();
  if (readError) {
    await removeImageObject(admin, path);
    return fail(409, "Profile is unavailable.");
  }
  const oldPath = existing?.avatar_storage_path;
  let update = admin.from("profiles").update({ avatar_storage_path: path } as never)
    .eq("id", user.id).eq("account_status", "active");
  update = oldPath ? update.eq("avatar_storage_path", oldPath) : update.is("avatar_storage_path", null);
  const { data: updated, error: updateError } = await update.select("id").single();
  if (updateError || !updated) {
    await removeImageObject(admin, path);
    return fail(409, "Avatar update failed; uploaded object cleanup attempted.");
  }
  // Delete only the prior path owned by this account, after the replacement is durable.
  if (oldPath && isOwnedAvatarPath(user.id, oldPath)) await removeImageObject(admin, oldPath);
  return NextResponse.json({ updated: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin()) return fail(403, "Invalid request origin.");
  const user = await getCurrentUser();
  if (!user) return fail(401, "Sign in to remove your avatar.");
  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return fail(403, "Your account is not permitted to remove an avatar.");
  }
  const session = await createSupabaseServerClient();
  if (!await freshActiveAccount(session, user.id)) return fail(403, "Account access changed.");
  const admin = createSupabaseAdminClient();
  const { data: profile, error: readError } = await admin.from("profiles")
    .select("avatar_storage_path").eq("id", user.id).single();
  if (readError || !profile) return fail(409, "Profile is unavailable.");
  const path = profile.avatar_storage_path;
  if (!path) return NextResponse.json({ deleted: false }, { headers: { "Cache-Control": "no-store" } });
  if (!isOwnedAvatarPath(user.id, path)) return fail(409, "Avatar path is invalid.");
  const { data: updated, error } = await admin.from("profiles")
    .update({ avatar_storage_path: null } as never).eq("id", user.id)
    .eq("account_status", "active").eq("avatar_storage_path", path).select("id").single();
  if (error || !updated) return fail(409, "Avatar changed; retry.");
  const objectRemoved = await removeImageObject(admin, path);
  return NextResponse.json({ deleted: true, objectRemoved }, { headers: { "Cache-Control": "no-store" } });
}
