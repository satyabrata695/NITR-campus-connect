import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  catalogCategoryArchiveSchema,
  catalogCategoryCreateSchema,
  catalogCategoryUpdateSchema,
  catalogItemArchiveSchema,
  catalogItemCreateSchema,
  catalogItemUpdateSchema,
  mapCatalogError,
  parseInrPrice,
} from "./catalog-validation";

export interface CatalogActionResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  message?: string;
  error?: string;
}

interface CatalogAuthDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
  revalidate: (shopId: string) => void;
}

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function authorizeShopCatalog(
  shopId: string,
  deps: CatalogAuthDeps
): Promise<
  | { ok: true; context: AuthorizationContext }
  | { ok: false; error: string }
> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in to manage the catalogue." };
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
      error: "You do not have permission to manage this shop's catalogue.",
    };
  }
  return { ok: true, context };
}

export async function createCatalogCategoryCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    insertCategory: (row: {
      shop_id: string;
      name: string;
      description: string | null;
      sort_order: number;
    }) => Promise<{
      data?: { id: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ categoryId: string }>> {
  const parsed = catalogCategoryCreateSchema.safeParse({
    shopId: str(formData, "shopId"),
    name: str(formData, "name"),
    description: str(formData, "description"),
    sortOrder: str(formData, "sortOrder"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check category details.",
    };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.insertCategory({
    shop_id: parsed.data.shopId,
    name: parsed.data.name,
    description: parsed.data.description,
    sort_order: parsed.data.sortOrder,
  });

  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(parsed.data.shopId);
  return {
    ok: true,
    data: { categoryId: data.id },
    message: `Category "${parsed.data.name}" added.`,
  };
}

export async function updateCatalogCategoryCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    updateCategory: (
      shopId: string,
      categoryId: string,
      fields: { name: string; description: string | null; sort_order: number }
    ) => Promise<{
      data?: { id: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ categoryId: string }>> {
  const parsed = catalogCategoryUpdateSchema.safeParse({
    shopId: str(formData, "shopId"),
    categoryId: str(formData, "categoryId"),
    name: str(formData, "name"),
    description: str(formData, "description"),
    sortOrder: str(formData, "sortOrder"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check category details.",
    };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.updateCategory(
    parsed.data.shopId,
    parsed.data.categoryId,
    {
      name: parsed.data.name,
      description: parsed.data.description,
      sort_order: parsed.data.sortOrder,
    }
  );
  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(parsed.data.shopId);
  return {
    ok: true,
    data: { categoryId: data.id },
    message: `Category "${parsed.data.name}" saved.`,
  };
}

export async function toggleCatalogCategoryArchiveCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    setCategoryActive: (
      shopId: string,
      categoryId: string,
      isActive: boolean
    ) => Promise<{
      data?: { id: string; name?: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ categoryId: string; isActive: boolean }>> {
  const parsed = catalogCategoryArchiveSchema.safeParse({
    shopId: str(formData, "shopId"),
    categoryId: str(formData, "categoryId"),
    isActive: str(formData, "isActive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, error: "Invalid category request." };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.setCategoryActive(
    parsed.data.shopId,
    parsed.data.categoryId,
    parsed.data.isActive
  );
  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(parsed.data.shopId);
  return {
    ok: true,
    data: { categoryId: data.id, isActive: parsed.data.isActive },
    message: parsed.data.isActive
      ? "Category restored."
      : "Category archived.",
  };
}

export async function createCatalogItemCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    insertItem: (row: {
      shop_id: string;
      catalog_category_id: string;
      name: string;
      description: string | null;
      item_type: "food" | "product" | "service";
      price: number | null;
      currency: "INR";
      unit: string | null;
      availability_status: "available" | "low_stock" | "out_of_stock" | "temporarily_unavailable" | "unknown";
      dietary_type: "veg" | "non-veg" | "egg" | "vegan" | null;
      is_featured: boolean;
      is_active: boolean;
      is_archived: false;
      sort_order: number;
    }) => Promise<{
      data?: { id: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ itemId: string }>> {
  const itemTypeRaw = str(formData, "itemType");
  const parsed = catalogItemCreateSchema.safeParse({
    shopId: str(formData, "shopId"),
    categoryId: str(formData, "categoryId"),
    name: str(formData, "name"),
    description: str(formData, "description"),
    itemType: itemTypeRaw,
    priceRaw: str(formData, "price"),
    unit: str(formData, "unit"),
    availabilityStatus: str(formData, "availabilityStatus") || "available",
    dietaryType: itemTypeRaw === "food" ? str(formData, "dietaryType") : "",
    isFeatured: str(formData, "isFeatured") === "true",
    visibilityState: str(formData, "visibilityState") || "active",
    sortOrder: str(formData, "sortOrder"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check item details.",
    };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const priceRes = parseInrPrice(parsed.data.priceRaw);
  if (!priceRes.ok) return { ok: false, error: priceRes.error };

  const d = parsed.data;
  const { data, error } = await deps.insertItem({
    shop_id: d.shopId,
    catalog_category_id: d.categoryId,
    name: d.name,
    description: d.description,
    item_type: d.itemType,
    price: priceRes.value,
    currency: "INR",
    unit: d.unit,
    availability_status: d.availabilityStatus,
    dietary_type: d.itemType === "food" ? d.dietaryType : null,
    is_featured: d.isFeatured,
    is_active: d.visibilityState === "active",
    is_archived: false,
    sort_order: d.sortOrder,
  });

  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(d.shopId);
  return {
    ok: true,
    data: { itemId: data.id },
    message: `"${d.name}" added to catalogue.`,
  };
}

export async function updateCatalogItemCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    updateItem: (
      shopId: string,
      itemId: string,
      fields: {
        catalog_category_id: string;
        name: string;
        description: string | null;
        item_type: "food" | "product" | "service";
        price: number | null;
        unit: string | null;
        availability_status: "available" | "low_stock" | "out_of_stock" | "temporarily_unavailable" | "unknown";
        dietary_type: "veg" | "non-veg" | "egg" | "vegan" | null;
        is_featured: boolean;
        is_active: boolean;
        is_archived: false;
        sort_order: number;
      }
    ) => Promise<{
      data?: { id: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ itemId: string }>> {
  const itemTypeRaw = str(formData, "itemType");
  const parsed = catalogItemUpdateSchema.safeParse({
    shopId: str(formData, "shopId"),
    itemId: str(formData, "itemId"),
    categoryId: str(formData, "categoryId"),
    name: str(formData, "name"),
    description: str(formData, "description"),
    itemType: itemTypeRaw,
    priceRaw: str(formData, "price"),
    unit: str(formData, "unit"),
    availabilityStatus: str(formData, "availabilityStatus") || "available",
    dietaryType: itemTypeRaw === "food" ? str(formData, "dietaryType") : "",
    isFeatured: str(formData, "isFeatured") === "true",
    visibilityState: str(formData, "visibilityState") || "active",
    sortOrder: str(formData, "sortOrder"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check item details.",
    };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const priceRes = parseInrPrice(parsed.data.priceRaw);
  if (!priceRes.ok) return { ok: false, error: priceRes.error };

  const d = parsed.data;
  const { data, error } = await deps.updateItem(d.shopId, d.itemId, {
    catalog_category_id: d.categoryId,
    name: d.name,
    description: d.description,
    item_type: d.itemType,
    price: priceRes.value,
    unit: d.unit,
    availability_status: d.availabilityStatus,
    dietary_type: d.itemType === "food" ? d.dietaryType : null,
    is_featured: d.isFeatured,
    is_active: d.visibilityState === "active",
    is_archived: false,
    sort_order: d.sortOrder,
  });

  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(d.shopId);
  return {
    ok: true,
    data: { itemId: data.id },
    message: `"${d.name}" saved.`,
  };
}

export async function setCatalogItemArchiveCore(
  formData: FormData,
  deps: CatalogAuthDeps & {
    setArchive: (
      shopId: string,
      itemId: string,
      archive: boolean
    ) => Promise<{
      data?: { id: string; name?: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<CatalogActionResult<{ itemId: string; archived: boolean }>> {
  const parsed = catalogItemArchiveSchema.safeParse({
    shopId: str(formData, "shopId"),
    itemId: str(formData, "itemId"),
    archive: str(formData, "archive") === "true",
  });
  if (!parsed.success) {
    return { ok: false, error: "Invalid archive request." };
  }

  const auth = await authorizeShopCatalog(parsed.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.setArchive(
    parsed.data.shopId,
    parsed.data.itemId,
    parsed.data.archive
  );
  if (error || !data?.id) {
    return { ok: false, error: mapCatalogError(error ?? {}) };
  }

  deps.revalidate(parsed.data.shopId);
  return {
    ok: true,
    data: { itemId: data.id, archived: parsed.data.archive },
    message: parsed.data.archive
      ? "Item archived and hidden from public view."
      : "Item restored as a draft. Activate it when ready to display publicly.",
  };
}
