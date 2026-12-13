import { ApiError, isUnavailable } from '@/lib/api';
import type { ConnectionProvider, ConnectionStatus, SignInMethod } from '@/lib/types';

/** Translate function, as `useI18n` hands it out. */
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** What connecting a service lets NOVA do, in the order the card lists it. */
export type Capability = 'mail' | 'calendar' | 'files' | 'repos' | 'issues';

export const CAPABILITIES: Record<ConnectionProvider, Capability[]> = {
  google: ['mail', 'calendar', 'files'],
  microsoft: ['mail', 'calendar', 'files'],
  github: ['repos', 'issues'],
};

/**
 * How sign-in starts for a service. An API from before one-click sign-in does
 * not say, so fall back to what it did then: a popup once an app is registered.
 */
export function signInMethod(conn: ConnectionStatus): SignInMethod {
  if (conn.sign_in) return conn.sign_in;
  return conn.configured ? 'pkce' : 'setup_required';
}

/** Whether sign-in goes through an app the user registered, not NOVA's built-in one. */
export function usesOwnApp(conn: ConnectionStatus): boolean {
  return conn.credentials_source === 'database' || conn.credentials_source === 'environment';
}

/** The account to show for a connected service, if the service told us one. */
export function accountLabel(conn: ConnectionStatus): string | null {
  return conn.account_email || conn.account_name || null;
}

/** Seconds as `m:ss`, never below zero. */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * The older connection calls in `lib/api` throw a plain `Error` whose message
 * is the raw response body, usually `{"detail": "..."}`. Pull the sentence out.
 */
function detailOf(message: string): string | null {
  const text = message.trim();
  if (!text) return null;
  if (text.startsWith('{')) {
    try {
      const detail = (JSON.parse(text) as { detail?: unknown }).detail;
      return typeof detail === 'string' && detail ? detail : null;
    } catch {
      return null;
    }
  }
  // "API error 500" and HTML error pages say nothing a person can use.
  if (/^API error \d+$/.test(text) || text.startsWith('<')) return null;
  return text.length <= 200 ? text : null;
}

/** One sentence for a failed action: NOVA not answering, the API's reason, or the fallback. */
export function explainError(err: unknown, t: Translate, fallbackKey: string): string {
  if (isUnavailable(err)) return t('connections.error.unavailable');
  if (err instanceof ApiError) return err.message || t(fallbackKey);
  if (err instanceof Error) return detailOf(err.message) ?? t(fallbackKey);
  return t(fallbackKey);
}
