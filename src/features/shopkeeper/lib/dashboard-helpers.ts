import { z } from "zod";
import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import type { Enums } from "@/types/database.generated";

const uuidSchema = z.string().trim().uuid("Invalid identifier.");

export const setCoverSchema = z.object({
  shopId: uuidSchema,
  mediaId: uuidSchema,
});

export interface ShopPublicationMeta {
  isPubliclyDiscoverable: boolean;
  publicationLabel: string;
  publicationVariant: "success" | "secondary" | "destructive";
  verificationLabel: string;
  verificationVariant: "success" | "warning" | "secondary" | "destructive";
  visibilityExplanation: string;
}

export function getShopPublicationMeta(
  publicationStatus: Enums<"publication_status">,
  verificationStatus: Enums<"verification_status">
): ShopPublicationMeta {
  const isPubliclyDiscoverable =
    publicationStatus === "published" && verificationStatus === "verified";

  const publicationLabel =
    publicationStatus === "published"
      ? "Published"
      : publicationStatus === "archived"
        ? "Archived"
        : "Draft";
  const publicationVariant =
    publicationStatus === "published"
      ? "success"
      : publicationStatus === "archived"
        ? "destructive"
        : "secondary";

  const verificationLabel =
    verificationStatus === "verified"
      ? "Verified"
      : verificationStatus === "pending"
        ? "Verification pending"
        : verificationStatus === "rejected"
          ? "Verification rejected"
          : "Unverified";
  const verificationVariant =
    verificationStatus === "verified"
      ? "success"
      : verificationStatus === "pending"
        ? "warning"
        : verificationStatus === "rejected"
          ? "destructive"
          : "secondary";

  let visibilityExplanation =
    "This shop is published and verified. Students and campus visitors can discover it in the public directory.";
  if (publicationStatus === "draft" && verificationStatus !== "verified") {
    visibilityExplanation =
      "This shop is currently a draft and unverified. It is hidden from the public directory until an administrator verifies and publishes it.";
  } else if (publicationStatus === "draft") {
    visibilityExplanation =
      "This shop is currently a draft and is not visible in the public directory until an administrator publishes it.";
  } else if (verificationStatus !== "verified") {
    visibilityExplanation =
      "This shop is not yet verified. Public directory visibility requires both published and verified status from an administrator.";
  }

  return {
    isPubliclyDiscoverable,
    publicationLabel,
    publicationVariant,
    verificationLabel,
    verificationVariant,
    visibilityExplanation,
  };
}

export function formatShopTypeLabel(shopType: Enums<"shop_type">): string {
  switch (shopType) {
    case "restaurant":
      return "Restaurant";
    case "cafe-canteen":
      return "Café / Canteen";
    case "retail-store":
      return "Retail Store";
    case "print-stationery":
      return "Printing & Stationery";
    case "repair-service":
      return "Repair & Campus Service";
  }
}

export function formatCatalogModeLabel(mode: Enums<"catalog_mode">): string {
  switch (mode) {
    case "menu":
      return "Menu & Prices";
    case "products":
      return "Products & Supplies";
    case "services":
      return "Services & Rates";
  }
}

export interface SetShopCoverResult {
  ok: boolean;
  message?: string;
  error?: string;
}

export async function setShopCoverCore(
  formData: FormData,
  deps: {
    getUser: () => Promise<{ id: string } | null>;
    isAuthorizationReady: () => boolean;
    getAuthorizationContext: () => Promise<AuthorizationContext | null>;
    callSetCoverRpc: (
      shopId: string,
      mediaId: string
    ) => Promise<{ data?: boolean | null; error?: { message?: string } | null }>;
    revalidate: (shopId: string) => void;
  }
): Promise<SetShopCoverResult> {
  const checked = setCoverSchema.safeParse({
    shopId: String(formData.get("shopId") ?? ""),
    mediaId: String(formData.get("mediaId") ?? ""),
  });
  if (!checked.success) {
    return { ok: false, error: "Invalid shop or image identifier." };
  }

  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in to manage shop images." };
  if (!deps.isAuthorizationReady()) {
    return { ok: false, error: "Authorization is unavailable right now." };
  }
  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    !canManageShop(context, checked.data.shopId)
  ) {
    return {
      ok: false,
      error: "You do not have permission to manage images for this shop.",
    };
  }

  try {
    const { data, error } = await deps.callSetCoverRpc(
      checked.data.shopId,
      checked.data.mediaId
    );
    if (error || data !== true) {
      return {
        ok: false,
        error: "We could not update the cover image right now. Please try again.",
      };
    }
    deps.revalidate(checked.data.shopId);
    return { ok: true, message: "Cover photograph updated." };
  } catch {
    return {
      ok: false,
      error: "Unable to connect. Please try again shortly.",
    };
  }
}
