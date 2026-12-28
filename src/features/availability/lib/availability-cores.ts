import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  formatAvailabilityStateLabel,
  mapAvailabilityMutationError,
  validateBulkAvailabilityInput,
  validateSingleAvailabilityInput,
  type BulkUpdateAvailabilityInput,
  type UpdateItemAvailabilityInput,
} from "./availability-validation";

export interface AvailabilityMutationResult {
  ok: boolean;
  message?: string;
  error?: string;
  code?: string;
  updatedCount?: number;
  availabilityStatus?: string | null;
  availabilityUpdatedAt?: string | null;
  updatedAt?: string | null;
}

export interface AvailabilityRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
  getShopSlug?: (shopId: string) => Promise<string | null>;
}

export interface AvailabilityCoreDeps {
  isAuthReady: boolean;
  userId: string | null;
  context: AuthorizationContext | null;
  client: AvailabilityRpcClient;
  revalidate: (shopId: string, shopSlug: string | null) => void;
  now?: Date;
}

function checkAvailabilityWriteAuthorization(
  deps: AvailabilityCoreDeps,
  shopId: string
): AvailabilityMutationResult | null {
  if (!deps.userId || !deps.isAuthReady) {
    return {
      ok: false,
      error: "Please sign in with an active authorized account.",
      code: "UNAUTHENTICATED",
    };
  }
  if (!canManageShop(deps.context, shopId, "catalog:manage-assigned")) {
    return {
      ok: false,
      error: "You are not authorized to update item availability for this shop.",
      code: "FORBIDDEN",
    };
  }
  return null;
}

export async function updateItemAvailabilityCore(
  input: UpdateItemAvailabilityInput,
  deps: AvailabilityCoreDeps
): Promise<AvailabilityMutationResult> {
  const validated = validateSingleAvailabilityInput(input, deps.now);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const authErr = checkAvailabilityWriteAuthorization(
    deps,
    validated.data.shopId
  );
  if (authErr) return authErr;

  const { data, error } = await deps.client.rpc(
    "update_catalog_item_availability",
    {
      target_shop: validated.data.shopId,
      target_item: validated.data.itemId,
      new_status: validated.data.status,
      new_message: validated.data.availabilityMessage,
      new_expected_restock_at: validated.data.expectedRestockAtIso,
      change_source: validated.data.changeSource,
      expected_updated_at: validated.data.expectedUpdatedAt,
      check_concurrency: validated.data.checkConcurrency,
    }
  );

  if (error) {
    return {
      ok: false,
      error: mapAvailabilityMutationError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(validated.data.shopId)
    : null;
  deps.revalidate(validated.data.shopId, slug);

  const payload = (data ?? {}) as {
    availabilityStatus?: string;
    availabilityUpdatedAt?: string | null;
    updatedAt?: string | null;
  };

  return {
    ok: true,
    message: `Item marked as ${formatAvailabilityStateLabel(validated.data.status)}.`,
    updatedCount: 1,
    availabilityStatus: payload.availabilityStatus ?? validated.data.status,
    availabilityUpdatedAt: payload.availabilityUpdatedAt ?? null,
    updatedAt: payload.updatedAt ?? null,
  };
}

export async function bulkUpdateItemsAvailabilityCore(
  input: BulkUpdateAvailabilityInput,
  deps: AvailabilityCoreDeps
): Promise<AvailabilityMutationResult> {
  const validated = validateBulkAvailabilityInput(input, deps.now);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const authErr = checkAvailabilityWriteAuthorization(
    deps,
    validated.data.shopId
  );
  if (authErr) return authErr;

  const { data, error } = await deps.client.rpc(
    "bulk_update_catalog_availability",
    {
      target_shop: validated.data.shopId,
      target_items: validated.data.items,
      new_status: validated.data.status,
      new_message: validated.data.availabilityMessage,
      new_expected_restock_at: validated.data.expectedRestockAtIso,
      change_source: validated.data.changeSource,
    }
  );

  if (error) {
    return {
      ok: false,
      error: mapAvailabilityMutationError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(validated.data.shopId)
    : null;
  deps.revalidate(validated.data.shopId, slug);

  const payload = (data ?? {}) as {
    updatedCount?: number;
    availabilityStatus?: string;
  };
  const count = payload.updatedCount ?? validated.data.items.length;

  return {
    ok: true,
    message: `Updated ${count} ${count === 1 ? "item" : "items"} to ${formatAvailabilityStateLabel(validated.data.status)}.`,
    updatedCount: count,
    availabilityStatus: payload.availabilityStatus ?? validated.data.status,
  };
}
