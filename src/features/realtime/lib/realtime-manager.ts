"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabasePublicConfigStatus } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  isManagementTopic,
  parseInvalidationEvent,
  type RealtimeConnectionState,
  type RealtimeInvalidationEvent,
} from "./realtime-types";
import {
  computeBackoffDelayMs,
  MAX_RECONNECT_ATTEMPTS,
  RealtimeEventDeduplicator,
} from "./time-transitions";

export interface TopicSubscriber {
  onEvent: (event: RealtimeInvalidationEvent) => void;
  onStateChange?: (state: RealtimeConnectionState) => void;
  onReconnect?: () => void;
  onAuthError?: () => void;
}

interface ManagedTopic {
  topic: string;
  channel: RealtimeChannel | null;
  state: RealtimeConnectionState;
  subscribers: Set<TopicSubscriber>;
  retryAttempt: number;
  retryTimer: ReturnType<typeof setTimeout> | null;
  wasEverConnected: boolean;
  disconnectedSinceLastConnect: boolean;
  isSubscribing: boolean;
}

/**
 * Centralized singleton Supabase Realtime subscription manager.
 *
 * Guarantees:
 * - Reuses the singleton browser Supabase client (`createSupabaseBrowserClient`).
 * - Reference-counts channels by topic so multiple components never open duplicate sockets/channels.
 * - Uses private RLS-authorized read-only broadcast channels (`config: { private: true }`).
 * - Deduplicates & rejects out-of-order events (`RealtimeEventDeduplicator`).
 * - Recovers from network drops with bounded exponential backoff (max 6 attempts -> `delayed`)
 *   and triggers authoritative catch-up refetching after reconnection.
 * - Tears down private channels cleanly on permission revocation, sign-out, or unmount.
 */
class CampusRealtimeManager {
  private readonly topics = new Map<string, ManagedTopic>();
  private readonly deduper = new RealtimeEventDeduplicator(300);
  private globalsBound = false;
  private authListenerBound = false;

  private bindGlobals() {
    if (this.globalsBound || typeof window === "undefined") return;
    this.globalsBound = true;

    window.addEventListener("offline", () => {
      for (const entry of this.topics.values()) {
        this.clearRetryTimer(entry);
        entry.disconnectedSinceLastConnect = true;
        this.setEntryState(entry, "offline");
      }
    });

    window.addEventListener("online", () => {
      for (const entry of this.topics.values()) {
        if (entry.subscribers.size === 0) continue;
        entry.retryAttempt = 0;
        void this.connectEntry(entry);
      }
    });
  }

  private ensureAuthSync() {
    if (this.authListenerBound || typeof window === "undefined") return;
    if (!getSupabasePublicConfigStatus().isReady) return;
    this.authListenerBound = true;

    const supabase = createSupabaseBrowserClient();
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        this.teardownPrivateChannels();
        return;
      }
      if (session?.access_token) {
        void supabase.realtime.setAuth(session.access_token);
      }
    });
  }

  private clearRetryTimer(entry: ManagedTopic) {
    if (entry.retryTimer !== null) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
  }

  private setEntryState(entry: ManagedTopic, next: RealtimeConnectionState) {
    if (entry.state === next) return;
    entry.state = next;
    for (const sub of entry.subscribers) {
      sub.onStateChange?.(next);
    }
  }

  private removeUnderlyingChannel(entry: ManagedTopic) {
    if (!entry.channel) return;
    const ch = entry.channel;
    entry.channel = null;
    try {
      const supabase = createSupabaseBrowserClient();
      void supabase.removeChannel(ch);
    } catch {
      // Ignore cleanup errors when client is not configured
    }
  }

  private async connectEntry(entry: ManagedTopic): Promise<void> {
    if (entry.subscribers.size === 0) return;
    if (entry.isSubscribing) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      entry.disconnectedSinceLastConnect = true;
      this.setEntryState(entry, "offline");
      return;
    }

    if (!getSupabasePublicConfigStatus().isReady) {
      this.setEntryState(entry, "delayed");
      return;
    }

    entry.isSubscribing = true;
    this.clearRetryTimer(entry);
    this.removeUnderlyingChannel(entry);

    this.setEntryState(
      entry,
      entry.wasEverConnected ? "reconnecting" : "connecting"
    );

    try {
      const supabase = createSupabaseBrowserClient();

      // Always sync the latest session access token before joining private channels.
      if (isManagementTopic(entry.topic)) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          entry.isSubscribing = false;
          this.setEntryState(entry, "delayed");
          for (const sub of entry.subscribers) {
            sub.onAuthError?.();
          }
          return;
        }
        await supabase.realtime.setAuth(session.access_token);
      } else {
        // For public read-only private channels, ensure auth header is synced if signed in.
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) {
          await supabase.realtime.setAuth(session.access_token);
        }
      }

      if (entry.subscribers.size === 0) {
        entry.isSubscribing = false;
        return;
      }

      const channel = supabase.channel(entry.topic, {
        config: {
          private: true,
        },
      });
      entry.channel = channel;

      channel
        .on("broadcast", { event: "invalidate" }, (rawPayload) => {
          const parsed = parseInvalidationEvent(rawPayload);
          if (!parsed) return;
          if (!this.deduper.accept(entry.topic, parsed)) return;
          for (const sub of entry.subscribers) {
            sub.onEvent(parsed);
          }
        })
        .subscribe((status) => {
          // Ignore stale callbacks from replaced channels
          if (entry.channel !== channel) return;
          entry.isSubscribing = false;

          if (status === "SUBSCRIBED") {
            const shouldCatchUp =
              entry.wasEverConnected && entry.disconnectedSinceLastConnect;
            entry.wasEverConnected = true;
            entry.disconnectedSinceLastConnect = false;
            entry.retryAttempt = 0;
            this.clearRetryTimer(entry);
            this.setEntryState(entry, "connected");
            if (shouldCatchUp) {
              for (const sub of entry.subscribers) {
                sub.onReconnect?.();
              }
            }
            return;
          }

          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            entry.disconnectedSinceLastConnect = true;
            if (isManagementTopic(entry.topic) && status === "CHANNEL_ERROR") {
              for (const sub of entry.subscribers) {
                sub.onAuthError?.();
              }
            }
            this.scheduleReconnect(entry);
            return;
          }

          if (status === "CLOSED") {
            entry.disconnectedSinceLastConnect = true;
            if (entry.subscribers.size > 0) {
              this.scheduleReconnect(entry);
            }
          }
        });
    } catch {
      entry.isSubscribing = false;
      entry.disconnectedSinceLastConnect = true;
      this.scheduleReconnect(entry);
    }
  }

  private scheduleReconnect(entry: ManagedTopic) {
    if (entry.subscribers.size === 0) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.setEntryState(entry, "offline");
      return;
    }

    if (entry.retryAttempt >= MAX_RECONNECT_ATTEMPTS) {
      this.clearRetryTimer(entry);
      this.setEntryState(entry, "delayed");
      return;
    }

    const delay = computeBackoffDelayMs(entry.retryAttempt, {
      jitterRatio: 0.15,
    });
    entry.retryAttempt += 1;
    this.setEntryState(entry, "reconnecting");
    this.clearRetryTimer(entry);

    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = null;
      if (entry.subscribers.size === 0) return;
      void this.connectEntry(entry);
    }, delay);
  }

  subscribe(topic: string, subscriber: TopicSubscriber): () => void {
    this.bindGlobals();
    this.ensureAuthSync();

    let entry = this.topics.get(topic);
    if (!entry) {
      entry = {
        topic,
        channel: null,
        state: "connecting",
        subscribers: new Set(),
        retryAttempt: 0,
        retryTimer: null,
        wasEverConnected: false,
        disconnectedSinceLastConnect: false,
        isSubscribing: false,
      };
      this.topics.set(topic, entry);
    }

    entry.subscribers.add(subscriber);
    subscriber.onStateChange?.(entry.state);

    if (!entry.channel && !entry.isSubscribing) {
      void this.connectEntry(entry);
    }

    return () => {
      const current = this.topics.get(topic);
      if (!current) return;
      current.subscribers.delete(subscriber);
      if (current.subscribers.size === 0) {
        this.clearRetryTimer(current);
        this.removeUnderlyingChannel(current);
        this.topics.delete(topic);
        this.deduper.resetTopic(topic);
      }
    };
  }

  retryTopic(topic: string): void {
    const entry = this.topics.get(topic);
    if (!entry || entry.subscribers.size === 0) return;
    entry.retryAttempt = 0;
    void this.connectEntry(entry);
  }

  /**
   * Immediately unsubscribes and cleans up all private `manage:*` channels
   * (called on sign-out, assignment revocation, or account suspension).
   */
  teardownPrivateChannels(): void {
    for (const [topic, entry] of Array.from(this.topics.entries())) {
      if (!isManagementTopic(topic)) continue;
      this.clearRetryTimer(entry);
      this.removeUnderlyingChannel(entry);
      this.setEntryState(entry, "offline");
      this.topics.delete(topic);
      this.deduper.resetTopic(topic);
    }
  }

  getActiveTopicCount(): number {
    return this.topics.size;
  }
}

export const campusRealtimeManager = new CampusRealtimeManager();
