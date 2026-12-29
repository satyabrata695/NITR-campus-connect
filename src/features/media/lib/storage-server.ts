import "server-only";
import { z } from "zod";
import { canManageShop } from "@/features/authorization/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { IMAGE_BUCKET } from "./paths";

type Session = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Admin = ReturnType<typeof createSupabaseAdminClient>;

const authSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["student", "contributor", "shopkeeper", "admin"]),
  account_status: z.enum(["active", "suspended", "disabled"]),
  assignments: z.array(z.object({
    shop_id: z.string().uuid(),
    assignment_role: z.enum(["manager", "editor"]),
    publication_status: z.enum(["draft", "published", "archived"]),
  })),
});

/** Bypasses React request cache and rechecks the live DB immediately before metadata mutation. */
export async function freshActiveAccount(session: Session, expectedUserId: string): Promise<boolean> {
  const [{ data: identity, error: userError }, { data: raw, error: contextError }] = await Promise.all([
    session.auth.getUser(), session.rpc("current_authorization"),
  ]);
  const context = authSchema.safeParse(raw);
  return !userError && !contextError && identity.user?.id === expectedUserId && context.success &&
    context.data.user_id === expectedUserId && context.data.account_status === "active";
}

export async function freshShopAccess(session: Session, expectedUserId: string, shopId: string): Promise<boolean> {
  const [{ data: identity, error: userError }, { data: raw, error: contextError }] = await Promise.all([
    session.auth.getUser(), session.rpc("current_authorization"),
  ]);
  const context = authSchema.safeParse(raw);
  return !userError && !contextError && identity.user?.id === expectedUserId && context.success &&
    context.data.user_id === expectedUserId && canManageShop(context.data, shopId);
}

export function isOwnedShopPath(shopId: string, path: string): boolean {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(shopId)) return false;
  return new RegExp(`^shops/${shopId}/(?:(?:cover|gallery|menus)|items/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\.webp$`).test(path);
}

export function isOwnedAnnouncementPath(shopId: string, announcementId: string, path: string): boolean {
  const uuidRe = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (!uuidRe.test(shopId) || !uuidRe.test(announcementId)) return false;
  return new RegExp(`^shops/${shopId}/announcements/${announcementId}/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\.webp$`).test(path);
}

export function isOwnedAvatarPath(userId: string): boolean;
export function isOwnedAvatarPath(userId: string, path: string): boolean;
export function isOwnedAvatarPath(userId: string, path?: string): boolean {
  if (!path) return false;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(userId)) return false;
  return new RegExp(`^users/${userId}/avatar/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\.webp$`).test(path);
}

/** Never accepts a browser-supplied path. Caller must pass a generated or DB-scoped path. */
export async function removeImageObject(admin: Admin, path: string): Promise<boolean> {
  const { error } = await admin.storage.from(IMAGE_BUCKET).remove([path]);
  if (error) console.error("Exact-path image cleanup failed", { path, error: error.message });
  return !error;
}
