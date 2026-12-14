import { ApiError, dismissReview, getReviewScan, isUnavailable, listReviews, recheckReviews, resolveReview, scanReviews } from '@/lib/api';
import { refreshReviewCount } from '@/hooks/useReviewCount';
import type { RecheckResult, Review, ReviewStatus } from '@/lib/types';

/**
 * The state behind the review panel, kept outside React so it can be tested
 * without a browser: the list for the chosen filter, what is being saved, and
 * the progress of a check.
 */

export type ReviewsPhase = 'loading' | 'ready' | 'unavailable' | 'error';

/**
 * A check runs in the background. While it does, the panel asks the API
 * whether it is still running and watches the number of open reviews:
 * `running` until the API says it is over, then `found` (with how many) or
 * `nothing`. An older API cannot say; there the check is taken as finished
 * once the number of open reviews has been quiet for a while.
 */
export type ScanPhase = 'idle' | 'running' | 'found' | 'nothing' | 'failed';

/**
 * Checking the open items again under the current rules ("Check again"):
 * `done` carries what became of them.
 */
export type RecheckState =
  | { phase: 'idle' | 'running' | 'failed' }
  | { phase: 'done'; result: RecheckResult };

export interface ReviewsState {
  filter: ReviewStatus;
  phase: ReviewsPhase;
  reviews: Review[];
  /** How many reviews are open, whatever the filter. */
  open: number;
  /** The failure behind `phase: 'error'`. */
  error: unknown;
  /** Reviews with a request in flight, by id. */
  busy: Record<string, 'resolve' | 'dismiss'>;
  scan: { phase: ScanPhase; found: number };
  recheck: RecheckState;
}

export interface ReviewsDeps {
  listReviews: typeof listReviews;
  resolveReview: typeof resolveReview;
  dismissReview: typeof dismissReview;
  scanReviews: typeof scanReviews;
  recheckReviews: typeof recheckReviews;
  getReviewScan: typeof getReviewScan;
  refreshReviewCount: () => Promise<void> | void;
  wait: (ms: number) => Promise<void>;
}

/** How often the open count is read while a check runs. */
export const SCAN_POLL_MS = 3000;
/** Polls without anything new after which the check is taken as finished. */
export const SCAN_QUIET_POLLS = 8;
/** Polls after which watching stops when the API cannot say whether the check is running. */
export const SCAN_MAX_POLLS = 60;
/** Polls after which watching stops even though the API still says "running". */
export const SCAN_MAX_POLLS_RUNNING = 600;

/** The API has no way to say whether a check is running (it is older than that). */
const cannotSay = (err: unknown) => err instanceof ApiError && [404, 405, 501].includes(err.status);

const defaultDeps: ReviewsDeps = {
  listReviews,
  resolveReview,
  dismissReview,
  scanReviews,
  recheckReviews,
  getReviewScan,
  refreshReviewCount,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export class ReviewsStore {
  private state: ReviewsState = {
    filter: 'open',
    phase: 'loading',
    reviews: [],
    open: 0,
    error: null,
    busy: {},
    scan: { phase: 'idle', found: 0 },
    recheck: { phase: 'idle' },
  };
  private readonly deps: ReviewsDeps;
  private readonly listeners = new Set<() => void>();
  /** Bumped on every load, so an answer that arrives late is dropped. */
  private loadToken = 0;
  /** Bumped on every check and on `dispose`, which ends the watching. */
  private scanToken = 0;

  constructor(deps: Partial<ReviewsDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): ReviewsState => this.state;

  private set(patch: Partial<ReviewsState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((notify) => notify());
  }

  /** Stop watching a check in progress (the panel was closed). */
  dispose(): void {
    this.scanToken++;
    this.loadToken++;
    if (this.state.scan.phase === 'running') this.set({ scan: { phase: 'idle', found: 0 } });
  }

  /** Read the list for a filter (the current one by default). */
  async load(filter: ReviewStatus = this.state.filter): Promise<void> {
    const token = ++this.loadToken;
    const sameFilter = filter === this.state.filter;
    this.set({ filter, phase: 'loading', error: null, reviews: sameFilter ? this.state.reviews : [] });
    try {
      const data = await this.deps.listReviews(filter);
      if (token !== this.loadToken) return;
      this.set({ phase: 'ready', reviews: data.reviews, open: data.open ?? 0, error: null });
    } catch (err) {
      if (token !== this.loadToken) return;
      this.set({ phase: isUnavailable(err) ? 'unavailable' : 'error', error: err, reviews: [] });
    }
  }

  private async act(id: string, kind: 'resolve' | 'dismiss', call: () => Promise<Review>): Promise<Review> {
    if (this.state.busy[id]) throw new Error('busy');
    this.set({ busy: { ...this.state.busy, [id]: kind } });
    try {
      const updated = await call();
      const wasOpen = this.state.reviews.some((r) => r.id === id && r.status === 'open');
      this.set({
        // The review leaves the list it was in: it now belongs to another filter.
        reviews: this.state.reviews.filter((r) => r.id !== id),
        open: Math.max(0, this.state.open - (wasOpen ? 1 : 0)),
      });
      void this.deps.refreshReviewCount();
      return updated;
    } finally {
      const busy = { ...this.state.busy };
      delete busy[id];
      this.set({ busy });
    }
  }

  /** Save the user's answer as the ruling for this conflict. Rejects when it could not be saved. */
  resolve(id: string, comment: string): Promise<Review> {
    return this.act(id, 'resolve', () => this.deps.resolveReview(id, comment.trim()));
  }

  /** Mark a review as "not a conflict". Rejects when it could not be saved. */
  dismiss(id: string): Promise<Review> {
    return this.act(id, 'dismiss', () => this.deps.dismissReview(id));
  }

  /**
   * Ask NOVA to check its memory now, then watch for what it finds. Resolves
   * when the watching ends; the outcome is in `state.scan`.
   */
  async scan(): Promise<void> {
    if (this.state.scan.phase === 'running') return;
    const token = ++this.scanToken;
    const before = this.state.open;
    this.set({ scan: { phase: 'running', found: 0 } });
    try {
      // `started: false` means a check was already running: watch that one.
      await this.deps.scanReviews();
    } catch {
      if (token === this.scanToken) this.set({ scan: { phase: 'failed', found: 0 } });
      return;
    }

    let found = 0;
    let quiet = 0;
    let last = before;
    /** Whether to keep asking the API if the check is running. */
    let ask = true;
    for (let poll = 0; poll < SCAN_MAX_POLLS_RUNNING; poll++) {
      await this.deps.wait(SCAN_POLL_MS);
      if (token !== this.scanToken) return;

      // `true`/`false` when the API says; `null` when it cannot, or did not answer this time.
      let running: boolean | null = null;
      if (ask) {
        try {
          running = Boolean((await this.deps.getReviewScan()).running);
        } catch (err) {
          if (cannotSay(err)) ask = false;
        }
        if (token !== this.scanToken) return;
      }

      try {
        const data = await this.deps.listReviews('open');
        if (token !== this.scanToken) return;
        const open = data.open ?? data.reviews.length;
        if (open > last) {
          found += open - last;
          quiet = 0;
          this.set({ scan: { phase: 'running', found }, open });
          // Show what was found as it arrives.
          if (this.state.filter === 'open' && this.state.phase === 'ready') this.set({ reviews: data.reviews });
          void this.deps.refreshReviewCount();
        } else {
          quiet++;
        }
        last = open;
      } catch {
        quiet++;
      }

      // Over, and the list above was read after it ended: nothing more can arrive.
      if (running === false) break;
      if (running) quiet = 0;
      // Without the API's word, go by the guess: quiet for a while, or long enough.
      else if (quiet >= SCAN_QUIET_POLLS || poll + 1 >= SCAN_MAX_POLLS) break;
    }
    if (token !== this.scanToken) return;
    this.set({ scan: { phase: found > 0 ? 'found' : 'nothing', found } });
    void this.deps.refreshReviewCount();
  }

  /** Put the check's message away. */
  clearScan(): void {
    if (this.state.scan.phase !== 'running') this.set({ scan: { phase: 'idle', found: 0 } });
  }

  /**
   * Check the open items again under the current rules. The API sets aside
   * the ones that are no longer conflicts; the list is then read again.
   * Resolves when it is over; the outcome is in `state.recheck`.
   */
  async recheck(): Promise<void> {
    if (this.state.recheck.phase === 'running') return;
    this.set({ recheck: { phase: 'running' } });
    try {
      const result = await this.deps.recheckReviews();
      this.set({ recheck: { phase: 'done', result } });
    } catch {
      this.set({ recheck: { phase: 'failed' } });
      return;
    }
    void this.deps.refreshReviewCount();
    await this.load();
  }

  /** Put the re-check's message away. */
  clearRecheck(): void {
    if (this.state.recheck.phase !== 'running') this.set({ recheck: { phase: 'idle' } });
  }
}

/** Where a note opens in the brain. */
export function noteHref(path: string): string {
  return `/brain?note=${encodeURIComponent(path)}`;
}
