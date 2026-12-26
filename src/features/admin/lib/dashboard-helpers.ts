export const ADMIN_EVENT_TYPES = [
  "request_approved",
  "request_rejected",
  "invitation_assigned",
  "assignment_created",
  "assignment_revoked",
] as const;

export type AdminEventType = (typeof ADMIN_EVENT_TYPES)[number];

export function parsePositivePage(raw: string | undefined): number {
  if (!raw) return 1;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 10000);
}

/** Sanitizes user search input for PostgREST `.ilike()` filters. */
export function sanitizeSearchQuery(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[%_,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function computePagination(
  totalCount: number,
  requestedPage: number,
  pageSize: number
): PaginationMeta {
  const safeTotal = Math.max(0, totalCount);
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return {
    page,
    pageSize,
    totalCount: safeTotal,
    totalPages,
    from,
    to,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

export function getAdminEventMeta(eventType: string): {
  label: string;
  variant: "success" | "destructive" | "info" | "warning" | "secondary";
} {
  switch (eventType) {
    case "request_approved":
      return { label: "Application approved", variant: "success" };
    case "request_rejected":
      return { label: "Application rejected", variant: "destructive" };
    case "invitation_assigned":
      return { label: "Invited account assigned", variant: "info" };
    case "assignment_created":
      return { label: "Shop assigned", variant: "success" };
    case "assignment_revoked":
      return { label: "Assignment revoked", variant: "warning" };
    default:
      return { label: eventType, variant: "secondary" };
  }
}
