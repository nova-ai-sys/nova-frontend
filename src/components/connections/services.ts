import type { ConnectionProvider, ConnectionStatus } from '@/lib/types';
import { CAPABILITIES, type Capability } from './signIn';

/**
 * One service of a provider (Gmail, OneDrive, repositories) and whether the
 * signed-in account let NOVA use it.
 *
 * `allowed` is `null` while the provider is not connected: there is nothing
 * to say yet, the row only describes what signing in would give.
 */
export interface ServiceRow {
  capability: Capability;
  allowed: boolean | null;
}

/** The scopes that open each service, as the API lists them in `scopes`. */
const SCOPE_MATCHERS: Record<ConnectionProvider, Partial<Record<Capability, (scope: string) => boolean>>> = {
  google: {
    mail: (s) => s.includes('/auth/gmail.'),
    calendar: (s) => s.includes('/auth/calendar'),
    files: (s) => /\/auth\/(drive|documents|spreadsheets)/.test(s),
  },
  microsoft: {
    mail: (s) => /^mail\./i.test(s),
    calendar: (s) => /^calendars\./i.test(s),
    files: (s) => /^files\./i.test(s),
  },
  github: {
    repos: (s) => s === 'repo' || s === 'public_repo',
    issues: (s) => s === 'repo' || s === 'public_repo',
  },
};

/**
 * The services a card lists, in order, with what the account allowed.
 *
 * An empty `scopes` on a connected account means the service did not report
 * them (a GitHub App's access comes from the app's own permissions, not from
 * scopes), so everything NOVA asked for counts as allowed.
 */
export function serviceRows(conn: ConnectionStatus): ServiceRow[] {
  return CAPABILITIES[conn.provider].map((capability) => {
    if (!conn.connected) return { capability, allowed: null };
    if (conn.scopes.length === 0) return { capability, allowed: true };
    const matches = SCOPE_MATCHERS[conn.provider][capability];
    return { capability, allowed: matches ? conn.scopes.some(matches) : true };
  });
}

/** The services the account did not allow (empty while not connected). */
export function missingServices(rows: ServiceRow[]): Capability[] {
  return rows.filter((row) => row.allowed === false).map((row) => row.capability);
}

/* ── The "connected" confirmation ─────────────────────────── */

/**
 * When the card plays its confirmation, exactly once per successful sign-in:
 *
 * - `idle`: nothing to celebrate (a service that was already connected when
 *   the page opened stays here, so a reload never replays it);
 * - `armed`: a sign-in flow just said yes, waiting for the list to agree;
 * - `playing`: the animation is running;
 * - `settled`: it ran; the card rests in its connected state.
 */
export type CelebrationPhase = 'idle' | 'armed' | 'playing' | 'settled';

export type CelebrationEvent =
  /** A sign-in flow (window or code) finished. */
  | { type: 'signedIn' }
  /** What the connections list says now. */
  | { type: 'sync'; connected: boolean }
  /** The animation is over. */
  | { type: 'finished' };

export function celebration(phase: CelebrationPhase, event: CelebrationEvent): CelebrationPhase {
  switch (event.type) {
    case 'signedIn':
      // A second "yes" while one is already on its way changes nothing.
      return phase === 'armed' || phase === 'playing' ? phase : 'armed';
    case 'sync':
      if (phase === 'armed') return event.connected ? 'playing' : 'armed';
      // Disconnected: the next sign-in may celebrate again.
      return event.connected ? phase : 'idle';
    case 'finished':
      return phase === 'playing' ? 'settled' : phase;
  }
}

/** How long the confirmation runs before the card settles, in ms. */
export const CELEBRATION_MS = 950;
