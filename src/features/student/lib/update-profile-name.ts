import { profileNameSchema } from "./validation";

export interface UpdateProfileNameResult {
  ok: boolean;
  fullName?: string;
  error?: string;
}

export interface UpdateProfileNameDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<{ account_status: string } | null>;
  persistFullName: (
    userId: string,
    fullName: string
  ) => Promise<{ updated: boolean; error?: string }>;
  revalidate: () => void;
}

/**
 * Validates and persists ONLY the authenticated active user's `full_name`.
 * Any extra fields submitted in FormData (such as `role` or `account_status`)
 * are ignored before reaching the database.
 */
export async function updateProfileNameCore(
  formData: FormData,
  deps: UpdateProfileNameDeps
): Promise<UpdateProfileNameResult> {
  const rawName = formData.get("fullName");
  const parsed = profileNameSchema.safeParse(
    typeof rawName === "string" ? rawName : ""
  );
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a valid full name.",
    };
  }

  const user = await deps.getUser();
  if (!user) {
    return { ok: false, error: "Sign in to update your profile." };
  }

  if (deps.isAuthorizationReady()) {
    const context = await deps.getAuthorizationContext();
    if (!context || context.account_status !== "active") {
      return {
        ok: false,
        error: "Your account is not permitted to update profile details.",
      };
    }
  }

  try {
    const result = await deps.persistFullName(user.id, parsed.data);
    if (!result.updated) {
      return {
        ok: false,
        error:
          result.error ??
          "We could not save your name right now. Please try again.",
      };
    }
    deps.revalidate();
    return { ok: true, fullName: parsed.data };
  } catch {
    return {
      ok: false,
      error: "We could not save your name right now. Please try again.",
    };
  }
}
