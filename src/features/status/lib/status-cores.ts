import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  mapStatusMutationError,
  validateClearLiveStatusInput,
  validateSetLiveStatusInput,
  type ClearLiveStatusInput,
  type SetLiveStatusInput,
} from "./status-validation";

export interface LiveStatusMutationResult {
  ok: boolean;
  message?: string;
  error?: string;
  code?: string;
  updatedAt?: string | null;
  expiresAt?: string | null;
  status?: string | null;
}

export interface LiveStatusRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
  getShopSlug?: (shopId: string) => Promise<string | null>;
}

export interface LiveStatusCoreDeps {
  isAuthReady: boolean;
  userId: string | null;
  context: AuthorizationContext | null;
  client: LiveStatusRpcClient;
  revalidate: (shopId: string, shopSlug: string | null) => void;
  now?: Date;
}

function checkStatusWriteAuthorization(
  deps: LiveStatusCoreDeps,
  shopId: string
): LiveStatusMutationResult | null {
  if (!deps.userId || !deps.isAuthReady) {
    return {
      ok: false,
      error: "Please sign in with an active authorized account.",
      code: "UNAUTHENTICATED",
    };
  }
  if (!canManageShop(deps.context, shopId, "status:manage-assigned")) {
    return {
      ok: false,
      error: "You are not authorized to update live status for this shop.",
      code: "FORBIDDEN",
    };
  }
  return null;
}

export async function setShopLiveStatusCore(
  input: SetLiveStatusInput,
  deps: LiveStatusCoreDeps
): Promise<LiveStatusMutationResult> {
  const validated = validateSetLiveStatusInput(input, deps.now);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const authErr = checkStatusWriteAuthorization(deps, validated.data.shopId);
  if (authErr) return authErr;

  const { data, error } = await deps.client.rpc("set_shop_live_status", {
    target_shop: validated.data.shopId,
    new_status: validated.data.status,
    new_message: validated.data.statusMessage,
    new_expires_at: validated.data.expiresAtIso,
    change_source: validated.data.changeSource,
    expected_updated_at: validated.data.expectedUpdatedAt,
    check_concurrency: validated.data.checkConcurrency,
  });

  if (error) {
    return {
      ok: false,
      error: mapStatusMutationError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(validated.data.shopId)
    : null;
  deps.revalidate(validated.data.shopId, slug);

  const payload = (data ?? {}) as {
    status?: string;
    updatedAt?: string;
    expiresAt?: string | null;
  };

  const labelMap: Record<string, string> = {
    open: "Open now",
    closed: "Closed",
    temporarily_closed: "Temporarily unavailable",
    busy: "Busy now",
  };

  return {
    ok: true,
    message: `Live status updated to ${labelMap[validated.data.status] ?? validated.data.status}.`,
    status: payload.status ?? validated.data.status,
    updatedAt: payload.updatedAt ?? null,
    expiresAt: payload.expiresAt ?? validated.data.expiresAtIso,
  };
}

export async function clearShopLiveStatusCore(
  input: ClearLiveStatusInput,
  deps: LiveStatusCoreDeps
): Promise<LiveStatusMutationResult> {
  const validated = validateClearLiveStatusInput(input);
  if (!validated.ok) {
    return { ok: false, error: validated.error, code: "VALIDATION" };
  }

  const authErr = checkStatusWriteAuthorization(deps, validated.data.shopId);
  if (authErr) return authErr;

  const { data, error } = await deps.client.rpc("clear_shop_live_status", {
    target_shop: validated.data.shopId,
    change_source: validated.data.changeSource,
    expected_updated_at: validated.data.expectedUpdatedAt,
    check_concurrency: validated.data.checkConcurrency,
  });

  if (error) {
    return {
      ok: false,
      error: mapStatusMutationError(error),
      code: error.code,
    };
  }

  const slug = deps.client.getShopSlug
    ? await deps.client.getShopSlug(validated.data.shopId)
    : null;
  deps.revalidate(validated.data.shopId, slug);

  const payload = (data ?? {}) as {
    status?: string;
    updatedAt?: string;
  };

  return {
    ok: true,
    message:
      "Manual override cleared. Shop status now follows automatic opening hours.",
    status: payload.status ?? "unknown",
    updatedAt: payload.updatedAt ?? null,
    expiresAt: null,
  };
}
