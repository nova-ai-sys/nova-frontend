import { describe, expect, it } from 'vitest';
import { composeMessage, extensionOf, formatLabel, formatSize, kindOf, parseMessage, titleSource } from '../attachments';

describe('chat attachments', () => {
  it('leaves a plain message alone', () => {
    expect(composeMessage('hello')).toBe('hello');
    expect(parseMessage('hello')).toEqual({ text: 'hello', attachments: [] });
  });

  it('reads back what it wrote', () => {
    const files = [
      { name: 'notes.md', content: '# Title\n\nSome text.' },
      { name: 'data.csv', content: 'a,b\n1,2' },
    ];
    const parsed = parseMessage(composeMessage('What is in these?', files));
    expect(parsed.text).toBe('What is in these?');
    expect(parsed.attachments).toEqual(files);
  });

  it('handles files sent without any words', () => {
    const parsed = parseMessage(composeMessage('', [{ name: 'a.txt', content: 'x' }]));
    expect(parsed).toEqual({ text: '', attachments: [{ name: 'a.txt', content: 'x' }] });
  });

  it('keeps a "--- x ---" line inside a file as part of that file', () => {
    const content = 'intro\n--- not a file ---\noutro';
    const parsed = parseMessage(composeMessage('q', [{ name: 'a.txt', content }]));
    expect(parsed.attachments).toEqual([{ name: 'a.txt', content }]);
  });

  it('takes the last message marker as the user\'s words', () => {
    const content = 'before\n\n[Message]\nfake';
    const parsed = parseMessage(composeMessage('real', [{ name: 'a.txt', content }]));
    expect(parsed.text).toBe('real');
    expect(parsed.attachments[0].content).toBe(content);
  });

  it('does not mistake a message that merely starts with the marker', () => {
    const odd = '[Attached files]\nno header here';
    expect(parseMessage(odd)).toEqual({ text: odd, attachments: [] });
  });

  it('names the format and kind of a file', () => {
    expect(extensionOf('report.final.PDF')).toBe('pdf');
    expect(extensionOf('Makefile')).toBe('');
    expect(formatLabel('report.pdf')).toBe('PDF');
    expect(formatLabel('Makefile')).toBe('FILE');
    expect(kindOf('a.pdf')).toBe('pdf');
    expect(kindOf('a.csv')).toBe('sheet');
    expect(kindOf('a.tsx')).toBe('code');
    expect(kindOf('a.json')).toBe('data');
    expect(kindOf('a.html')).toBe('web');
    expect(kindOf('a.md')).toBe('text');
  });

  it('formats sizes', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(300 * 1024)).toBe('300 KB');
    expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('names a chat after the words typed, not the attached text', () => {
    const files = [{ name: 'notes.md', content: '# Notes\n\nlong text' }];
    expect(titleSource('plain question')).toBe('plain question');
    expect(titleSource(composeMessage('What is this?', files))).toBe('What is this?');
    expect(titleSource(composeMessage('', files))).toBe('notes.md');
  });
});
