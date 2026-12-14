import { useEffect, useSyncExternalStore } from 'react';
import { listReviews } from '@/lib/api';

/**
 * How many inconsistencies are waiting in the review panel.
 *
 * Shared, so the sidebar badge and the panel agree: resolving a review calls
 * `refreshReviewCount` and the badge follows. An API without the review
 * endpoints simply reads as zero.
 */

let count = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

const REFRESH_MS = 5 * 60 * 1000;

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function setReviewCount(next: number): void {
  if (next === count) return;
  count = next;
  listeners.forEach((notify) => notify());
}

export function refreshReviewCount(): Promise<void> {
  if (!inflight) {
    inflight = listReviews('open')
      .then((data) => setReviewCount(data.open ?? data.reviews.length))
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useReviewCount(): number {
  const value = useSyncExternalStore(subscribe, () => count, () => 0);

  useEffect(() => {
    void refreshReviewCount();
    const timer = window.setInterval(() => void refreshReviewCount(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  return value;
}
