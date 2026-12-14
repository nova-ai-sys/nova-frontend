import { GREETING_COUNT } from './locales/shell';

/**
 * Which greeting a new chat opens with.
 *
 * Derived from the chat's id rather than drawn at random on render: the line
 * stays put while that empty chat is on screen (re-renders, a theme switch)
 * and changes with every new conversation.
 */
export function greetingKey(sessionId: string, count = GREETING_COUNT): string {
  let hash = 0;
  for (let i = 0; i < sessionId.length; i++) hash = (hash * 31 + sessionId.charCodeAt(i)) >>> 0;
  return `greet.${(hash % count) + 1}`;
}
