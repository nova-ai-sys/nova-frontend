import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '@/lib/types';

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  listReviews: vi.fn(),
  resolveReview: vi.fn(),
  dismissReview: vi.fn(),
  scanReviews: vi.fn(),
  recheckReviews: vi.fn(),
  getReviewScan: vi.fn(),
}));

import { ApiError, dismissReview, getReviewScan, listReviews, recheckReviews, resolveReview, scanReviews } from '@/lib/api';
import { noteHref, ReviewsStore, SCAN_QUIET_POLLS } from '../reviewsStore';

const list = vi.mocked(listReviews);
const resolve = vi.mocked(resolveReview);
const dismiss = vi.mocked(dismissReview);
const scan = vi.mocked(scanReviews);
const scanStatus = vi.mocked(getReviewScan);
const recheck = vi.mocked(recheckReviews);

const review = (id: string, status: Review['status'] = 'open'): Review => ({
  id,
  status,
  summary: `Conflict ${id}`,
  sources: [
    { path: 'memories/home.md', title: 'Home', excerpt: 'Lives in Madrid' },
    { path: 'profile.md', title: 'Profile', excerpt: 'Lives in Valencia' },
  ],
  comment: null,
  created_at: '2026-12-01T10:00:00+00:00',
  resolved_at: null,
});

const refreshReviewCount = vi.fn();
const makeStore = () => new ReviewsStore({ refreshReviewCount, wait: () => Promise.resolve() });

beforeEach(() => {
  vi.clearAllMocks();
  // An API from before the check could say whether it is running.
  scanStatus.mockReset().mockRejectedValue(new ApiError(405, 'Method Not Allowed'));
});

describe('ReviewsStore.load', () => {
  it('loads the open reviews first', async () => {
    list.mockResolvedValue({ reviews: [review('a'), review('b')], open: 2 });
    const store = makeStore();
    expect(store.getState().phase).toBe('loading');
    await store.load();
    expect(list).toHaveBeenCalledWith('open');
    expect(store.getState()).toMatchObject({ phase: 'ready', filter: 'open', open: 2 });
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('switches filter and keeps the open count', async () => {
    list.mockResolvedValue({ reviews: [review('c', 'resolved')], open: 4 });
    const store = makeStore();
    await store.load('resolved');
    expect(list).toHaveBeenCalledWith('resolved');
    expect(store.getState()).toMatchObject({ filter: 'resolved', open: 4 });
  });

  it('reads an API that is down as unavailable, not as an error', async () => {
    list.mockRejectedValue(new TypeError('Failed to fetch'));
    const store = makeStore();
    await store.load();
    expect(store.getState().phase).toBe('unavailable');

    list.mockRejectedValue(new ApiError(503, 'NOVA API unreachable'));
    await store.load();
    expect(store.getState().phase).toBe('unavailable');
  });

  it('keeps the message of a real failure', async () => {
    list.mockRejectedValue(new ApiError(500, 'boom'));
    const store = makeStore();
    await store.load();
    expect(store.getState().phase).toBe('error');
    expect((store.getState().error as Error).message).toBe('boom');
  });

  it('drops an answer that arrives after a newer request', async () => {
    let finishFirst!: (value: { reviews: Review[]; open: number }) => void;
    list.mockImplementationOnce(() => new Promise((r) => (finishFirst = r)));
    list.mockResolvedValueOnce({ reviews: [review('new', 'dismissed')], open: 0 });
    const store = makeStore();
    const first = store.load('open');
    await store.load('dismissed');
    finishFirst({ reviews: [review('old')], open: 1 });
    await first;
    expect(store.getState().filter).toBe('dismissed');
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['new']);
  });

  it('notifies subscribers', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    await store.load();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    await store.load();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('ReviewsStore.resolve and dismiss', () => {
  const loaded = async () => {
    list.mockResolvedValue({ reviews: [review('a'), review('b')], open: 2 });
    const store = makeStore();
    await store.load();
    return store;
  };

  it('saves the trimmed comment, removes the review and refreshes the sidebar count', async () => {
    const store = await loaded();
    resolve.mockResolvedValue({ ...review('a', 'resolved'), comment: 'Valencia' });
    const pending = store.resolve('a', '  Valencia \n');
    expect(store.getState().busy).toEqual({ a: 'resolve' });
    await pending;
    expect(resolve).toHaveBeenCalledWith('a', 'Valencia');
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['b']);
    expect(store.getState().open).toBe(1);
    expect(store.getState().busy).toEqual({});
    expect(refreshReviewCount).toHaveBeenCalledTimes(1);
  });

  it('dismisses a review and refreshes the sidebar count', async () => {
    const store = await loaded();
    dismiss.mockResolvedValue(review('b', 'dismissed'));
    await store.dismiss('b');
    expect(dismiss).toHaveBeenCalledWith('b');
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['a']);
    expect(store.getState().open).toBe(1);
    expect(refreshReviewCount).toHaveBeenCalledTimes(1);
  });

  it('keeps the review when saving fails', async () => {
    const store = await loaded();
    resolve.mockRejectedValue(new ApiError(500, 'disk full'));
    await expect(store.resolve('a', 'Valencia')).rejects.toThrow('disk full');
    expect(store.getState().reviews).toHaveLength(2);
    expect(store.getState().open).toBe(2);
    expect(store.getState().busy).toEqual({});
    expect(refreshReviewCount).not.toHaveBeenCalled();
  });

  it('refuses a second request for a review that is being saved', async () => {
    const store = await loaded();
    resolve.mockReturnValue(new Promise(() => {}));
    void store.resolve('a', 'x');
    await expect(store.dismiss('a')).rejects.toThrow();
    expect(dismiss).not.toHaveBeenCalled();
  });
});

describe('ReviewsStore.scan', () => {
  it('reports what the check found and shows it', async () => {
    list.mockResolvedValueOnce({ reviews: [review('a')], open: 1 });
    const store = makeStore();
    await store.load();

    scan.mockResolvedValue({ started: true });
    list.mockResolvedValueOnce({ reviews: [review('n1'), review('n2'), review('a')], open: 3 });
    list.mockResolvedValue({ reviews: [review('n1'), review('n2'), review('a')], open: 3 });
    const running = store.scan();
    expect(store.getState().scan.phase).toBe('running');
    await running;

    expect(scan).toHaveBeenCalledTimes(1);
    expect(store.getState().scan).toEqual({ phase: 'found', found: 2 });
    expect(store.getState().open).toBe(3);
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['n1', 'n2', 'a']);
    expect(refreshReviewCount).toHaveBeenCalled();
  });

  it('says so when nothing new turns up', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    list.mockClear();
    scan.mockResolvedValue({ started: true });
    await store.scan();
    expect(store.getState().scan).toEqual({ phase: 'nothing', found: 0 });
    expect(list).toHaveBeenCalledTimes(SCAN_QUIET_POLLS);
    // Once the API has said it cannot tell, it is not asked again.
    expect(scanStatus).toHaveBeenCalledTimes(1);
  });

  it('ends as soon as the API says the check is over', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    list.mockClear();
    scan.mockResolvedValue({ started: true });
    scanStatus.mockReset().mockResolvedValueOnce({ running: true }).mockResolvedValueOnce({ running: false });
    list.mockResolvedValueOnce({ reviews: [], open: 0 }).mockResolvedValueOnce({ reviews: [review('n1')], open: 1 });
    await store.scan();

    expect(scanStatus).toHaveBeenCalledTimes(2);
    // The list is read once more after the check ended, so nothing found late is missed.
    expect(list).toHaveBeenCalledTimes(2);
    expect(store.getState().scan).toEqual({ phase: 'found', found: 1 });
  });

  it('keeps watching a long check for as long as the API says it is running', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    scan.mockResolvedValue({ started: true });
    let asked = 0;
    scanStatus.mockReset().mockImplementation(async () => ({ running: ++asked < SCAN_QUIET_POLLS * 3 }));
    await store.scan();

    expect(asked).toBe(SCAN_QUIET_POLLS * 3);
    expect(store.getState().scan).toEqual({ phase: 'nothing', found: 0 });
  });

  it('goes by the quiet guess while the API does not answer about the check', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    list.mockClear();
    scan.mockResolvedValue({ started: true });
    scanStatus.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    await store.scan();

    expect(list).toHaveBeenCalledTimes(SCAN_QUIET_POLLS);
    expect(store.getState().scan.phase).toBe('nothing');
  });

  it('watches a check that was already running', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    scan.mockResolvedValue({ started: false });
    await store.scan();
    expect(store.getState().scan.phase).toBe('nothing');
  });

  it('reports a check that could not start, and can be cleared', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    scan.mockRejectedValue(new TypeError('Failed to fetch'));
    await store.scan();
    expect(store.getState().scan.phase).toBe('failed');
    store.clearScan();
    expect(store.getState().scan.phase).toBe('idle');
  });

  it('does not start two checks at once', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    const store = makeStore();
    await store.load();
    scan.mockResolvedValue({ started: true });
    const first = store.scan();
    void store.scan();
    await first;
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('stops watching when the panel is closed', async () => {
    list.mockResolvedValue({ reviews: [], open: 0 });
    let release!: () => void;
    const store = new ReviewsStore({ refreshReviewCount, wait: () => new Promise<void>((r) => (release = r)) });
    await store.load();
    list.mockClear();
    scan.mockResolvedValue({ started: true });
    const running = store.scan();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    store.dispose();
    release();
    await running;
    expect(list).not.toHaveBeenCalled();
    expect(store.getState().scan.phase).toBe('idle');
  });
});

describe('noteHref', () => {
  it('points at the note in the brain, with the path encoded', () => {
    expect(noteHref('memories/my home.md')).toBe('/brain?note=memories%2Fmy%20home.md');
  });
});

describe('ReviewsStore.recheck', () => {
  it('checks the open items again and reads the list back', async () => {
    list.mockResolvedValueOnce({ reviews: [review('a'), review('b')], open: 2 });
    const store = makeStore();
    await store.load();
    recheck.mockResolvedValue({ checked: 2, kept: 1, dismissed: 1, resolved: 0 });
    list.mockResolvedValueOnce({ reviews: [review('b')], open: 1 });
    await store.recheck();
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(store.getState().recheck).toEqual({
      phase: 'done',
      result: { checked: 2, kept: 1, dismissed: 1, resolved: 0 },
    });
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['b']);
    expect(store.getState().open).toBe(1);
    expect(refreshReviewCount).toHaveBeenCalled();
    store.clearRecheck();
    expect(store.getState().recheck.phase).toBe('idle');
  });

  it('says when it failed and leaves the list alone', async () => {
    list.mockResolvedValueOnce({ reviews: [review('a')], open: 1 });
    const store = makeStore();
    await store.load();
    recheck.mockRejectedValue(new Error('down'));
    await store.recheck();
    expect(store.getState().recheck.phase).toBe('failed');
    expect(store.getState().reviews.map((r) => r.id)).toEqual(['a']);
    expect(list).toHaveBeenCalledTimes(1);
  });
});
