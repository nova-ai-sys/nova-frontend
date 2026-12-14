/**
 * A thinking model's reasoning, kept apart from its answer.
 *
 * The API streams reasoning as `reasoning` events and the answer as `token`
 * events; a `reset` replaces both when it found text on the wrong side (an
 * answer that turned out to be reasoning, or the reverse). The reasoning is
 * shown folded above the reply and never inside the Markdown answer.
 */

export interface StreamedText {
  answer: string;
  reasoning: string;
}

export type ReasoningStreamEvent =
  | { type: 'token'; content: string }
  | { type: 'reasoning'; content: string }
  | { type: 'reset'; content: string; reasoning: string };

/** The answer and the reasoning after one more event. */
export function applyStreamEvent(text: StreamedText, event: ReasoningStreamEvent): StreamedText {
  switch (event.type) {
    case 'token':
      return { ...text, answer: text.answer + event.content };
    case 'reasoning':
      return { ...text, reasoning: text.reasoning + event.content };
    case 'reset':
      return { answer: event.content, reasoning: event.reasoning };
  }
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** The summary line of the folded block: live, timed, or plain. */
export function reasoningSummary(
  t: Translate,
  formatSeconds: (seconds: number) => string,
  { streaming, seconds }: { streaming: boolean; seconds?: number | null },
): string {
  if (streaming) return t('chat.reasoning.live');
  if (seconds != null && seconds > 0) return t('chat.reasoning.timed', { seconds: formatSeconds(seconds) });
  return t('chat.reasoning.title');
}
