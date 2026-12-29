import type { RealtimeInvalidationEvent } from "./realtime-types";

export const DEFAULT_TRANSITION_BUFFER_MS = 600;
export const MAX_TIMER_CHUNK_MS = 30 * 60 * 1000; // 30 minutes (avoids 32-bit overflow & keeps clocks aligned)
export const MAX_RECONNECT_ATTEMPTS = 6;
export const BASE_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 30_000;

/**
 * Computes signed offset (serverNowMs - clientNowMs) from a server ISO timestamp.
 * Returns 0 if the server timestamp is invalid.
 */
export function computeServerClockOffset(
  serverNowIso: string | null | undefined,
  clientNowMs: number = Date.now()
): number {
  if (!serverNowIso) return 0;
  const serverMs = Date.parse(serverNowIso);
  if (Number.isNaN(serverMs)) return 0;
  return serverMs - clientNowMs;
}

/**
 * Finds the earliest future transition boundary (UTC epoch ms) relative to
 * server-authoritative time (`serverNowMs`). Past or invalid timestamps are ignored.
 */
export function findEarliestFutureBoundary(
  isoCandidates: ReadonlyArray<string | null | undefined>,
  serverNowMs: number
): number | null {
  let earliest: number | null = null;
  for (const iso of isoCandidates) {
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) continue;
    if (ms <= serverNowMs) continue;
    if (earliest === null || ms < earliest) {
      earliest = ms;
    }
  }
  return earliest;
}

/**
 * Computes the safe setTimeout delay (in ms) until the next scheduled transition,
 * adding a small buffer so the server has definitively crossed the boundary before
 * revalidation. Very distant boundaries are chunked to `maxChunkMs`.
 */
export function computeNextBoundaryDelayMs(
  earliestFutureMs: number | null,
  serverNowMs: number,
  options?: { bufferMs?: number; maxChunkMs?: number }
): number | null {
  if (earliestFutureMs === null) return null;
  const bufferMs = options?.bufferMs ?? DEFAULT_TRANSITION_BUFFER_MS;
  const maxChunkMs = options?.maxChunkMs ?? MAX_TIMER_CHUNK_MS;
  const remaining = Math.max(0, earliestFutureMs - serverNowMs);
  return Math.min(remaining + bufferMs, maxChunkMs);
}

/**
 * Bounded exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s (deterministic when jitterRatio=0).
 */
export function computeBackoffDelayMs(
  attempt: number,
  options?: { baseMs?: number; maxMs?: number; jitterRatio?: number }
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const baseMs = options?.baseMs ?? BASE_BACKOFF_MS;
  const maxMs = options?.maxMs ?? MAX_BACKOFF_MS;
  const raw = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const jitter = options?.jitterRatio ?? 0;
  if (jitter <= 0) return raw;
  const delta = raw * jitter;
  return Math.max(250, Math.round(raw + (Math.random() * 2 - 1) * delta));
}

/**
 * Deterministic deduplication & out-of-order rejection per (topic, domain).
 * Bounded memory (evicts oldest eventIds once capacity is reached).
 */
export class RealtimeEventDeduplicator {
  private readonly maxIds: number;
  private readonly seenIds = new Set<string>();
  private readonly idOrder: string[] = [];
  private readonly lastSeqByKey = new Map<string, number>();

  constructor(maxIds = 250) {
    this.maxIds = Math.max(10, maxIds);
  }

  /**
   * Returns true if the event is fresh and in-order; false if duplicate or stale/out-of-order.
   * Tracks sequence watermarks per `(topic, shopId, domain)` so concurrent transactions
   * on different shops sharing `public:campus` never cause false out-of-order drops.
   */
  accept(topic: string, event: RealtimeInvalidationEvent): boolean {
    if (this.seenIds.has(event.eventId)) {
      return false;
    }

    const key = `${topic}|${event.shopId ?? "_"}|${event.domain}`;
    const prevSeq = this.lastSeqByKey.get(key);
    if (prevSeq !== undefined && event.seq <= prevSeq) {
      return false;
    }

    this.lastSeqByKey.set(key, event.seq);
    this.seenIds.add(event.eventId);
    this.idOrder.push(event.eventId);

    if (this.idOrder.length > this.maxIds) {
      const oldest = this.idOrder.shift();
      if (oldest) this.seenIds.delete(oldest);
    }

    return true;
  }

  resetTopic(topic: string): void {
    const prefix = `${topic}|`;
    for (const key of Array.from(this.lastSeqByKey.keys())) {
      if (key.startsWith(prefix)) {
        this.lastSeqByKey.delete(key);
      }
    }
  }
}
