import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { connections as strings } from '@/lib/locales/connections';
import { CAPABILITIES, accountLabel, explainError, formatCountdown, signInMethod, usesOwnApp } from '../signIn';
import { connection } from './fixtures';

const t = (key: string) => key;

describe('signInMethod', () => {
  it('uses what the API says', () => {
    expect(signInMethod(connection({ sign_in: 'device' }))).toBe('device');
    expect(signInMethod(connection({ sign_in: 'setup_required', configured: false }))).toBe('setup_required');
  });

  it('falls back to the old behaviour when an older API does not say', () => {
    expect(signInMethod(connection({ sign_in: undefined, configured: true }))).toBe('pkce');
    expect(signInMethod(connection({ sign_in: undefined, configured: false }))).toBe('setup_required');
  });
});

describe('usesOwnApp', () => {
  it('is true only for an app the user registered', () => {
    expect(usesOwnApp(connection({ credentials_source: 'database' }))).toBe(true);
    expect(usesOwnApp(connection({ credentials_source: 'environment' }))).toBe(true);
    expect(usesOwnApp(connection({ credentials_source: null }))).toBe(false);
    // The API reports NOVA's own client as "builtin", which the type does not list yet.
    expect(usesOwnApp(connection({ credentials_source: 'builtin' as never }))).toBe(false);
  });
});

describe('accountLabel', () => {
  it('prefers the email, then the name', () => {
    expect(accountLabel(connection({ account_email: 'a@example.com', account_name: 'A' }))).toBe('a@example.com');
    expect(accountLabel(connection({ account_name: 'A' }))).toBe('A');
    expect(accountLabel(connection())).toBeNull();
  });
});

describe('formatCountdown', () => {
  it.each([
    [900, '15:00'],
    [61, '1:01'],
    [59.2, '1:00'],
    [5, '0:05'],
    [0, '0:00'],
    [-3, '0:00'],
  ])('%s seconds -> %s', (seconds, expected) => {
    expect(formatCountdown(seconds)).toBe(expected);
  });
});

describe('explainError', () => {
  const fallback = 'connections.error.signIn';

  it('says NOVA is not answering when the API is down', () => {
    expect(explainError(new TypeError('Failed to fetch'), t, fallback)).toBe('connections.error.unavailable');
    expect(explainError(new ApiError(503, 'NOVA API unreachable'), t, fallback)).toBe('connections.error.unavailable');
  });

  it("passes on the API's own reason", () => {
    expect(explainError(new ApiError(400, 'GitHub is not set up yet'), t, fallback)).toBe('GitHub is not set up yet');
  });

  it('reads the reason out of a raw JSON body', () => {
    expect(explainError(new Error('{"detail":"Unknown provider: x"}'), t, fallback)).toBe('Unknown provider: x');
  });

  it('falls back when there is nothing a person can use', () => {
    expect(explainError(new Error('API error 500'), t, fallback)).toBe(fallback);
    expect(explainError(new Error('<html>Bad gateway</html>'), t, fallback)).toBe(fallback);
    expect(explainError(new Error('{"detail":[{"loc":["body"]}]}'), t, fallback)).toBe(fallback);
    expect(explainError(new ApiError(500, ''), t, fallback)).toBe(fallback);
    expect(explainError('boom', t, fallback)).toBe(fallback);
  });
});

describe('capabilities', () => {
  it('has a sentence in both languages for everything a card lists', () => {
    for (const [provider, capabilities] of Object.entries(CAPABILITIES)) {
      for (const capability of capabilities) {
        const key = `connections.can.${provider}.${capability}`;
        expect(strings.en[key], key).toBeTruthy();
        expect(strings.es[key], key).toBeTruthy();
      }
    }
  });
});
