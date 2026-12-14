import { useEffect, useSyncExternalStore } from 'react';
import { getInboxUnreadCount } from '@/lib/api';

/**
 * How many routine results in the inbox are unread.
 *
 * Shared, like the review count: the sidebar badge, the inbox page and the
 * live event stream all read and move the same number. An API without the
 * inbox simply reads as zero.
 */

let count = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** A fallback for when the live stream is down; events normally keep it fresh. */
const REFRESH_MS = 5 * 60 * 1000;

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function getInboxCount(): number {
  return count;
}

export function setInboxCount(next: number): void {
  const value = Math.max(0, Math.trunc(next) || 0);
  if (value === count) return;
  count = value;
  listeners.forEach((notify) => notify());
}

export function refreshInboxCount(): Promise<void> {
  if (!inflight) {
    inflight = getInboxUnreadCount()
      .then((data) => setInboxCount(data.count))
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useInboxCount(): number {
  const value = useSyncExternalStore(subscribe, getInboxCount, () => 0);

  useEffect(() => {
    void refreshInboxCount();
    const timer = window.setInterval(() => void refreshInboxCount(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  return value;
}
