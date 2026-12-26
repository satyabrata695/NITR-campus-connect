import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { hasPermission } from "@/features/authorization/permissions";
import { getAuthorizedImageUrls } from "@/features/media/lib/authorized-url";
import { serverEnv } from "@/lib/env.server";
import type { Enums } from "@/types/database.generated";
import type { ShopkeeperMediaItem } from "@/features/shopkeeper/lib/dashboard-server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") return null;
  const context = await getCurrentAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.role !== "admin" ||
    context.account_status !== "active" ||
    !hasPermission(context, "admin:access")
  ) {
    return null;
  }
  return { user, context };
}

export interface ShopFormOptions {
  categories: Array<{ id: string; name: string; slug: string }>;
  zones: Array<{ id: string; name: string; slug: string }>;
}

/** Loads active shop categories and campus zones (RLS-scoped; usable by admin & shopkeeper forms). */
export const getShopFormOptions = cache(async (): Promise<ShopFormOptions> => {
  try {
    const client = await createSupabaseServerClient();
    const [catsRes, zonesRes] = await Promise.all([
      client
        .from("shop_categories")
        .select("id, name, slug")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      client
        .from("campus_zones")
        .select("id, name, slug")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);
    return {
      categories: (catsRes.data ?? []) as Array<{
        id: string;
        name: string;
        slug: string;
      }>,
      zones: (zonesRes.data ?? []) as Array<{
        id: string;
        name: string;
        slug: string;
      }>,
    };
  } catch {
    return { categories: [], zones: [] };
  }
});

export interface AdminShopAuditEvent {
  id: string;
  eventType: string;
  actorName: string;
  previousPublicationStatus: Enums<"publication_status"> | null;
  newPublicationStatus: Enums<"publication_status"> | null;
  previousVerificationStatus: Enums<"verification_status"> | null;
  newVerificationStatus: Enums<"verification_status"> | null;
  note: string | null;
  createdAt: string;
}

export interface AdminShopEditData {
  id: string;
  name: string;
  slug: string;
  shopType: Enums<"shop_type">;
  catalogMode: Enums<"catalog_mode">;
  shortDescription: string | null;
  description: string | null;
  campusZoneId: string | null;
  locationDescription: string | null;
  nearbyLandmark: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactNote: string | null;
  priceRange: Enums<"price_range"> | null;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  categoryIds: string[];
  assignedShopkeepers: Array<{
    userId: string;
    name: string;
    assignmentRole: Enums<"assignment_role">;
    assignmentStatus: Enums<"assignment_status">;
  }>;
  media: ShopkeeperMediaItem[];
  auditEvents: AdminShopAuditEvent[];
  options: ShopFormOptions;
}

/** Loads complete shop record, categories, private media, assignments, and audit events for /admin/shops/[shopId]/edit. */
export const getAdminShopForEdit = cache(
  async (
    shopId: string
  ): Promise<
    | { status: "unauthorized" }
    | { status: "not_found" }
    | { status: "error"; errorMessage: string }
    | { status: "ok"; shop: AdminShopEditData }
  > => {
    if (!UUID_REGEX.test(shopId)) return { status: "not_found" };
    const auth = await requireAdminSession();
    if (!auth) return { status: "unauthorized" };

    try {
      const client = await createSupabaseServerClient();
      const [shopRes, catAssignRes, keeperRes, mediaRes, eventsRes, options] =
        await Promise.all([
          client
            .from("shops")
            .select(
              "id, name, slug, shop_type, catalog_mode, short_description, description, campus_zone_id, location_description, nearby_landmark, contact_phone, contact_email, contact_note, price_range, publication_status, verification_status, is_featured, created_at, updated_at"
            )
            .eq("id", shopId)
            .maybeSingle(),
          client
            .from("shop_category_assignments")
            .select("category_id, is_primary")
            .eq("shop_id", shopId)
            .order("is_primary", { ascending: false }),
          client
            .from("shopkeeper_assignments")
            .select(
              "user_id, assignment_role, assignment_status, profiles!shopkeeper_assignments_user_id_fkey(full_name)"
            )
            .eq("shop_id", shopId)
            .order("assignment_status", { ascending: true }),
          client
            .from("shop_media")
            .select("id, storage_path, alt_text, is_cover, sort_order, created_at, catalog_item_id")
            .eq("shop_id", shopId)
            .is("catalog_item_id", null)
            .order("is_cover", { ascending: false })
            .order("sort_order", { ascending: true }),
          client
            .from("shop_admin_events")
            .select(
              "id, event_type, actor_id, previous_publication_status, new_publication_status, previous_verification_status, new_verification_status, note, created_at"
            )
            .eq("shop_id", shopId)
            .order("created_at", { ascending: false })
            .limit(30),
          getShopFormOptions(),
        ]);

      if (shopRes.error) {
        return {
          status: "error",
          errorMessage: "We could not load this shop right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      type ShopRow = {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        catalog_mode: Enums<"catalog_mode">;
        short_description: string | null;
        description: string | null;
        campus_zone_id: string | null;
        location_description: string | null;
        nearby_landmark: string | null;
        contact_phone: string | null;
        contact_email: string | null;
        contact_note: string | null;
        price_range: Enums<"price_range"> | null;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
        is_featured: boolean;
        created_at: string;
        updated_at: string;
      };
      const s = shopRes.data as unknown as ShopRow;

      const rawMedia = (mediaRes.data ?? []) as Array<{
        id: string;
        storage_path: string;
        alt_text: string;
        is_cover: boolean;
        sort_order: number;
        created_at: string;
      }>;
      const signedMap =
        rawMedia.length > 0
          ? await getAuthorizedImageUrls(rawMedia.map((m) => m.storage_path))
          : new Map<string, { url: string | null }>();

      const media: ShopkeeperMediaItem[] = rawMedia.map((m) => ({
        id: m.id,
        storagePath: m.storage_path,
        altText: m.alt_text,
        isCover: m.is_cover,
        sortOrder: m.sort_order,
        createdAt: m.created_at,
        signedUrl: signedMap.get(m.storage_path)?.url ?? null,
      }));

      const rawEvents = (eventsRes.data ?? []) as unknown as Array<{
        id: string;
        event_type: string;
        actor_id: string;
        previous_publication_status: Enums<"publication_status"> | null;
        new_publication_status: Enums<"publication_status"> | null;
        previous_verification_status: Enums<"verification_status"> | null;
        new_verification_status: Enums<"verification_status"> | null;
        note: string | null;
        created_at: string;
      }>;

      const actorIds = Array.from(new Set(rawEvents.map((e) => e.actor_id)));
      const actorNames = new Map<string, string>();
      if (actorIds.length > 0) {
        const { data: profiles } = await client
          .from("profiles")
          .select("id, full_name")
          .in("id", actorIds);
        for (const p of (profiles ?? []) as Array<{
          id: string;
          full_name: string | null;
        }>) {
          actorNames.set(p.id, p.full_name?.trim() || "Administrator");
        }
      }

      return {
        status: "ok",
        shop: {
          id: s.id,
          name: s.name,
          slug: s.slug,
          shopType: s.shop_type,
          catalogMode: s.catalog_mode,
          shortDescription: s.short_description,
          description: s.description,
          campusZoneId: s.campus_zone_id,
          locationDescription: s.location_description,
          nearbyLandmark: s.nearby_landmark,
          contactPhone: s.contact_phone,
          contactEmail: s.contact_email,
          contactNote: s.contact_note,
          priceRange: s.price_range,
          publicationStatus: s.publication_status,
          verificationStatus: s.verification_status,
          isFeatured: s.is_featured,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
          categoryIds: ((catAssignRes.data ?? []) as Array<{ category_id: string }>).map(
            (c) => c.category_id
          ),
          assignedShopkeepers: (
            (keeperRes.data ?? []) as unknown as Array<{
              user_id: string;
              assignment_role: Enums<"assignment_role">;
              assignment_status: Enums<"assignment_status">;
              profiles: { full_name: string | null } | null;
            }>
          ).map((a) => ({
            userId: a.user_id,
            name: a.profiles?.full_name?.trim() || "Unnamed user",
            assignmentRole: a.assignment_role,
            assignmentStatus: a.assignment_status,
          })),
          media,
          auditEvents: rawEvents.map((e) => ({
            id: e.id,
            eventType: e.event_type,
            actorName: actorNames.get(e.actor_id) ?? "Administrator",
            previousPublicationStatus: e.previous_publication_status,
            newPublicationStatus: e.new_publication_status,
            previousVerificationStatus: e.previous_verification_status,
            newVerificationStatus: e.new_verification_status,
            note: e.note,
            createdAt: e.created_at,
          })),
          options,
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load shop details.",
      };
    }
  }
);
