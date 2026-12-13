import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRANSLATIONS, detectDefault } from '../translations';

describe('translations', () => {
  it('has the same keys in English and Spanish', () => {
    const en = Object.keys(TRANSLATIONS.en).sort();
    const es = Object.keys(TRANSLATIONS.es).sort();
    expect(es.filter((k) => !en.includes(k))).toEqual([]);
    expect(en.filter((k) => !es.includes(k))).toEqual([]);
  });

  it('keeps the same {placeholders} in both languages', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const [key, en] of Object.entries(TRANSLATIONS.en)) {
      expect(vars(TRANSLATIONS.es[key] ?? ''), key).toBe(vars(en));
    }
  });
});

describe('detectDefault', () => {
  afterEach(() => vi.unstubAllGlobals());

  const browser = (language: string, saved: string | null = null) => {
    vi.stubGlobal('navigator', { language });
    vi.stubGlobal('localStorage', { getItem: () => saved });
  };

  it.each([
    ['es-ES', 'es'],
    ['es-419', 'es'],
    ['en-GB', 'en'],
    ['fr-FR', 'en'],
    ['de', 'en'],
  ])('%s browser -> %s', (language, expected) => {
    browser(language);
    expect(detectDefault()).toBe(expected);
  });

  it('a saved choice wins over the browser', () => {
    browser('en-US', 'es');
    expect(detectDefault()).toBe('es');
  });
});
