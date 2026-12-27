import {
  canManageShop,
  type AuthorizationContext,
} from "@/features/authorization/permissions";
import {
  deleteExceptionDateSchema,
  mapHoursError,
  validateExceptionRangeInput,
  validateWeeklyScheduleDraft,
  weeklySaveEnvelopeSchema,
  type ExceptionRangeInput,
  type ExceptionSessionPayload,
  type WeeklyDbEntry,
  type WeeklyScheduleDraft,
} from "./hours-validation";

export interface HoursActionResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  message?: string;
  error?: string;
  conflict?: boolean;
}

interface HoursAuthDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
  revalidate: (shopId: string) => void;
}

async function authorizeShopHours(
  shopId: string,
  deps: HoursAuthDeps
): Promise<
  | { ok: true; context: AuthorizationContext }
  | { ok: false; error: string }
> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Sign in to manage opening hours." };
  if (!deps.isAuthorizationReady()) {
    return { ok: false, error: "Authorization service is unavailable." };
  }
  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.account_status !== "active" ||
    !canManageShop(context, shopId, "hours:manage-assigned")
  ) {
    return {
      ok: false,
      error: "You do not have permission to manage opening hours for this shop.",
    };
  }
  return { ok: true, context };
}

export interface SaveWeeklyHoursPayload {
  shopId: string;
  draft: WeeklyScheduleDraft;
  expectedScheduleUpdatedAt?: string | null;
  checkConcurrency?: boolean;
}

export async function saveWeeklyHoursCore(
  payload: SaveWeeklyHoursPayload,
  deps: HoursAuthDeps & {
    callReplaceRpc: (args: {
      target_shop: string;
      entries: WeeklyDbEntry[];
      expected_schedule_updated_at: string | null;
      check_concurrency: boolean;
    }) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<
  HoursActionResult<{ updatedCount: number; scheduleUpdatedAt: string | null }>
> {
  const env = weeklySaveEnvelopeSchema.safeParse({
    shopId: payload.shopId,
    expectedScheduleUpdatedAt: payload.expectedScheduleUpdatedAt ?? null,
    checkConcurrency: Boolean(payload.checkConcurrency),
  });
  if (!env.success) {
    return {
      ok: false,
      error: env.error.issues[0]?.message ?? "Invalid schedule request.",
    };
  }

  const auth = await authorizeShopHours(env.data.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const validated = validateWeeklyScheduleDraft(payload.draft);
  if (!validated.ok) return { ok: false, error: validated.error };

  const { data, error } = await deps.callReplaceRpc({
    target_shop: env.data.shopId,
    entries: validated.entries,
    expected_schedule_updated_at: env.data.expectedScheduleUpdatedAt,
    check_concurrency: env.data.checkConcurrency,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapHoursError(error ?? {}),
      conflict: error?.code === "40001",
    };
  }

  deps.revalidate(env.data.shopId);
  const updatedCount = Number(data.updatedCount ?? validated.entries.length);
  const scheduleUpdatedAt =
    typeof data.scheduleUpdatedAt === "string" ? data.scheduleUpdatedAt : null;

  return {
    ok: true,
    data: { updatedCount, scheduleUpdatedAt },
    message:
      updatedCount === 0
        ? "Weekly hours cleared. Days without listed hours will display as unknown."
        : `Weekly opening hours saved (${updatedCount} ${updatedCount === 1 ? "schedule entry" : "schedule entries"}).`,
  };
}

export async function upsertExceptionRangeCore(
  payload: ExceptionRangeInput,
  deps: HoursAuthDeps & {
    callUpsertRpc: (args: {
      target_shop: string;
      start_date: string;
      end_date: string;
      sessions: ExceptionSessionPayload[];
      is_closed: boolean;
      reason: string | null;
      replace_existing: boolean;
      expected_schedule_updated_at: string | null;
      check_concurrency: boolean;
    }) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<
  HoursActionResult<{
    dateCount: number;
    insertedCount: number;
    scheduleUpdatedAt: string | null;
  }>
> {
  const validated = validateExceptionRangeInput(payload);
  if (!validated.ok) return { ok: false, error: validated.error };

  const d = validated.data;
  const auth = await authorizeShopHours(d.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.callUpsertRpc({
    target_shop: d.shopId,
    start_date: d.startDate,
    end_date: d.endDate,
    sessions: d.sessions,
    is_closed: d.isClosed,
    reason: d.reason,
    replace_existing: d.replaceExisting,
    expected_schedule_updated_at: d.expectedScheduleUpdatedAt,
    check_concurrency: d.checkConcurrency,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapHoursError(error ?? {}),
      conflict: error?.code === "40001",
    };
  }

  deps.revalidate(d.shopId);
  const dateCount = Number(data.dateCount ?? d.dateCount);
  const insertedCount = Number(data.insertedCount ?? 0);
  const scheduleUpdatedAt =
    typeof data.scheduleUpdatedAt === "string" ? data.scheduleUpdatedAt : null;

  return {
    ok: true,
    data: { dateCount, insertedCount, scheduleUpdatedAt },
    message:
      dateCount === 1
        ? `Special schedule saved for ${d.startDate}.`
        : `Special schedule saved across ${dateCount} days (${d.startDate} to ${d.endDate}).`,
  };
}

export interface DeleteExceptionDatePayload {
  shopId: string;
  targetDate: string;
  expectedScheduleUpdatedAt?: string | null;
  checkConcurrency?: boolean;
}

export async function deleteExceptionDateCore(
  payload: DeleteExceptionDatePayload,
  deps: HoursAuthDeps & {
    callDeleteRpc: (args: {
      target_shop: string;
      target_date: string;
      expected_schedule_updated_at: string | null;
      check_concurrency: boolean;
    }) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { code?: string; message?: string } | null;
    }>;
  }
): Promise<
  HoursActionResult<{ deletedCount: number; scheduleUpdatedAt: string | null }>
> {
  const parsed = deleteExceptionDateSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid delete request.",
    };
  }

  const d = parsed.data;
  const auth = await authorizeShopHours(d.shopId, deps);
  if (!auth.ok) return { ok: false, error: auth.error };

  const { data, error } = await deps.callDeleteRpc({
    target_shop: d.shopId,
    target_date: d.targetDate,
    expected_schedule_updated_at: d.expectedScheduleUpdatedAt,
    check_concurrency: d.checkConcurrency,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapHoursError(error ?? {}),
      conflict: error?.code === "40001",
    };
  }

  deps.revalidate(d.shopId);
  return {
    ok: true,
    data: {
      deletedCount: Number(data.deletedCount ?? 0),
      scheduleUpdatedAt:
        typeof data.scheduleUpdatedAt === "string"
          ? data.scheduleUpdatedAt
          : null,
    },
    message: `Removed special schedule for ${d.targetDate}. Regular weekly hours now apply.`,
  };
}
