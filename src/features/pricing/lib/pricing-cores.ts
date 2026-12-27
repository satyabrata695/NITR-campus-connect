import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  bulkPriceUpdateSchema,
  formatInrExact,
  mapPricingError,
  parseOptionalInr,
  singlePriceUpdateSchema,
  validateBulkAmount,
  type BulkPriceOperation,
} from "./pricing-validation";

export interface PricingActionResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  message?: string;
  error?: string;
  conflict?: boolean;
}

interface PricingAuthDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
  revalidate: (shopId: string) => void;
}

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function authorizeShopPricing(
  shopId: string,
  deps: PricingAuthDeps
): Promise<
  | { ok: true; context: AuthorizationContext }
  | { ok: false; error: string }
> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in to manage prices." };
  if (!deps.isAuthorizationReady()) {
    return { ok: false, error: "Authorization service is unavailable." };
  }
  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.account_status !== "active" ||
    !canManageShop(context, shopId, "catalog:manage-assigned")
  ) {
    return {
      ok: false,
      error: "You do not have permission to manage prices for this shop.",
    };
  }
  return { ok: true, context };
}

export async function updateItemPriceCore(
  formData: FormData,
  deps: PricingAuthDeps & {
    callUpdateRpc: (args: {
      target_shop: string;
      target_item: string;
      new_regular_price: number | null;
      new_discounted_price: number | null;
      new_unit: string | null;
      change_reason: string | null;
      expected_updated_at: string | null;
    }) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<
  PricingActionResult<{
    itemId: string;
    price: number | null;
    originalPrice: number | null;
    unit: string | null;
    updatedAt: string | null;
    priceUpdatedAt: string | null;
  }>
> {
  const parsed = singlePriceUpdateSchema.safeParse({
    shopId: str(formData, "shopId"),
    itemId: str(formData, "itemId"),
    priceOnEnquiry: str(formData, "priceOnEnquiry") === "true",
    regularPriceRaw: str(formData, "regularPrice"),
    discountedPriceRaw: str(formData, "discountedPrice"),
    unit: str(formData, "unit"),
    reason: str(formData, "reason"),
    expectedUpdatedAt: str(formData, "expectedUpdatedAt"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check price details.",
    };
  }

  const d = parsed.data;
  const auth = await authorizeShopPricing(d.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  let regularPrice: number | null = null;
  let discountedPrice: number | null = null;

  if (!d.priceOnEnquiry) {
    const regParsed = parseOptionalInr(d.regularPriceRaw, "Regular price");
    if (!regParsed.ok) return { ok: false, error: regParsed.error };
    regularPrice = regParsed.value;

    const discParsed = parseOptionalInr(
      d.discountedPriceRaw,
      "Discounted price"
    );
    if (!discParsed.ok) return { ok: false, error: discParsed.error };
    discountedPrice = discParsed.value;

    if (regularPrice === null && discountedPrice !== null) {
      return {
        ok: false,
        error: "Enter a regular price before setting a discounted price.",
      };
    }

    if (regularPrice !== null && discountedPrice !== null) {
      if (discountedPrice <= 0) {
        return {
          ok: false,
          error:
            "Discounted price must be greater than ₹0. To make an item free, set Regular Price to ₹0 without a discount.",
        };
      }
      if (discountedPrice >= regularPrice) {
        return {
          ok: false,
          error:
            "Discounted price must be strictly lower than the regular price.",
        };
      }
    }
  }

  const { data, error } = await deps.callUpdateRpc({
    target_shop: d.shopId,
    target_item: d.itemId,
    new_regular_price: regularPrice,
    new_discounted_price: discountedPrice,
    new_unit: d.unit,
    change_reason: d.reason,
    expected_updated_at: d.expectedUpdatedAt,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapPricingError(error ?? {}),
      conflict: error?.code === "40001",
    };
  }

  deps.revalidate(d.shopId);

  const effPrice =
    data.price === null || data.price === undefined
      ? null
      : Number(data.price);
  const origPrice =
    data.originalPrice === null || data.originalPrice === undefined
      ? null
      : Number(data.originalPrice);

  let summaryMessage = "Price updated.";
  if (effPrice === null) {
    summaryMessage = 'Updated to "Price on enquiry".';
  } else if (origPrice !== null) {
    summaryMessage = `Discounted price saved: ${formatInrExact(effPrice)} (was ${formatInrExact(origPrice)}).`;
  } else if (effPrice === 0) {
    summaryMessage = "Updated to Free (₹0).";
  } else {
    summaryMessage = `Price updated to ${formatInrExact(effPrice)}.`;
  }

  return {
    ok: true,
    data: {
      itemId: String(data.id ?? d.itemId),
      price: effPrice,
      originalPrice: origPrice,
      unit: typeof data.unit === "string" ? data.unit : null,
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
      priceUpdatedAt:
        typeof data.priceUpdatedAt === "string" ? data.priceUpdatedAt : null,
    },
    message: summaryMessage,
  };
}

export interface BulkPriceUpdatePayload {
  shopId: string;
  operation: BulkPriceOperation;
  amountRaw: string;
  reason?: string;
  items: Array<{
    itemId: string;
    expectedUpdatedAt?: string | null;
  }>;
}

export async function bulkUpdatePricesCore(
  payload: BulkPriceUpdatePayload,
  deps: PricingAuthDeps & {
    callBulkRpc: (args: {
      target_shop: string;
      target_items: Array<{
        item_id: string;
        expected_updated_at: string | null;
      }>;
      operation: BulkPriceOperation;
      amount: number;
      change_reason: string | null;
    }) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<PricingActionResult<{ updatedCount: number }>> {
  const parsed = bulkPriceUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check bulk price details.",
    };
  }

  const d = parsed.data;
  const auth = await authorizeShopPricing(d.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const amountCheck = validateBulkAmount(d.operation, d.amountRaw);
  if (!amountCheck.ok) {
    return { ok: false, error: amountCheck.error };
  }

  // Deduplicate item IDs cleanly
  const deduped = new Map<string, string | null>();
  for (const it of d.items) {
    if (!deduped.has(it.itemId)) {
      deduped.set(it.itemId, it.expectedUpdatedAt ?? null);
    }
  }

  const targetItems = Array.from(deduped.entries()).map(
    ([itemId, expectedUpdatedAt]) => ({
      item_id: itemId,
      expected_updated_at: expectedUpdatedAt,
    })
  );

  const { data, error } = await deps.callBulkRpc({
    target_shop: d.shopId,
    target_items: targetItems,
    operation: d.operation,
    amount: amountCheck.value,
    change_reason: d.reason ?? null,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapPricingError(error ?? {}),
      conflict: error?.code === "40001",
    };
  }

  deps.revalidate(d.shopId);
  const updatedCount = Number(data.updatedCount ?? targetItems.length);

  return {
    ok: true,
    data: { updatedCount },
    message: `Updated prices for ${updatedCount} ${updatedCount === 1 ? "item" : "items"} atomically.`,
  };
}
