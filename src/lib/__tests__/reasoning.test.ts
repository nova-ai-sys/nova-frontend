import { describe, expect, it } from 'vitest';
import { applyStreamEvent, reasoningSummary, type ReasoningStreamEvent, type StreamedText } from '../reasoning';

const fold = (events: ReasoningStreamEvent[]): StreamedText =>
  events.reduce(applyStreamEvent, { answer: '', reasoning: '' });

describe('applyStreamEvent', () => {
  it('keeps reasoning and answer apart', () => {
    expect(
      fold([
        { type: 'reasoning', content: 'The user ' },
        { type: 'reasoning', content: 'greets.' },
        { type: 'token', content: '¡Hola!' },
      ]),
    ).toEqual({ answer: '¡Hola!', reasoning: 'The user greets.' });
  });

  it('lets a reset move shown text to the other side', () => {
    expect(
      fold([
        { type: 'token', content: 'Thinking aloud' },
        { type: 'reset', content: '', reasoning: 'Thinking aloud' },
        { type: 'token', content: 'Respuesta' },
      ]),
    ).toEqual({ answer: 'Respuesta', reasoning: 'Thinking aloud' });
  });
});

describe('reasoningSummary', () => {
  const t = (key: string, vars?: Record<string, string | number>) => `${key}${vars ? `:${vars.seconds}` : ''}`;
  const fmt = (s: number) => s.toFixed(1);

  it('says it is thinking while streaming, the time once done, else just the title', () => {
    expect(reasoningSummary(t, fmt, { streaming: true, seconds: 3 })).toBe('chat.reasoning.live');
    expect(reasoningSummary(t, fmt, { streaming: false, seconds: 3.2 })).toBe('chat.reasoning.timed:3.2');
    expect(reasoningSummary(t, fmt, { streaming: false })).toBe('chat.reasoning.title');
  });
});
