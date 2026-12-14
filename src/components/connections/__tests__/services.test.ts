import { describe, expect, it } from 'vitest';
import { celebration, missingServices, serviceRows, type CelebrationEvent, type CelebrationPhase } from '../services';
import { connection } from './fixtures';

describe('serviceRows', () => {
  it('lists what signing in would give, with nothing allowed or refused yet', () => {
    expect(serviceRows(connection())).toEqual([
      { capability: 'mail', allowed: null },
      { capability: 'calendar', allowed: null },
      { capability: 'files', allowed: null },
    ]);
  });

  it('reads Google’s granted scopes; Docs or Sheets alone still open files', () => {
    const rows = serviceRows(
      connection({
        connected: true,
        scopes: ['openid', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/documents'],
      }),
    );
    expect(rows).toEqual([
      { capability: 'mail', allowed: true },
      { capability: 'calendar', allowed: false },
      { capability: 'files', allowed: true },
    ]);
    expect(missingServices(rows)).toEqual(['calendar']);
  });

  it('reads Microsoft Graph scopes whatever their case', () => {
    const rows = serviceRows(
      connection({ provider: 'microsoft', label: 'Microsoft', connected: true, scopes: ['openid', 'mail.read', 'Files.ReadWrite'] }),
    );
    expect(rows.map((r) => r.allowed)).toEqual([true, false, true]);
  });

  it('counts everything as allowed when the service reports no scopes (a GitHub App)', () => {
    const rows = serviceRows(connection({ provider: 'github', label: 'GitHub', connected: true, scopes: [] }));
    expect(rows).toEqual([
      { capability: 'repos', allowed: true },
      { capability: 'issues', allowed: true },
    ]);
    expect(missingServices(rows)).toEqual([]);
  });

  it('reads the classic GitHub scope', () => {
    const rows = serviceRows(connection({ provider: 'github', label: 'GitHub', connected: true, scopes: ['read:user', 'repo'] }));
    expect(rows.every((r) => r.allowed)).toBe(true);
    const none = serviceRows(connection({ provider: 'github', label: 'GitHub', connected: true, scopes: ['read:user'] }));
    expect(missingServices(none)).toEqual(['repos', 'issues']);
  });
});

describe('celebration', () => {
  const run = (events: CelebrationEvent[], from: CelebrationPhase = 'idle') => {
    const seen: CelebrationPhase[] = [];
    let phase = from;
    for (const event of events) {
      phase = celebration(phase, event);
      seen.push(phase);
    }
    return seen;
  };
  const connected = { type: 'sync', connected: true } as const;
  const disconnected = { type: 'sync', connected: false } as const;

  it('never plays for a service that was already connected when the page opened', () => {
    expect(run([connected, connected, { type: 'finished' }])).toEqual(['idle', 'idle', 'idle']);
  });

  it('plays once the sign-in said yes and the list agrees, then settles', () => {
    expect(run([disconnected, { type: 'signedIn' }, disconnected, connected, { type: 'finished' }])).toEqual([
      'idle',
      'armed',
      'armed',
      'playing',
      'settled',
    ]);
  });

  it('plays exactly once, however often the list is re-read or the flow repeats itself', () => {
    expect(run([{ type: 'signedIn' }, connected, { type: 'signedIn' }, connected, { type: 'finished' }, connected])).toEqual([
      'armed',
      'playing',
      'playing',
      'playing',
      'settled',
      'settled',
    ]);
  });

  it('can play again after a disconnect and a new sign-in, or a reconnect', () => {
    expect(run([disconnected, { type: 'signedIn' }, connected], 'settled')).toEqual(['idle', 'armed', 'playing']);
    expect(run([{ type: 'signedIn' }, connected], 'settled')).toEqual(['armed', 'playing']);
  });

  it('ignores a stray "finished"', () => {
    expect(celebration('idle', { type: 'finished' })).toBe('idle');
    expect(celebration('armed', { type: 'finished' })).toBe('armed');
  });
});
