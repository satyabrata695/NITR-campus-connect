import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { serverEnv } from "@/lib/env.server";
import { canManageShop, hasPermission, type AuthorizationContext, type Permission, type Role } from "./permissions";

const contextSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["student", "contributor", "shopkeeper", "admin"]),
  account_status: z.enum(["active", "suspended", "disabled"]),
  assignments: z.array(z.object({ shop_id: z.string().uuid(), assignment_role: z.enum(["manager", "editor"]), publication_status: z.enum(["draft", "published", "archived"]) })),
});
export const getCurrentAuthorizationContext = cache(async (): Promise<AuthorizationContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  if (serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") return null;
  try {
    const client = await createSupabaseServerClient();
    const { data, error } = await client.rpc("current_authorization");
    if (error) return null;
    const result = contextSchema.safeParse(data);
    return result.success && result.data.user_id === user.id ? result.data : null;
  } catch { return null; }
});
export async function requireActiveAccount(next = "/account") {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const context = await getCurrentAuthorizationContext();
  if (!context || context.account_status !== "active") redirect("/access-denied");
  return context;
}
export async function requireRole(role: Role) {
  const context = await requireActiveAccount();
  if (context.role !== role) redirect("/access-denied");
  return context;
}
export async function requirePermission(permission: Permission) {
  const context = await requireActiveAccount();
  if (!hasPermission(context, permission)) redirect("/access-denied");
  return context;
}
export async function requireShopAccess(shopId: string, permission: Permission = "shops:update-assigned") {
  const context = await requireActiveAccount();
  if (!canManageShop(context, shopId, permission)) redirect("/access-denied");
  return context;
}
