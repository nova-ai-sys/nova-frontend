import { chat } from '@/lib/locales/chat';
import type { Lang } from '@/lib/i18n';
import type { ConnectionProvider, OutcomeNote, PendingAction } from '@/lib/types';

/**
 * What a pending action asks of the user:
 * - `connect`: sign in to a service NOVA needs for what was asked;
 * - `automation`: create the automation NOVA has just understood;
 * - `action`: a plain confirmation of something NOVA wants to do.
 */
export type CardKind = 'connect' | 'automation' | 'action';

/** The API's `kind`, which `PendingAction` in the shared types does not carry yet. */
type WithKind = PendingAction & { kind?: string };

const BY_TOOL: Record<string, CardKind> = {
  connect_service: 'connect',
  create_automation: 'automation',
};

export function cardKind(action: PendingAction): CardKind {
  const kind = (action as WithKind).kind;
  if (kind === 'connect' || kind === 'automation') return kind;
  // An older API sends no kind; the tool's name says the same.
  return BY_TOOL[action.tool] ?? 'action';
}

export type SignInMethod = 'pkce' | 'device' | 'setup_required';

export interface ConnectRequest {
  provider: ConnectionProvider;
  label: string;
  signIn: SignInMethod;
}

const PROVIDERS: ConnectionProvider[] = ['google', 'microsoft', 'github'];
const METHODS: SignInMethod[] = ['pkce', 'device', 'setup_required'];

/** The service a `connect` card is about, or null when the action makes no sense. */
export function connectRequest(action: PendingAction): ConnectRequest | null {
  const { provider, label, sign_in: signIn } = action.args;
  if (!PROVIDERS.includes(provider as ConnectionProvider)) return null;
  return {
    provider: provider as ConnectionProvider,
    label: typeof label === 'string' && label ? label : String(provider),
    signIn: METHODS.includes(signIn as SignInMethod) ? (signIn as SignInMethod) : 'pkce',
  };
}

export interface AutomationProposal {
  name: string;
  prompt: string;
  /** When it runs, in words ("Every Monday at 08:00"). */
  human: string;
  timezone: string | null;
}

/** What an `automation` card proposes, or null when the action makes no sense. */
export function automationProposal(action: PendingAction): AutomationProposal | null {
  const { name, prompt, human, timezone } = action.args;
  if (typeof prompt !== 'string' || !prompt.trim()) return null;
  return {
    name: typeof name === 'string' && name.trim() ? name : prompt,
    prompt,
    human: typeof human === 'string' ? human : '',
    timezone: typeof timezone === 'string' && timezone ? timezone : null,
  };
}

/**
 * The cards' own strings. Read straight from their locale module, so a card
 * never shows a raw key whether or not the module is merged into the app's
 * translations.
 */
export function cardText(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let text = chat[lang]?.[key] ?? chat.en[key] ?? key;
  for (const [name, value] of Object.entries(vars ?? {})) text = text.replace(`{${name}}`, String(value));
  return text;
}

/**
 * What to tell the user about a card they answered. The API records the
 * outcome in the conversation in words meant for the model; this is the same
 * news in the user's language.
 */
export function outcomeText(lang: Lang, note: OutcomeNote): string {
  const known = ['connect', 'automation'].includes(note.kind) ? note.kind : 'action';
  const status = ['done', 'cancelled'].includes(note.status) ? note.status : 'failed';
  return cardText(lang, `chatcard.outcome.${known}.${status}`, { name: note.name ?? '' }).trim();
}
