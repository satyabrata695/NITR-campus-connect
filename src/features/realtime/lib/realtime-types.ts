export const REALTIME_DOMAINS = [
  "shop_lifecycle",
  "live_status",
  "hours",
  "catalog",
  "pricing",
  "availability",
  "announcements",
  "media",
  "permissions",
] as const;

export type RealtimeDomain = (typeof REALTIME_DOMAINS)[number];

export type RealtimeConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "delayed";

export interface RealtimeInvalidationEvent {
  eventId: string;
  seq: number;
  domain: RealtimeDomain;
  shopId: string | null;
  emittedAt: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOMAIN_SET = new Set<string>(REALTIME_DOMAINS);

export function publicCampusTopic(): string {
  return "public:campus";
}

export function publicShopTopic(shopId: string): string {
  return `public:shop:${shopId}`;
}

export function manageShopTopic(shopId: string): string {
  return `manage:shop:${shopId}`;
}

export function manageUserTopic(userId: string): string {
  return `manage:user:${userId}`;
}

export function manageAdminTopic(): string {
  return "manage:admin";
}

export function isManagementTopic(topic: string): boolean {
  return topic.startsWith("manage:");
}

/**
 * Strictly validates incoming broadcast invalidation payloads so malformed,
 * spoofed, or unexpected fields are safely ignored.
 */
export function parseInvalidationEvent(
  raw: unknown
): RealtimeInvalidationEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Supabase broadcast listener delivers { event, type, payload } OR direct payload
  const inner =
    obj.payload && typeof obj.payload === "object"
      ? (obj.payload as Record<string, unknown>)
      : obj;

  const eventId = inner.eventId;
  const seq = inner.seq;
  const domain = inner.domain;
  const shopId = inner.shopId;
  const emittedAt = inner.emittedAt;

  if (typeof eventId !== "string" || !UUID_RE.test(eventId)) return null;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 1) {
    return null;
  }
  if (typeof domain !== "string" || !DOMAIN_SET.has(domain)) return null;
  if (shopId !== null && shopId !== undefined) {
    if (typeof shopId !== "string" || !UUID_RE.test(shopId)) return null;
  }
  if (typeof emittedAt !== "string" || Number.isNaN(Date.parse(emittedAt))) {
    return null;
  }

  return {
    eventId,
    seq,
    domain: domain as RealtimeDomain,
    shopId: typeof shopId === "string" ? shopId : null,
    emittedAt,
  };
}
