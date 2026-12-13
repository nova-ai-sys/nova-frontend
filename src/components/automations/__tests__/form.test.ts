import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { AutomationTemplate, ParsedAutomation } from '@/lib/types';
import type { AutomationTask } from '../client';
import {
  createPhraseReader,
  formErrors,
  formPayload,
  formReducer,
  initForm,
  readWhen,
  understandingFromError,
  type FormState,
  type Understanding,
  type WhenReading,
} from '../form';

const MADRID = 'Europe/Madrid';
const NOW = new Date('2026-12-13T09:00:00Z');
const seed = { now: NOW, timeZone: MADRID };

const task = (patch: Partial<AutomationTask> = {}): AutomationTask => ({
  id: 't1',
  name: 'Weekly review',
  prompt: 'Review the week',
  trigger_type: 'cron',
  trigger_args: {},
  enabled: true,
  created_at: null,
  updated_at: null,
  last_run_at: null,
  next_run_at: null,
  schedule: { kind: 'weekly', time: '17:00', days: [4] },
  timezone: MADRID,
  ...patch,
});

const parsed = (patch: Partial<ParsedAutomation> = {}): ParsedAutomation => ({
  name: 'Check the invoices',
  prompt: 'check the invoices',
  schedule: { kind: 'weekly', time: '09:00', days: [4] },
  human: 'Every Friday at 09:00',
  ...patch,
});

const filled = (state: FormState): FormState =>
  formReducer(formReducer(state, { type: 'name', value: 'Mine' }), { type: 'prompt', value: 'Do the thing' });

describe('initForm', () => {
  it('starts a new automation empty, every day at 09:00', () => {
    const state = initForm(seed);
    expect(state).toMatchObject({ name: '', prompt: '', sendSchedule: true, showErrors: false, phrase: '' });
    expect(state.builder).toMatchObject({ frequency: 'daily', time: '09:00' });
  });

  it('opens an automation with its own values', () => {
    const state = initForm({ ...seed, task: task() });
    expect(state).toMatchObject({ name: 'Weekly review', prompt: 'Review the week', sendSchedule: true });
    expect(state.builder).toMatchObject({ frequency: 'weekly', days: [4], time: '17:00' });
  });

  it('starts from an example', () => {
    const template: AutomationTemplate = {
      id: 'month-end',
      name: 'Month-end reminder',
      prompt: 'Remind me',
      schedule: { kind: 'monthly', time: '09:00', day_of_month: 31 },
      human: 'On the last day of every month at 09:00',
      requires: null,
    };
    const state = initForm({ ...seed, template });
    expect(state).toMatchObject({ name: 'Month-end reminder', prompt: 'Remind me', sendSchedule: true });
    expect(state.builder).toMatchObject({ frequency: 'monthly', dayOfMonth: 31 });
  });

  it('leaves alone a schedule it cannot show, until the user picks a new one', () => {
    const custom = task({ schedule: null });
    const state = initForm({ ...seed, task: custom });
    expect(state.sendSchedule).toBe(false);
    expect(formPayload(state, NOW, MADRID)).toEqual({ name: 'Weekly review', prompt: 'Review the week' });

    const changed = formReducer(state, { type: 'builder', patch: { frequency: 'daily', time: '07:00' } });
    expect(formPayload(changed, NOW, MADRID)).toEqual({
      name: 'Weekly review',
      prompt: 'Review the week',
      schedule: { kind: 'daily', time: '07:00' },
      timezone: MADRID,
    });
  });
});

describe('validation and payload', () => {
  it('asks for a name and a task', () => {
    const state = initForm(seed);
    expect(formErrors(state, NOW, MADRID)).toEqual({ name: true, prompt: true, schedule: [] });
    expect(formPayload(state, NOW, MADRID)).toBeNull();
    expect(formErrors(formReducer(state, { type: 'name', value: '   ' }), NOW, MADRID).name).toBe(true);
  });

  it('sends trimmed text, the schedule and the time zone — and no cron', () => {
    const state = formReducer(filled(initForm(seed)), { type: 'name', value: '  Mine  ' });
    const payload = formPayload(state, NOW, MADRID);
    expect(payload).toEqual({ name: 'Mine', prompt: 'Do the thing', schedule: { kind: 'daily', time: '09:00' }, timezone: MADRID });
    expect(payload).not.toHaveProperty('trigger_type');
    expect(payload).not.toHaveProperty('trigger_args');
  });

  it('holds back a schedule with a problem', () => {
    const state = formReducer(filled(initForm(seed)), { type: 'builder', patch: { frequency: 'weekly', days: [] } });
    expect(formErrors(state, NOW, MADRID).schedule).toEqual(['days']);
    expect(formPayload(state, NOW, MADRID)).toBeNull();
  });

  it('holds back a one-off in the past', () => {
    const state = formReducer(filled(initForm(seed)), { type: 'builder', patch: { frequency: 'once', date: '2026-12-01' } });
    expect(formErrors(state, NOW, MADRID).schedule).toEqual(['past']);
    expect(formPayload(state, NOW, MADRID)).toBeNull();
  });

  it('shows errors only after a try at saving', () => {
    const state = initForm(seed);
    expect(state.showErrors).toBe(false);
    expect(formReducer(state, { type: 'submitted' }).showErrors).toBe(true);
  });
});

describe('the described schedule', () => {
  const understood = (state: FormState, result = parsed()) =>
    formReducer(state, {
      type: 'understanding',
      value: { status: 'understood', schedule: result.schedule },
      parsed: result,
      timeZone: MADRID,
    });

  it('fills the builder, and the empty name and task', () => {
    const state = understood(initForm(seed));
    expect(state.builder).toMatchObject({ frequency: 'weekly', days: [4], time: '09:00' });
    expect(state).toMatchObject({ name: 'Check the invoices', prompt: 'check the invoices' });
    expect(state.understanding.status).toBe('understood');
  });

  it('never replaces what the user already wrote', () => {
    const state = understood(filled(initForm(seed)));
    expect(state).toMatchObject({ name: 'Mine', prompt: 'Do the thing' });
    expect(state.builder.frequency).toBe('weekly');
  });

  it('fills only the builder when the sentence said only when', () => {
    const state = formReducer(initForm(seed), {
      type: 'understanding',
      value: { status: 'understood', schedule: { kind: 'interval', every_minutes: 120 } },
      timeZone: MADRID,
    });
    expect(state).toMatchObject({ name: '', prompt: '' });
    expect(state.builder).toMatchObject({ frequency: 'interval', every: 2, unit: 'hours' });
  });

  it('replaces a custom schedule once understood', () => {
    const state = understood(initForm({ ...seed, task: task({ schedule: null }) }));
    expect(state.sendSchedule).toBe(true);
  });

  it('drops the "understood" note when the builder is changed by hand', () => {
    const state = formReducer(understood(initForm(seed)), { type: 'builder', patch: { time: '10:00' } });
    expect(state.understanding).toEqual({ status: 'idle' });
  });

  it('leaves the builder alone when the sentence was not understood', () => {
    const before = initForm(seed);
    const state = formReducer(before, { type: 'understanding', value: { status: 'unclear', message: 'When?' } });
    expect(state.builder).toEqual(before.builder);
    expect(state.understanding).toEqual({ status: 'unclear', message: 'When?' });
  });

  it('clears the note when the box is emptied', () => {
    const state = formReducer(understood(initForm(seed)), { type: 'phrase', value: '  ' });
    expect(state.understanding).toEqual({ status: 'idle' });
  });
});

describe('readWhen', () => {
  it('uses the whole answer when the sentence carries a task', async () => {
    const parse = vi.fn().mockResolvedValue(parsed());
    const reading = await readWhen(parse, '  every Friday at 9 check the invoices ', 'en');
    expect(parse).toHaveBeenCalledTimes(1);
    expect(parse).toHaveBeenCalledWith('every Friday at 9 check the invoices');
    expect(reading).toEqual({ schedule: parsed().schedule, parsed: parsed() });
  });

  it('takes just the schedule when the API read a sentence that only says when', async () => {
    const parse = vi.fn().mockResolvedValue(parsed({ name: '', prompt: '' }));
    const reading = await readWhen(parse, 'every weekday at 9', 'en');
    expect(parse).toHaveBeenCalledTimes(1);
    expect(reading).toEqual({ schedule: parsed().schedule });
  });

  it('does not retry a refusal that says why in a code', async () => {
    const refusal = new ApiError(422, 'I could not tell when this should run.', 'no_schedule');
    const parse = vi.fn().mockRejectedValue(refusal);
    const error = await readWhen(parse, 'purple', 'en').catch((err: unknown) => err);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(error).toBe(refusal);
    expect(understandingFromError(error)).toEqual({ status: 'unclear', message: 'I could not tell when this should run.' });
  });

  it('on an older API, tries again with a neutral task when only "when" was said, and keeps just the schedule', async () => {
    const parse = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(422, 'I understood when, but not what to do.'))
      .mockResolvedValueOnce(parsed({ name: 'Check my notes', prompt: 'check my notes' }));
    const reading = await readWhen(parse, 'every weekday at 9.', 'en');
    expect(parse).toHaveBeenNthCalledWith(2, 'every weekday at 9, check my notes');
    expect(reading).toEqual({ schedule: parsed().schedule });
  });

  it('adds the neutral task in Spanish for a Spanish interface', async () => {
    const parse = vi.fn().mockRejectedValueOnce(new ApiError(422, '')).mockResolvedValueOnce(parsed());
    await readWhen(parse, 'cada lunes a las 8', 'es');
    expect(parse).toHaveBeenNthCalledWith(2, 'cada lunes a las 8, revisa mis notas');
  });

  it('gives up with the API’s explanation when the second try is refused too', async () => {
    const parse = vi.fn().mockRejectedValue(new ApiError(422, 'I could not tell when this should run.'));
    const error = await readWhen(parse, 'purple', 'en').catch((err: unknown) => err);
    expect(parse).toHaveBeenCalledTimes(2);
    expect(understandingFromError(error)).toEqual({ status: 'unclear', message: 'I could not tell when this should run.' });
  });

  it('does not retry when the API is not there', async () => {
    const parse = vi.fn().mockRejectedValue(new ApiError(404, 'Not Found'));
    const error = await readWhen(parse, 'every day at 9', 'en').catch((err: unknown) => err);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(understandingFromError(error)).toEqual({ status: 'unavailable' });
  });
});

describe('understandingFromError', () => {
  it.each<[unknown, Understanding]>([
    [new ApiError(422, 'Try "every Friday at 9".'), { status: 'unclear', message: 'Try "every Friday at 9".' }],
    [new ApiError(404, ''), { status: 'unavailable' }],
    [new ApiError(503, ''), { status: 'unavailable' }],
    [new TypeError('Failed to fetch'), { status: 'unavailable' }],
    [new ApiError(500, 'boom'), { status: 'failed' }],
    [new Error('odd'), { status: 'failed' }],
  ])('%o', (error, expected) => expect(understandingFromError(error)).toEqual(expected));
});

describe('createPhraseReader', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const reading: WhenReading = { schedule: { kind: 'daily', time: '09:00' } };

  it('waits for a pause in typing before asking', async () => {
    const read = vi.fn().mockResolvedValue(reading);
    const onChange = vi.fn();
    const reader = createPhraseReader({ read, onChange, delay: 500 });

    reader.update('every');
    await vi.advanceTimersByTimeAsync(300);
    reader.update('every day');
    await vi.advanceTimersByTimeAsync(300);
    reader.update('every day at 9');
    expect(read).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('every day at 9');
    expect(onChange.mock.calls).toEqual([[{ status: 'thinking' }], [{ status: 'understood', schedule: reading.schedule }, reading]]);
  });

  it('does not ask about an empty or tiny sentence', async () => {
    const read = vi.fn().mockResolvedValue(reading);
    const onChange = vi.fn();
    const reader = createPhraseReader({ read, onChange });
    reader.update('  a ');
    await vi.advanceTimersByTimeAsync(2000);
    expect(read).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith({ status: 'idle' });
  });

  it('ignores an answer that arrives after the sentence changed', async () => {
    let answerFirst: (value: WhenReading) => void = () => {};
    const second: WhenReading = { schedule: { kind: 'interval', every_minutes: 60 } };
    const read = vi
      .fn()
      .mockImplementationOnce(() => new Promise<WhenReading>((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(second);
    const onChange = vi.fn();
    const reader = createPhraseReader({ read, onChange, delay: 100 });

    reader.update('every day at 9');
    await vi.advanceTimersByTimeAsync(100);
    reader.update('every hour');
    await vi.advanceTimersByTimeAsync(100);
    answerFirst(reading);
    await vi.advanceTimersByTimeAsync(0);

    const understood = onChange.mock.calls.filter(([value]) => (value as Understanding).status === 'understood');
    expect(understood).toEqual([[{ status: 'understood', schedule: second.schedule }, second]]);
  });

  it('reports a sentence that was not understood', async () => {
    const read = vi.fn().mockRejectedValue(new ApiError(422, 'When should it run?'));
    const onChange = vi.fn();
    createPhraseReader({ read, onChange, delay: 10 }).update('do the thing');
    await vi.advanceTimersByTimeAsync(10);
    expect(onChange).toHaveBeenLastCalledWith({ status: 'unclear', message: 'When should it run?' });
  });

  it('says nothing after it is cancelled', async () => {
    const read = vi.fn().mockResolvedValue(reading);
    const onChange = vi.fn();
    const reader = createPhraseReader({ read, onChange, delay: 10 });
    reader.update('every day at 9');
    reader.cancel();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
