import {
  canManageShop,
  hasPermission,
  type AuthorizationContext,
  type Permission,
} from "@/features/authorization/permissions";
import {
  adminCreateShopSchema,
  adminShopLifecycleSchema,
  adminUpdateShopSchema,
  mapShopMutationError,
  shopkeeperUpdateShopInfoSchema,
  type ShopLifecycleAction,
} from "./shop-management-validation";

export interface ShopMutationResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  message?: string;
  error?: string;
}

interface AuthDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
}

function getString(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw : "";
}

function getCategoryIds(formData: FormData): string[] {
  const values = formData
    .getAll("categoryIds")
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
  return Array.from(new Set(values));
}

async function verifyAdminPermission(
  deps: AuthDeps,
  permission: Permission
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in as an administrator first." };
  if (!deps.isAuthorizationReady()) {
    return { ok: false, error: "Authorization service is unavailable." };
  }
  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.role !== "admin" ||
    context.account_status !== "active" ||
    !hasPermission(context, permission)
  ) {
    return {
      ok: false,
      error: "Administrator privileges are required for this action.",
    };
  }
  return { ok: true };
}

export async function createAdminShopCore(
  formData: FormData,
  deps: AuthDeps & {
    callCreateRpc: (
      args: Record<string, unknown>
    ) => Promise<{
      data?: {
        shop_id?: string;
        slug?: string;
        publication_status?: string;
        verification_status?: string;
      } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (slug?: string) => void;
  }
): Promise<
  ShopMutationResult<{
    shopId: string;
    slug: string;
    publicationStatus: string;
    verificationStatus: string;
  }>
> {
  const guard = await verifyAdminPermission(deps, "shops:create");
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = adminCreateShopSchema.safeParse({
    name: getString(formData, "name"),
    slug: getString(formData, "slug"),
    shopType: getString(formData, "shopType"),
    catalogMode: getString(formData, "catalogMode") || "menu",
    shortDescription: getString(formData, "shortDescription"),
    description: getString(formData, "description"),
    campusZoneId: getString(formData, "campusZoneId"),
    locationDescription: getString(formData, "locationDescription"),
    nearbyLandmark: getString(formData, "nearbyLandmark"),
    contactPhone: getString(formData, "contactPhone"),
    contactEmail: getString(formData, "contactEmail"),
    contactNote: getString(formData, "contactNote"),
    priceRange: getString(formData, "priceRange"),
    isFeatured: getString(formData, "isFeatured") === "true",
    categoryIds: getCategoryIds(formData),
    initialVerification:
      getString(formData, "initialVerification") || "unverified",
    initialPublication: getString(formData, "initialPublication") || "draft",
    auditNote: getString(formData, "auditNote"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the shop form fields.",
    };
  }

  const d = parsed.data;
  const { data, error } = await deps.callCreateRpc({
    p_name: d.name,
    p_shop_type: d.shopType,
    p_catalog_mode: d.catalogMode,
    p_slug: d.slug,
    p_short_description: d.shortDescription,
    p_description: d.description,
    p_campus_zone_id: d.campusZoneId,
    p_location_description: d.locationDescription,
    p_nearby_landmark: d.nearbyLandmark,
    p_contact_phone: d.contactPhone,
    p_contact_email: d.contactEmail,
    p_contact_note: d.contactNote,
    p_price_range: d.priceRange,
    p_is_featured: d.isFeatured,
    p_category_ids: d.categoryIds,
    p_initial_verification: d.initialVerification,
    p_initial_publication: d.initialPublication,
    p_audit_note: d.auditNote,
  });

  if (error || !data?.shop_id || !data?.slug) {
    return {
      ok: false,
      error: mapShopMutationError(error ?? {}),
    };
  }

  deps.revalidate(data.slug);
  return {
    ok: true,
    data: {
      shopId: data.shop_id,
      slug: data.slug,
      publicationStatus: data.publication_status ?? d.initialPublication,
      verificationStatus: data.verification_status ?? d.initialVerification,
    },
    message: `Shop "${d.name}" created.`,
  };
}

export async function updateAdminShopCore(
  formData: FormData,
  deps: AuthDeps & {
    callUpdateRpc: (
      args: Record<string, unknown>
    ) => Promise<{
      data?: { shop_id?: string; slug?: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (shopId: string, slug?: string) => void;
  }
): Promise<ShopMutationResult<{ shopId: string; slug: string }>> {
  const guard = await verifyAdminPermission(deps, "shops:update-any");
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = adminUpdateShopSchema.safeParse({
    shopId: getString(formData, "shopId"),
    name: getString(formData, "name"),
    slug: getString(formData, "slug"),
    shopType: getString(formData, "shopType"),
    catalogMode: getString(formData, "catalogMode"),
    shortDescription: getString(formData, "shortDescription"),
    description: getString(formData, "description"),
    campusZoneId: getString(formData, "campusZoneId"),
    locationDescription: getString(formData, "locationDescription"),
    nearbyLandmark: getString(formData, "nearbyLandmark"),
    contactPhone: getString(formData, "contactPhone"),
    contactEmail: getString(formData, "contactEmail"),
    contactNote: getString(formData, "contactNote"),
    priceRange: getString(formData, "priceRange"),
    isFeatured: getString(formData, "isFeatured") === "true",
    categoryIds: getCategoryIds(formData),
    auditNote: getString(formData, "auditNote"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the shop details.",
    };
  }

  const d = parsed.data;
  const { data, error } = await deps.callUpdateRpc({
    p_shop_id: d.shopId,
    p_name: d.name,
    p_slug: d.slug,
    p_shop_type: d.shopType,
    p_catalog_mode: d.catalogMode,
    p_short_description: d.shortDescription,
    p_description: d.description,
    p_campus_zone_id: d.campusZoneId,
    p_location_description: d.locationDescription,
    p_nearby_landmark: d.nearbyLandmark,
    p_contact_phone: d.contactPhone,
    p_contact_email: d.contactEmail,
    p_contact_note: d.contactNote,
    p_price_range: d.priceRange,
    p_is_featured: d.isFeatured,
    p_category_ids: d.categoryIds,
    p_audit_note: d.auditNote,
  });

  if (error || !data?.shop_id) {
    return { ok: false, error: mapShopMutationError(error ?? {}) };
  }

  deps.revalidate(d.shopId, data.slug ?? d.slug);
  return {
    ok: true,
    data: { shopId: d.shopId, slug: data.slug ?? d.slug },
    message: "Shop details updated.",
  };
}

const LIFECYCLE_SUCCESS_LABELS: Record<ShopLifecycleAction, string> = {
  verify: "Shop marked as verified.",
  unverify: "Shop verification removed (unpublished if previously live).",
  publish: "Shop published to the public directory.",
  unpublish: "Shop unpublished and moved back to draft.",
  archive: "Shop archived. Assignments, menus, media, and audit records were preserved.",
  restore: "Shop restored to a safe draft state for review before republication.",
};

export async function transitionShopLifecycleCore(
  formData: FormData,
  deps: AuthDeps & {
    callLifecycleRpc: (
      args: Record<string, unknown>
    ) => Promise<{
      data?: {
        shop_id?: string;
        publication_status?: string;
        verification_status?: string;
      } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (shopId: string) => void;
  }
): Promise<
  ShopMutationResult<{
    shopId: string;
    publicationStatus: string;
    verificationStatus: string;
  }>
> {
  const parsed = adminShopLifecycleSchema.safeParse({
    shopId: getString(formData, "shopId"),
    action: getString(formData, "action"),
    note: getString(formData, "note"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid lifecycle action.",
    };
  }

  const requiredPerm: Permission =
    parsed.data.action === "archive" || parsed.data.action === "restore"
      ? "shops:archive"
      : "shops:update-any";

  const guard = await verifyAdminPermission(deps, requiredPerm);
  if (!guard.ok) return { ok: false, error: guard.error };

  const { data, error } = await deps.callLifecycleRpc({
    target_shop: parsed.data.shopId,
    lifecycle_action: parsed.data.action,
    action_note: parsed.data.note,
  });

  if (error || !data?.shop_id) {
    return { ok: false, error: mapShopMutationError(error ?? {}) };
  }

  deps.revalidate(parsed.data.shopId);
  return {
    ok: true,
    data: {
      shopId: data.shop_id,
      publicationStatus: data.publication_status ?? "",
      verificationStatus: data.verification_status ?? "",
    },
    message: LIFECYCLE_SUCCESS_LABELS[parsed.data.action],
  };
}

export async function shopkeeperUpdateShopInfoCore(
  formData: FormData,
  deps: AuthDeps & {
    persistShopInfo: (payload: {
      shopId: string;
      fields: {
        name: string;
        short_description: string | null;
        description: string | null;
        campus_zone_id: string | null;
        location_description: string | null;
        nearby_landmark: string | null;
        contact_phone: string | null;
        contact_email: string | null;
        contact_note: string | null;
        price_range: "budget" | "moderate" | "premium" | null;
      };
      categoryIds: string[];
    }) => Promise<{ error?: { code?: string; message?: string } | null }>;
    revalidate: (shopId: string) => void;
  }
): Promise<ShopMutationResult<{ shopId: string }>> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in to edit shop information." };
  if (!deps.isAuthorizationReady()) {
    return { ok: false, error: "Authorization service is unavailable." };
  }

  const parsed = shopkeeperUpdateShopInfoSchema.safeParse({
    shopId: getString(formData, "shopId"),
    name: getString(formData, "name"),
    shortDescription: getString(formData, "shortDescription"),
    description: getString(formData, "description"),
    campusZoneId: getString(formData, "campusZoneId"),
    locationDescription: getString(formData, "locationDescription"),
    nearbyLandmark: getString(formData, "nearbyLandmark"),
    contactPhone: getString(formData, "contactPhone"),
    contactEmail: getString(formData, "contactEmail"),
    contactNote: getString(formData, "contactNote"),
    priceRange: getString(formData, "priceRange"),
    categoryIds: getCategoryIds(formData),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your shop details.",
    };
  }

  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.account_status !== "active" ||
    !canManageShop(context, parsed.data.shopId, "shops:update-assigned")
  ) {
    return {
      ok: false,
      error: "You do not have permission to edit this shop.",
    };
  }

  const d = parsed.data;
  const { error } = await deps.persistShopInfo({
    shopId: d.shopId,
    fields: {
      name: d.name,
      short_description: d.shortDescription,
      description: d.description,
      campus_zone_id: d.campusZoneId,
      location_description: d.locationDescription,
      nearby_landmark: d.nearbyLandmark,
      contact_phone: d.contactPhone,
      contact_email: d.contactEmail,
      contact_note: d.contactNote,
      price_range: d.priceRange,
    },
    categoryIds: d.categoryIds,
  });

  if (error) {
    return { ok: false, error: mapShopMutationError(error) };
  }

  deps.revalidate(d.shopId);
  return {
    ok: true,
    data: { shopId: d.shopId },
    message: "Shop information saved.",
  };
}
