import type { InboxItem, InboxListResponse, LiveEvent } from '@/lib/types';

/**
 * The inbox's state and the small decisions around it, kept free of React so
 * they can be tested on their own. The page holds an `InboxState` through
 * `inboxReducer`; the live event stream speaks in `LiveEvent`s.
 */

export interface InboxState {
  items: InboxItem[];
  /** How many results the inbox holds in all (the list may show fewer). */
  total: number;
  unread: number;
}

export const EMPTY_INBOX: InboxState = { items: [], total: 0, unread: 0 };

export type InboxAction =
  | { type: 'loaded'; data: InboxListResponse; append?: boolean }
  | { type: 'read'; id: string }
  | { type: 'readAll' }
  | { type: 'removed'; id: string };

export function inboxReducer(state: InboxState, action: InboxAction): InboxState {
  switch (action.type) {
    case 'loaded': {
      if (!action.append) return { items: action.data.items, total: action.data.total, unread: action.data.unread };
      // A page further back may repeat an item when new ones arrived in between.
      const seen = new Set(state.items.map((item) => item.id));
      return {
        items: [...state.items, ...action.data.items.filter((item) => !seen.has(item.id))],
        total: action.data.total,
        unread: action.data.unread,
      };
    }
    case 'read': {
      const target = state.items.find((item) => item.id === action.id);
      if (!target || target.read) return state;
      return {
        ...state,
        items: state.items.map((item) => (item.id === action.id ? { ...item, read: true } : item)),
        unread: Math.max(0, state.unread - 1),
      };
    }
    case 'readAll':
      return { ...state, items: state.items.map((item) => (item.read ? item : { ...item, read: true })), unread: 0 };
    case 'removed': {
      const target = state.items.find((item) => item.id === action.id);
      if (!target) return state;
      return {
        items: state.items.filter((item) => item.id !== action.id),
        total: Math.max(0, state.total - 1),
        unread: target.read ? state.unread : Math.max(0, state.unread - 1),
      };
    }
  }
}

/** One line of plain text from a Markdown answer, for a list row or a notification. */
export function plainPreview(text: string, max = 120): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/** A message from the event stream, or `null` for anything this interface does not know. */
export function parseLiveEvent(data: string): LiveEvent | null {
  try {
    const event = JSON.parse(data) as Partial<LiveEvent> | null;
    if (event?.type === 'ping') return { type: 'ping' };
    if (event?.type === 'import' && event.job && typeof event.job === 'object' && typeof event.job.id === 'string') {
      return { type: 'import', job: event.job };
    }
    if (event?.type === 'inbox' && typeof event.id === 'string') {
      return {
        type: 'inbox',
        id: event.id,
        task_id: typeof event.task_id === 'string' ? event.task_id : undefined,
        task_name: typeof event.task_name === 'string' ? event.task_name : '',
        status: event.status === 'error' ? 'error' : 'success',
        preview: typeof event.preview === 'string' ? event.preview : '',
      };
    }
  } catch {
    /* not JSON: ignore it */
  }
  return null;
}

/**
 * The body of the system notification: "<routine>: <preview>". A failed run's
 * preview is the API's English explanation, so it gets the interface's own
 * sentence instead.
 */
export function notificationBody(
  event: Extract<LiveEvent, { type: 'inbox' }>,
  words: { unnamed: string; failed: string },
): string {
  const name = event.task_name.trim() || words.unnamed;
  const detail = event.status === 'error' ? words.failed : plainPreview(event.preview);
  return detail ? `${name}: ${detail}` : name;
}

/** Wait before reconnecting to the event stream: 1 s, 2 s, 4 s… up to 30 s. */
export function retryDelay(attempt: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, Math.min(attempt, 10)));
}

/** The first message of a chat that continues from a result: an intro line, then the result. */
export function continueDraft(intro: string, item: Pick<InboxItem, 'text'>): string {
  return `${intro}\n\n${item.text.trim()}\n\n`;
}
