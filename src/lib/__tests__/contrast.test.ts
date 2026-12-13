import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG AA for the design tokens, checked against index.css itself so the
 * palette cannot drift below the bar unnoticed.
 */

const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf-8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const tokens: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) tokens[m[1]] = m[2];
  return tokens;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['canvas', 'surface', 'raised', 'muted'];
const TEXT = ['fg', 'fg-muted', 'fg-subtle', 'accent-text', 'danger-text', 'warning-text', 'info-text', 'violet-text', 'orange-text'];

/** [text, background] pairs beyond "any text on any surface". */
const PAIRS: [string, string][] = [
  ['accent-fg', 'accent'],
  ['accent-fg', 'accent-hover'],
  ['danger-fg', 'danger'],
  ['accent-text', 'accent-soft'],
  ['fg', 'accent-soft'],
  ['danger-text', 'danger-soft'],
  ['warning-text', 'warning-soft'],
  ['info-text', 'info-soft'],
  ['violet-text', 'violet-soft'],
  ['orange-text', 'orange-soft'],
  ['code-fg', 'code'],
  ['code-muted', 'code'],
  ['code-muted', 'code-raised'],
];

/** Non-text marks need 3:1 against what they sit on (WCAG 1.4.11). */
const MARKS = ['line-strong', 'cat-green', 'cat-teal', 'cat-blue', 'cat-violet', 'cat-pink', 'cat-red', 'cat-orange', 'cat-amber', 'cat-grey'];

describe.each([
  ['light', ':root'],
  ['dark', '.dark'],
])('%s theme', (_name, selector) => {
  const tokens = block(selector);

  it('defines every token the other theme defines', () => {
    const other = block(selector === ':root' ? '.dark' : ':root');
    expect(Object.keys(tokens).sort()).toEqual(Object.keys(other).sort());
  });

  it.each(TEXT.flatMap((text) => SURFACES.map((surface) => [text, surface])))(
    '%s on %s is at least 4.5:1',
    (text, surface) => {
      expect(contrast(tokens[text], tokens[surface])).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(PAIRS)('%s on %s is at least 4.5:1', (text, surface) => {
    expect(contrast(tokens[text], tokens[surface])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(MARKS.flatMap((mark) => ['canvas', 'surface'].map((surface) => [mark, surface])))(
    '%s on %s is at least 3:1',
    (mark, surface) => {
      expect(contrast(tokens[mark], tokens[surface])).toBeGreaterThanOrEqual(3);
    },
  );
});
