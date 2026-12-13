import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { extractText } from '../markdown';
import { formatBytes, formatTokens } from '../utils';

describe('extractText', () => {
  it('flattens strings, numbers, arrays and elements', () => {
    const node = ['a', 1, createElement('b', null, 'c', createElement('i', null, 'd'))];
    expect(extractText(node)).toBe('a1cd');
  });

  it('treats null and booleans as empty', () => {
    expect(extractText([null, false, true, undefined])).toBe('');
  });
});

describe('formatting', () => {
  it('formats bytes across units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toMatch(/^1(\.0)? KB$/);
  });

  it('formats token counts', () => {
    expect(formatTokens(999)).toBe('999');
    expect(formatTokens(1000)).toMatch(/^1(\.0)?k$/);
  });
});
