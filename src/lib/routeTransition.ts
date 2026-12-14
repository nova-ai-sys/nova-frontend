/**
 * Which moves between screens the content area cross-fades on.
 *
 * A fade marks a navigation the user perceives — another section, another
 * chat, into a project — and nothing else. Query strings never count, and
 * neither do tabs inside settings.
 */

/** How long the old screen takes to fade out, and the new one to come in. */
export const ROUTE_FADE_OUT_MS = 140;
export const ROUTE_FADE_IN_MS = 220;

/**
 * The screen a path shows, as far as the fade is concerned. Two paths with the
 * same key are the same screen.
 *
 * - `/` (a new chat) → `chat:new`, `/chat/:id` → `chat:<id>`: each chat its own.
 * - `/projects` and `/projects/:id` differ: opening a project is a move.
 * - `/settings` and `/settings/:tab` are one screen: the tabs are in-page.
 * - Anything else: its first segment.
 */
export function routeTransitionKey(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? '';
  const parts = path.split('/').filter(Boolean);
  const [first = '', second] = parts;
  if (first === '' || first === 'new-chat') return 'chat:new';
  if (first === 'chat') return second ? `chat:${second}` : 'chat:new';
  if (first === 'projects') return second ? `projects/${second}` : 'projects';
  return first;
}

/** `PUSH`, `REPLACE` or `POP`, as react-router reports it. */
export type NavigationKind = 'PUSH' | 'REPLACE' | 'POP';

/**
 * Whether moving from `from` to `to` fades.
 *
 * Only a move the user made — a link, `navigate()`, back or forward — and only
 * to another key. A `replace` never fades: that is a redirect (`/new-chat` →
 * `/`) or the first message of a new chat swapping `/` for /chat/:id, which is the same conversation getting its address and must not
 * blink or remount.
 */
export function shouldFadeRoute(from: string, to: string, kind: NavigationKind): boolean {
  if (kind === 'REPLACE') return false;
  const a = routeTransitionKey(from);
  const b = routeTransitionKey(to);
  // The docs are a page of their own, outside the shell: nothing there fades,
  // so waiting on a fade going in or out of them would only be a delay.
  if (a === 'docs' || b === 'docs') return false;
  return a !== b;
}
