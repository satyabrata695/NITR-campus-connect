import type { Database } from "@/types/database";

export type Role = Database["public"]["Enums"]["profile_role"];
export type AccountStatus = Database["public"]["Enums"]["account_status"];
export type AssignmentRole = Database["public"]["Enums"]["assignment_role"];
export type Permission =
  | "account:read-own" | "account:update-own" | "shopkeeper:request-access"
  | "shops:read-public" | "shops:create" | "shops:update-assigned"
  | "shops:update-any" | "shops:archive" | "catalog:manage-assigned"
  | "catalog:manage-any" | "hours:manage-assigned" | "hours:manage-any"
  | "status:manage-assigned" | "status:manage-any"
  | "announcements:manage-assigned" | "announcements:manage-any"
  | "shopkeepers:review-requests" | "shopkeepers:manage-assignments" | "shopkeepers:invite"
  | "users:manage-status" | "content:moderate" | "admin:access";

export type ShopAssignment = { shop_id: string; assignment_role: AssignmentRole; publication_status: Database["public"]["Enums"]["publication_status"] };
export type AuthorizationContext = { user_id: string; role: Role; account_status: AccountStatus; assignments: ShopAssignment[] };

const common: Permission[] = ["account:read-own", "account:update-own", "shopkeeper:request-access", "shops:read-public"];
const assigned: Permission[] = ["shops:update-assigned", "catalog:manage-assigned", "hours:manage-assigned", "status:manage-assigned", "announcements:manage-assigned"];
const admin: Permission[] = ["shops:create", "shops:update-any", "shops:archive", "catalog:manage-any", "hours:manage-any", "status:manage-any", "announcements:manage-any", "shopkeepers:review-requests", "shopkeepers:manage-assignments", "shopkeepers:invite", "users:manage-status", "content:moderate", "admin:access"];
const permissions: Record<Role, ReadonlySet<Permission>> = {
  student: new Set(common),
  contributor: new Set(common),
  shopkeeper: new Set([...common, ...assigned]),
  admin: new Set([...common, ...admin]),
};
export function hasPermission(context: AuthorizationContext | null, permission: Permission): boolean {
  return !!context && context.account_status === "active" && permissions[context.role].has(permission);
}
export function canManageShop(context: AuthorizationContext | null, shopId: string, permission: Permission = "shops:update-assigned"): boolean {
  if (!context || context.account_status !== "active" || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(shopId)) return false;
  if (hasPermission(context, "shops:update-any")) return true;
  if (!hasPermission(context, permission)) return false;
  return context.assignments.some(a => a.shop_id === shopId && a.publication_status !== "archived" && (a.assignment_role === "manager" || a.assignment_role === "editor"));
}
