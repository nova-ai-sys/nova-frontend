import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { extractText } from '../markdown';
import { formatBytes, formatDuration, formatTokens } from '../utils';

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

describe('formatDuration', () => {
  it('keeps seconds under a minute, written the reader’s way', () => {
    expect(formatDuration(7.5, 'en')).toBe('7.5 s');
    expect(formatDuration(7.5, 'es')).toBe('7,5 s');
    expect(formatDuration(59.4, 'es')).toBe('59,4 s');
  });
  it('switches to minutes and seconds from a minute', () => {
    expect(formatDuration(71.3, 'es')).toBe('1 min 11 s');
    expect(formatDuration(120, 'en')).toBe('2 min');
    expect(formatDuration(3725, 'en')).toBe('1 h 2 min');
    expect(formatDuration(3600, 'es')).toBe('1 h');
  });
});
