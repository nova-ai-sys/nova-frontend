import { ApiError, isUnavailable } from '@/lib/api';
import type { AutomationTemplate, ParsedAutomation, Schedule } from '@/lib/types';
import type { AutomationPayload, AutomationTask } from './client';
import {
  builderFromSchedule,
  builderProblems,
  defaultBuilder,
  scheduleFromBuilder,
  type BuilderState,
  type ScheduleProblem,
} from './schedule';

/**
 * The state of the create/edit form and the "or just describe it" box, kept
 * out of the component so it can be tested without a browser.
 */

/** What became of the sentence typed in "or just describe it". */
export type Understanding =
  | { status: 'idle' }
  | { status: 'thinking' }
  /** Understood; the builder now shows `schedule`. */
  | { status: 'understood'; schedule: Schedule }
  /** The API read it and could not make a schedule of it; `message` says what to try. */
  | { status: 'unclear'; message: string }
  /** The API cannot interpret sentences right now; the builder still works. */
  | { status: 'unavailable' }
  | { status: 'failed' };

export interface FormState {
  name: string;
  prompt: string;
  builder: BuilderState;
  /**
   * Whether the schedule goes with the save. Always, except for an automation
   * whose schedule this screen cannot show (made elsewhere): that one keeps its
   * schedule until the user chooses a new one.
   */
  sendSchedule: boolean;
  phrase: string;
  understanding: Understanding;
  /** Errors appear once the user has tried to save. */
  showErrors: boolean;
}

export type FormAction =
  | { type: 'name'; value: string }
  | { type: 'prompt'; value: string }
  | { type: 'builder'; patch: Partial<BuilderState> }
  | { type: 'phrase'; value: string }
  | { type: 'understanding'; value: Understanding; parsed?: ParsedAutomation; timeZone?: string }
  | { type: 'submitted' };

export interface FormSeed {
  task?: AutomationTask | null;
  template?: AutomationTemplate | null;
  now: Date;
  timeZone: string;
}

export function initForm({ task, template, now, timeZone }: FormSeed): FormState {
  const base = defaultBuilder(now, timeZone);
  const source = task ?? template ?? null;
  const schedule = source?.schedule ?? null;
  return {
    name: source?.name ?? '',
    prompt: source?.prompt ?? '',
    builder: schedule ? builderFromSchedule(schedule, base, timeZone) : base,
    sendSchedule: !task || Boolean(schedule),
    phrase: '',
    understanding: { status: 'idle' },
    showErrors: false,
  };
}

export function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'name':
      return { ...state, name: action.value };
    case 'prompt':
      return { ...state, prompt: action.value };
    case 'builder':
      return {
        ...state,
        builder: { ...state.builder, ...action.patch },
        sendSchedule: true,
        // The note "understood as …" no longer describes what the builder shows.
        understanding: state.understanding.status === 'understood' ? { status: 'idle' } : state.understanding,
      };
    case 'phrase':
      return {
        ...state,
        phrase: action.value,
        understanding: action.value.trim() ? state.understanding : { status: 'idle' },
      };
    case 'understanding': {
      const { value, parsed, timeZone } = action;
      if (value.status !== 'understood') return { ...state, understanding: value };
      return {
        ...state,
        understanding: value,
        builder: builderFromSchedule(value.schedule, state.builder, timeZone ?? 'UTC'),
        sendSchedule: true,
        // What the user already wrote is never replaced.
        name: state.name.trim() ? state.name : (parsed?.name ?? state.name),
        prompt: state.prompt.trim() ? state.prompt : (parsed?.prompt ?? state.prompt),
      };
    }
    case 'submitted':
      return { ...state, showErrors: true };
    default:
      return state;
  }
}

export interface FormErrors {
  name: boolean;
  prompt: boolean;
  schedule: ScheduleProblem[];
}

export function formErrors(state: FormState, now: Date, timeZone: string): FormErrors {
  return {
    name: !state.name.trim(),
    prompt: !state.prompt.trim(),
    schedule: state.sendSchedule ? builderProblems(state.builder, now, timeZone) : [],
  };
}

export const hasErrors = (errors: FormErrors) => errors.name || errors.prompt || errors.schedule.length > 0;

/** What to send to the API, or `null` while the form has errors. */
export function formPayload(state: FormState, now: Date, timeZone: string): AutomationPayload | null {
  if (hasErrors(formErrors(state, now, timeZone))) return null;
  const payload: AutomationPayload = { name: state.name.trim(), prompt: state.prompt.trim() };
  if (state.sendSchedule) {
    const schedule = scheduleFromBuilder(state.builder);
    if (!schedule) return null;
    payload.schedule = schedule;
    payload.timezone = timeZone;
  }
  return payload;
}

/* ── "Or just describe it" ────────────────────────────────── */

/**
 * The API reads a whole automation out of a sentence ("every Friday at 9 check
 * the invoices"). The box under "When?" is for a sentence that only says when:
 * the API answers that one with an empty name and prompt, and only its
 * schedule is used.
 *
 * An older API refuses such a sentence instead (a 422 with no `code`). Only
 * then is it tried once more with a neutral task after it, keeping just the
 * schedule of the second answer. A refusal that carries a `code` ("no_schedule",
 * "past", "bad_timezone", "not_understood") is the API's final word.
 */
const NEUTRAL_TASK: Record<string, string> = { en: 'check my notes', es: 'revisa mis notas' };

export interface WhenReading {
  schedule: Schedule;
  /** Name and task, when the sentence itself carried a task. */
  parsed?: ParsedAutomation;
}

const refused = (err: unknown) => err instanceof ApiError && (err.status === 422 || err.status === 400);

export async function readWhen(
  parse: (text: string) => Promise<ParsedAutomation>,
  phrase: string,
  lang: string,
): Promise<WhenReading> {
  const text = phrase.trim();
  try {
    const parsed = await parse(text);
    return parsed.prompt?.trim() ? { schedule: parsed.schedule, parsed } : { schedule: parsed.schedule };
  } catch (err) {
    if (!refused(err) || (err as ApiError).code) throw err;
    const again = await parse(`${text.replace(/[.,;:\s]+$/, '')}, ${NEUTRAL_TASK[lang] ?? NEUTRAL_TASK.en}`);
    return { schedule: again.schedule };
  }
}

/** Turn a failure of `readWhen` into what the form shows. */
export function understandingFromError(err: unknown): Understanding {
  if (refused(err)) return { status: 'unclear', message: err instanceof ApiError ? err.message : '' };
  return isUnavailable(err) ? { status: 'unavailable' } : { status: 'failed' };
}

export interface PhraseReaderOptions {
  read: (phrase: string) => Promise<WhenReading>;
  onChange: (understanding: Understanding, reading?: WhenReading) => void;
  /** Milliseconds of quiet before the sentence is sent. */
  delay?: number;
  /** Shorter sentences are not worth a request. */
  minLength?: number;
}

export interface PhraseReader {
  /** Call on every keystroke. */
  update: (phrase: string) => void;
  /** Stop waiting and ignore any answer still on its way. */
  cancel: () => void;
}

/** Debounces the sentence, reads it, and drops answers that arrive out of date. */
export function createPhraseReader({ read, onChange, delay = 600, minLength = 3 }: PhraseReaderOptions): PhraseReader {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest = 0;

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    latest += 1;
  };

  return {
    cancel,
    update(phrase) {
      cancel();
      const text = phrase.trim();
      if (text.length < minLength) {
        onChange({ status: 'idle' });
        return;
      }
      const ticket = latest;
      timer = setTimeout(() => {
        timer = null;
        onChange({ status: 'thinking' });
        read(text).then(
          (reading) => {
            if (ticket === latest) onChange({ status: 'understood', schedule: reading.schedule }, reading);
          },
          (err: unknown) => {
            if (ticket === latest) onChange(understandingFromError(err));
          },
        );
      }, delay);
    },
  };
}
