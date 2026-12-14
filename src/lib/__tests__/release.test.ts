import { describe, expect, it } from 'vitest';
import { isBeta, shortVersion } from '../release';

describe('isBeta', () => {
  it('is true for a beta prerelease', () => {
    expect(isBeta('1.0.0-beta.1')).toBe(true);
    expect(isBeta('1.2.0-beta.12')).toBe(true);
  });

  it('is true before 1.0', () => {
    expect(isBeta('0.9.0')).toBe(true);
  });

  it('is false for a final release and for other prereleases', () => {
    expect(isBeta('1.0.0')).toBe(false);
    expect(isBeta('1.0.0-rc.1')).toBe(false);
  });
});

describe('shortVersion', () => {
  it('leaves the beta number to the badge', () => {
    expect(shortVersion('1.0.0-beta.3')).toBe('1.0.0');
    expect(shortVersion('1.0.0')).toBe('1.0.0');
    expect(shortVersion('1.0.0-rc.1')).toBe('1.0.0-rc.1');
  });
});
