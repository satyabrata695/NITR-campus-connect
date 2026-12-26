import {
  composeRequestMessage,
  shopkeeperRequestInputSchema,
  type RequestType,
} from "./validation";

export interface SubmitShopkeeperRequestResult {
  ok: boolean;
  requestId?: string;
  requestType?: RequestType;
  targetName?: string;
  error?: string;
  duplicate?: boolean;
}

export interface SubmitShopkeeperRequestDeps {
  getUser: () => Promise<{
    id: string;
    email_confirmed_at?: string | null;
  } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<{ account_status: string } | null>;
  verifyPublicShop: (
    shopId: string
  ) => Promise<{ exists: boolean; name?: string; error?: boolean }>;
  insertRequest: (payload: {
    requesterId: string;
    shopId: string | null;
    proposedShopName: string | null;
    message: string;
  }) => Promise<{ id?: string; errorCode?: string; error?: boolean }>;
  revalidate: () => void;
}

/**
 * Validates and submits a shopkeeper access request for the authenticated,
 * email-confirmed, active user.
 *
 * Security guarantees:
 * - Derives `requester_id` strictly from the verified server session.
 * - Ignores any client-supplied status, reviewer, role, or assignment fields.
 * - Enforces `access_request_target` exclusivity (`shop_id` XOR `proposed_shop_name`).
 * - Verifies existing shops are publicly discoverable before insertion.
 */
export async function submitShopkeeperRequestCore(
  formData: FormData,
  deps: SubmitShopkeeperRequestDeps
): Promise<SubmitShopkeeperRequestResult> {
  const raw = {
    requestType:
      typeof formData.get("requestType") === "string"
        ? String(formData.get("requestType"))
        : "",
    shopId:
      typeof formData.get("shopId") === "string"
        ? String(formData.get("shopId"))
        : "",
    proposedShopName:
      typeof formData.get("proposedShopName") === "string"
        ? String(formData.get("proposedShopName"))
        : "",
    relationship:
      typeof formData.get("relationship") === "string"
        ? String(formData.get("relationship"))
        : "",
    message:
      typeof formData.get("message") === "string"
        ? String(formData.get("message"))
        : "",
  };

  const parsed = shopkeeperRequestInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Check the request fields and try again.",
    };
  }

  const user = await deps.getUser();
  if (!user) {
    return {
      ok: false,
      error: "Sign in to submit a shopkeeper access request.",
    };
  }

  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verify your email address before submitting a shopkeeper access request.",
    };
  }

  if (deps.isAuthorizationReady()) {
    const context = await deps.getAuthorizationContext();
    if (!context || context.account_status !== "active") {
      return {
        ok: false,
        error:
          "Your account is not currently eligible to submit shopkeeper requests.",
      };
    }
  }

  let targetName = parsed.data.proposedShopName;
  let shopId: string | null = null;
  let proposedShopName: string | null = null;

  if (parsed.data.requestType === "existing") {
    try {
      const shopCheck = await deps.verifyPublicShop(parsed.data.shopId);
      if (shopCheck.error) {
        return {
          ok: false,
          error:
            "We could not verify the selected shop right now. Please try again shortly.",
        };
      }
      if (!shopCheck.exists) {
        return {
          ok: false,
          error:
            "The selected shop is not available in the public directory. Choose a listed shop or request a new shop listing.",
        };
      }
      shopId = parsed.data.shopId;
      targetName = shopCheck.name ?? "Selected campus shop";
    } catch {
      return {
        ok: false,
        error:
          "We could not verify the selected shop right now. Please try again shortly.",
      };
    }
  } else {
    proposedShopName = parsed.data.proposedShopName;
    targetName = parsed.data.proposedShopName;
  }

  const composedMessage = composeRequestMessage(
    parsed.data.relationship,
    parsed.data.message
  );

  try {
    const inserted = await deps.insertRequest({
      requesterId: user.id,
      shopId,
      proposedShopName,
      message: composedMessage,
    });

    if (inserted.errorCode === "23505") {
      return {
        ok: false,
        duplicate: true,
        error:
          "You already have a pending request for this shop. View your submitted requests to check its status.",
      };
    }

    if (inserted.error || !inserted.id) {
      return {
        ok: false,
        error:
          "We could not submit your shopkeeper request right now. Please try again shortly.",
      };
    }

    deps.revalidate();
    return {
      ok: true,
      requestId: inserted.id,
      requestType: parsed.data.requestType,
      targetName,
    };
  } catch {
    return {
      ok: false,
      error:
        "We could not submit your shopkeeper request right now. Please try again shortly.",
    };
  }
}
