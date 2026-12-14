import { describe, expect, it } from 'vitest';
import type { InboxItem } from '@/lib/types';
import {
  EMPTY_INBOX,
  continueDraft,
  inboxReducer,
  notificationBody,
  parseLiveEvent,
  plainPreview,
  retryDelay,
  type InboxState,
} from '../inbox';

const item = (id: string, read = false, extra: Partial<InboxItem> = {}): InboxItem => ({
  id,
  task_id: 't1',
  task_name: 'Morning digest',
  status: 'success',
  started_at: '2026-12-14T08:00:00+01:00',
  finished_at: '2026-12-14T08:00:09+01:00',
  text: `Result ${id}`,
  read,
  ...extra,
});

const loaded = (items: InboxItem[], total = items.length): InboxState =>
  inboxReducer(EMPTY_INBOX, { type: 'loaded', data: { items, total, unread: items.filter((i) => !i.read).length } });

describe('inboxReducer', () => {
  it('takes a loaded page as it is, and appends an older one without repeats', () => {
    const first = loaded([item('a'), item('b', true)], 3);
    expect(first.unread).toBe(1);
    const more = inboxReducer(first, {
      type: 'loaded',
      append: true,
      data: { items: [item('b', true), item('c')], total: 3, unread: 2 },
    });
    expect(more.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(more.unread).toBe(2);
  });

  it('reading an unread item lowers the count once', () => {
    const state = loaded([item('a'), item('b')]);
    const once = inboxReducer(state, { type: 'read', id: 'a' });
    expect(once.unread).toBe(1);
    expect(once.items[0].read).toBe(true);
    expect(inboxReducer(once, { type: 'read', id: 'a' })).toBe(once);
    expect(inboxReducer(once, { type: 'read', id: 'missing' })).toBe(once);
  });

  it('reads everything at once', () => {
    const state = inboxReducer(loaded([item('a'), item('b'), item('c', true)]), { type: 'readAll' });
    expect(state.unread).toBe(0);
    expect(state.items.every((i) => i.read)).toBe(true);
  });

  it('removing an item drops it from the total, and from unread only if it was unread', () => {
    const state = loaded([item('a'), item('b', true)]);
    const noUnread = inboxReducer(state, { type: 'removed', id: 'b' });
    expect(noUnread).toMatchObject({ total: 1, unread: 1 });
    const none = inboxReducer(noUnread, { type: 'removed', id: 'a' });
    expect(none).toEqual({ items: [], total: 0, unread: 0 });
  });
});

describe('plainPreview', () => {
  it('turns Markdown into one plain line and cuts it', () => {
    expect(plainPreview('# Digest\n\n- **3** new [emails](https://x)\n```js\ncode\n```')).toBe('Digest 3 new emails');
    const long = plainPreview('word '.repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('the live event stream', () => {
  it('reads inbox events and pings, and ignores anything else', () => {
    expect(parseLiveEvent('{"type":"ping"}')).toEqual({ type: 'ping' });
    expect(
      parseLiveEvent('{"type":"inbox","id":"r1","task_name":"Digest","status":"error","preview":"x"}'),
    ).toEqual({ type: 'inbox', id: 'r1', task_id: undefined, task_name: 'Digest', status: 'error', preview: 'x' });
    expect(parseLiveEvent('{"type":"other"}')).toBeNull();
    expect(parseLiveEvent('{"type":"inbox"}')).toBeNull();
    expect(parseLiveEvent('not json')).toBeNull();
    // A Drive import's progress is passed on whole; one without a job is not.
    expect(parseLiveEvent('{"type":"import","job":{"id":"j1","status":"importing"}}')).toEqual({
      type: 'import',
      job: { id: 'j1', status: 'importing' },
    });
    expect(parseLiveEvent('{"type":"import"}')).toBeNull();
  });

  it('waits longer after each failed reconnect, up to 30 s', () => {
    expect([0, 1, 2, 3].map(retryDelay)).toEqual([1000, 2000, 4000, 8000]);
    expect(retryDelay(50)).toBe(30_000);
  });
});

describe('notificationBody', () => {
  const words = { unnamed: 'Routine', failed: 'The routine did not work.' };

  it('is "<routine>: <preview>"', () => {
    const body = notificationBody({ type: 'inbox', id: 'r', task_name: 'Digest', status: 'success', preview: '**3** new emails' }, words);
    expect(body).toBe('Digest: 3 new emails');
  });

  it('uses the interface’s own words for a failure and a name for an unnamed routine', () => {
    expect(notificationBody({ type: 'inbox', id: 'r', task_name: ' ', status: 'error', preview: 'Timeout' }, words)).toBe(
      'Routine: The routine did not work.',
    );
  });
});

describe('continueDraft', () => {
  it('puts the result under an intro line, ready for the user to write after it', () => {
    expect(continueDraft('About “Digest”:', item('a', true, { text: '  Three emails.\n' }))).toBe(
      'About “Digest”:\n\nThree emails.\n\n',
    );
  });
});
