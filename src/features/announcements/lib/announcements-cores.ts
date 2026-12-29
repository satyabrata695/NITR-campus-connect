import {
  canManageShop,
  hasPermission,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  mapAnnouncementError,
  validateSaveAnnouncementInput,
  validateTransitionAnnouncementInput,
  type SaveAnnouncementInput,
  type TransitionAnnouncementInput,
} from "./announcements-validation";

export interface AnnouncementMutationResult {
  ok: boolean;
  id?: string;
  message?: string;
  error?: string;
  code?: string;
  updatedAt?: string | null;
}

export interface AnnouncementsRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
  getShopSlug?: (shopId: string) => Promise<string | null>;
}

export interface AnnouncementsCoreDeps {
  isAuthReady: boolean;
  userId: string | null;
  context: AuthorizationContext | null;
  client: AnnouncementsRpcClient;
  revalidate: (shopId: string, shopSlug: string | null) => void;
  now?: Date;
}

function authorizeAnnouncementWrite(
  deps: AnnouncementsCoreDeps,
  shopId: string,
  requireModeration = false
): AnnouncementMutationResult | null {
  if (!deps.userId || !deps.isAuthReady) {
    return {
      ok: false,
      error: "Please sign in with an active authorized account.",
      code: "UNAUTHENTICATED",
    };
  }
  if (requireModeration) {
    if (!hasPermission(deps.context, "content:moderate")) {
      return {
        ok: false,
        error: "Administrator moderation permission is required.",
        code: "FORBIDDEN",
      };
    }
    return null;
  }
  if (!canManageShop(deps.context, shopId, "announcements:manage-assigned")) {
    return {
      ok: false,
      error: "You are not authorized to manage announcements for this shop.",
      code: "FORBIDDEN",
    };
  }
  return null;
}

export async function saveShopAnnouncementCore(
  input: SaveAnnouncementInput,
  deps: AnnouncementsCoreDeps
): Promise<AnnouncementMutationResult> {
  const validated = validateSaveAnnouncementInput(input, deps.now);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const authErr = authorizeAnnouncementWrite(deps, validated.data.shopId);
  if (authErr) return authErr;

  const d = validated.data;
  const { data, error } = await deps.client.rpc("save_shop_announcement", {
    target_shop: d.shopId,
    announcement_id: d.announcementId,
    p_title: d.title,
    p_content: d.content,
    p_announcement_type: d.announcementType,
    p_category: d.category,
    p_publication_status: d.publicationStatus,
    p_is_pinned: d.isPinned,
    p_show_upcoming_publicly: d.showUpcomingPublicly,
    p_starts_at: d.startsAtIso,
    p_expires_at: d.expiresAtIso,
    p_discount_type: d.discountType,
    p_discount_value: d.discountValue,
    p_promo_badge: d.promoBadge,
    p_linked_items: d.linkedItems,
    expected_updated_at: d.expectedUpdatedAt,
    check_concurrency: d.checkConcurrency,
  });

  if (error) {
    return {
      ok: false,
      error: mapAnnouncementError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(d.shopId)
    : null;
  deps.revalidate(d.shopId, slug);

  const payload = (data ?? {}) as { id?: string; updatedAt?: string };
  const noun = d.announcementType === "offer" ? "Offer" : "Announcement";

  return {
    ok: true,
    id: payload.id ?? d.announcementId ?? undefined,
    updatedAt: payload.updatedAt ?? null,
    message: d.announcementId
      ? `${noun} updated.`
      : d.publicationStatus === "published"
        ? `${noun} saved and published.`
        : `${noun} saved as draft.`,
  };
}

export async function transitionShopAnnouncementCore(
  input: TransitionAnnouncementInput,
  deps: AnnouncementsCoreDeps
): Promise<AnnouncementMutationResult> {
  const validated = validateTransitionAnnouncementInput(input);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const isModeration =
    validated.data.action === "moderate_unpublish" ||
    validated.data.action === "moderate_archive";
  const authErr = authorizeAnnouncementWrite(
    deps,
    validated.data.shopId,
    isModeration
  );
  if (authErr) return authErr;

  const d = validated.data;
  const { data, error } = await deps.client.rpc("transition_shop_announcement", {
    target_shop: d.shopId,
    announcement_id: d.announcementId,
    transition_action: d.action,
    new_expires_at: d.newExpiresAtIso,
    moderation_note: d.moderationNote,
    expected_updated_at: d.expectedUpdatedAt,
    check_concurrency: d.checkConcurrency,
  });

  if (error) {
    return {
      ok: false,
      error: mapAnnouncementError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(d.shopId)
    : null;
  deps.revalidate(d.shopId, slug);

  const payload = (data ?? {}) as { id?: string; updatedAt?: string };
  const messages: Record<typeof d.action, string> = {
    publish: "Published successfully.",
    unpublish: "Unpublished and returned to draft.",
    cancel_early: "Ended early and removed from active display.",
    extend_expiry: "Validity extended.",
    archive: "Archived cleanly.",
    restore: "Restored to draft.",
    toggle_pin: "Pin status updated.",
    moderate_unpublish: "Moderated and unpublished with audit record.",
    moderate_archive: "Moderated and archived with audit record.",
  };

  return {
    ok: true,
    id: payload.id ?? d.announcementId,
    updatedAt: payload.updatedAt ?? null,
    message: messages[d.action],
  };
}
