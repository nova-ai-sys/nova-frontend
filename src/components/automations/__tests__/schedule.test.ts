import { describe, expect, it } from 'vitest';
import type { Schedule } from '@/lib/types';
import {
  MAX_INTERVAL_MINUTES,
  builderFromSchedule,
  builderProblems,
  daysInMonth,
  defaultBuilder,
  describeSchedule,
  nextRuns,
  onceInstant,
  parseTime,
  scheduleFromBuilder,
  toggleDay,
  wallClock,
  weekdayOf,
  zonedInstant,
  type BuilderState,
} from '../schedule';
import { translator } from './helpers';

const MADRID = 'Europe/Madrid';
/** Sunday 13 December 2026, 10:00 in Madrid (UTC+1). */
const NOW = new Date('2026-12-13T09:00:00Z');
const base = defaultBuilder(NOW, MADRID);
const builder = (patch: Partial<BuilderState>): BuilderState => ({ ...base, ...patch });
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

describe('time zones', () => {
  it('reads the wall clock of a zone', () => {
    expect(wallClock(NOW, MADRID)).toEqual({ year: 2026, month: 12, day: 13, hour: 10, minute: 0 });
    expect(wallClock(new Date('2026-07-01T22:30:00Z'), MADRID)).toEqual({ year: 2026, month: 7, day: 2, hour: 0, minute: 30 });
    expect(wallClock(NOW, 'America/New_York').hour).toBe(4);
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(wallClock(NOW, 'Mars/Olympus')).toEqual({ year: 2026, month: 12, day: 13, hour: 9, minute: 0 });
  });

  it('finds the instant of a wall-clock time, in winter and in summer', () => {
    expect(zonedInstant({ year: 2026, month: 12, day: 14, hour: 9, minute: 0 }, MADRID).toISOString()).toBe('2026-12-14T08:00:00.000Z');
    expect(zonedInstant({ year: 2026, month: 7, day: 1, hour: 9, minute: 0 }, MADRID).toISOString()).toBe('2026-07-01T07:00:00.000Z');
    expect(zonedInstant({ year: 2026, month: 12, day: 14, hour: 9, minute: 0 }, 'UTC').toISOString()).toBe('2026-12-14T09:00:00.000Z');
  });

  it('round-trips across the day the clocks change', () => {
    // 25 October 2026: clocks go back in Madrid at 03:00.
    const after = zonedInstant({ year: 2026, month: 10, day: 25, hour: 9, minute: 0 }, MADRID);
    expect(after.toISOString()).toBe('2026-10-25T08:00:00.000Z');
    expect(wallClock(after, MADRID)).toMatchObject({ day: 25, hour: 9, minute: 0 });
  });

  it('knows calendar facts', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(weekdayOf(2026, 12, 13)).toBe(6); // Sunday
    expect(weekdayOf(2026, 12, 14)).toBe(0); // Monday
  });
});

describe('parseTime', () => {
  it.each([
    ['09:00', [9, 0]],
    ['9:05', [9, 5]],
    ['23:59:00', [23, 59]],
    [' 07:30 ', [7, 30]],
  ])('%s', (text, expected) => expect(parseTime(text)).toEqual(expected));

  it.each(['', '24:00', '12:60', 'nine', '9', undefined, null])('refuses %s', (text) => expect(parseTime(text)).toBeNull());
});

describe('onceInstant', () => {
  it('reads a time without an offset in the automation zone', () => {
    expect(onceInstant('2026-12-20T18:30', MADRID)?.toISOString()).toBe('2026-12-20T17:30:00.000Z');
    expect(onceInstant('2026-12-20T18:30:00', 'UTC')?.toISOString()).toBe('2026-12-20T18:30:00.000Z');
  });

  it('keeps an exact instant as it is', () => {
    expect(onceInstant('2026-12-20T18:30:00+01:00', 'UTC')?.toISOString()).toBe('2026-12-20T17:30:00.000Z');
    expect(onceInstant('2026-12-20T18:30:00Z', MADRID)?.toISOString()).toBe('2026-12-20T18:30:00.000Z');
  });

  it('answers null for nothing or nonsense', () => {
    expect(onceInstant(undefined, MADRID)).toBeNull();
    expect(onceInstant('soon', MADRID)).toBeNull();
  });
});

describe('builder -> schedule', () => {
  it('starts at every day at 09:00, with tomorrow ready for "once"', () => {
    expect(base).toMatchObject({ frequency: 'daily', time: '09:00', date: '2026-12-14' });
    expect(scheduleFromBuilder(base)).toEqual({ kind: 'daily', time: '09:00' });
  });

  it('builds each frequency with only the fields it needs', () => {
    expect(scheduleFromBuilder(builder({ frequency: 'weekdays', time: '8:15' }))).toEqual({ kind: 'weekly', time: '08:15', days: [0, 1, 2, 3, 4] });
    expect(scheduleFromBuilder(builder({ frequency: 'weekly', days: [4, 0, 4] }))).toEqual({ kind: 'weekly', time: '09:00', days: [0, 4] });
    expect(scheduleFromBuilder(builder({ frequency: 'monthly', dayOfMonth: 31 }))).toEqual({ kind: 'monthly', time: '09:00', day_of_month: 31 });
    expect(scheduleFromBuilder(builder({ frequency: 'interval', every: 2, unit: 'hours' }))).toEqual({ kind: 'interval', every_minutes: 120 });
    expect(scheduleFromBuilder(builder({ frequency: 'interval', every: 15, unit: 'minutes' }))).toEqual({ kind: 'interval', every_minutes: 15 });
    expect(scheduleFromBuilder(builder({ frequency: 'once', date: '2026-12-20', time: '18:30' }))).toEqual({ kind: 'once', at: '2026-12-20T18:30' });
  });

  it('builds nothing while a piece is missing', () => {
    expect(scheduleFromBuilder(builder({ time: '' }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'weekly', days: [] }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'monthly', dayOfMonth: 0 }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'interval', every: 0 }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'interval', every: 1.5 }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'once', date: '' }))).toBeNull();
    expect(scheduleFromBuilder(builder({ frequency: 'once', date: '2026-02-30' }))).toBeNull();
  });

  it('never produces a cron expression', () => {
    for (const frequency of ['once', 'daily', 'weekdays', 'weekly', 'monthly', 'interval'] as const) {
      const schedule = scheduleFromBuilder(builder({ frequency }));
      expect(Object.keys(schedule ?? {}).every((key) => ['kind', 'time', 'days', 'day_of_month', 'every_minutes', 'at'].includes(key))).toBe(true);
    }
  });
});

describe('builderProblems', () => {
  const problems = (patch: Partial<BuilderState>) => builderProblems(builder(patch), NOW, MADRID);

  it('finds nothing wrong with a complete schedule', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ frequency: 'weekly', days: [2] })).toEqual([]);
    expect(problems({ frequency: 'once', date: '2026-12-13', time: '10:01' })).toEqual([]);
    // An interval needs no time of day.
    expect(problems({ frequency: 'interval', every: 30, unit: 'minutes', time: '' })).toEqual([]);
  });

  it('names what is missing', () => {
    expect(problems({ time: '' })).toEqual(['time']);
    expect(problems({ frequency: 'weekly', days: [] })).toEqual(['days']);
    expect(problems({ frequency: 'monthly', dayOfMonth: 32 })).toEqual(['dayOfMonth']);
    expect(problems({ frequency: 'interval', every: 0 })).toEqual(['interval']);
    expect(problems({ frequency: 'interval', every: MAX_INTERVAL_MINUTES + 1, unit: 'minutes' })).toEqual(['interval']);
    expect(problems({ frequency: 'once', date: '' })).toEqual(['date']);
  });

  it('refuses a one-off moment that has passed, in the automation zone', () => {
    expect(problems({ frequency: 'once', date: '2026-12-13', time: '10:00' })).toEqual(['past']);
    expect(problems({ frequency: 'once', date: '2026-12-12', time: '23:00' })).toEqual(['past']);
    // 09:30 in Madrid has passed, but 09:30 in New York has not.
    const state = builder({ frequency: 'once', date: '2026-12-13', time: '09:30' });
    expect(builderProblems(state, NOW, MADRID)).toEqual(['past']);
    expect(builderProblems(state, NOW, 'America/New_York')).toEqual([]);
  });
});

describe('schedule -> builder', () => {
  const show = (schedule: Schedule) => builderFromSchedule(schedule, base, MADRID);

  it('shows each kind', () => {
    expect(show({ kind: 'daily', time: '07:30' })).toMatchObject({ frequency: 'daily', time: '07:30' });
    expect(show({ kind: 'weekly', time: '09:00', days: [0, 1, 2, 3, 4] })).toMatchObject({ frequency: 'weekdays' });
    expect(show({ kind: 'weekly', time: '09:00', days: [5, 2] })).toMatchObject({ frequency: 'weekly', days: [2, 5] });
    expect(show({ kind: 'weekly', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6] })).toMatchObject({ frequency: 'daily' });
    expect(show({ kind: 'monthly', time: '09:00', day_of_month: 15 })).toMatchObject({ frequency: 'monthly', dayOfMonth: 15 });
    expect(show({ kind: 'interval', every_minutes: 180 })).toMatchObject({ frequency: 'interval', every: 3, unit: 'hours' });
    expect(show({ kind: 'interval', every_minutes: 90 })).toMatchObject({ frequency: 'interval', every: 90, unit: 'minutes' });
  });

  it('shows a one-off in the automation zone, whatever offset it came with', () => {
    expect(show({ kind: 'once', at: '2026-12-20T18:30' })).toMatchObject({ frequency: 'once', date: '2026-12-20', time: '18:30' });
    expect(show({ kind: 'once', at: '2026-12-20T23:30:00Z' })).toMatchObject({ date: '2026-12-21', time: '00:30' });
    expect(show({ kind: 'once', at: '2026-12-20T18:30:00+01:00' })).toMatchObject({ date: '2026-12-20', time: '18:30' });
  });

  it('keeps the other fields of the builder', () => {
    const state = builderFromSchedule({ kind: 'interval', every_minutes: 30 }, builder({ days: [3], dayOfMonth: 12 }), MADRID);
    expect(state).toMatchObject({ days: [3], dayOfMonth: 12, time: '09:00' });
  });

  it('survives a schedule with missing or bad fields', () => {
    expect(show({ kind: 'weekly', time: 'x', days: [9] })).toMatchObject({ frequency: 'weekly', time: '09:00', days: [0] });
    expect(show({ kind: 'monthly' })).toMatchObject({ frequency: 'monthly', dayOfMonth: 1 });
    expect(show({ kind: 'interval' })).toMatchObject({ frequency: 'interval', every: 1, unit: 'hours' });
    expect(show({ kind: 'once', at: 'whenever' })).toMatchObject({ frequency: 'once', date: '2026-12-14' });
  });

  it.each<Schedule>([
    { kind: 'daily', time: '07:30' },
    { kind: 'weekly', time: '18:00', days: [0, 1, 2, 3, 4] },
    { kind: 'weekly', time: '18:00', days: [1, 6] },
    { kind: 'monthly', time: '09:00', day_of_month: 31 },
    { kind: 'interval', every_minutes: 45 },
    { kind: 'interval', every_minutes: 1440 },
    { kind: 'once', at: '2027-01-31T18:30' },
  ])('round-trips %o', (schedule) => {
    expect(scheduleFromBuilder(show(schedule))).toEqual(schedule);
  });
});

describe('toggleDay', () => {
  it('adds in order and removes', () => {
    expect(toggleDay([0, 4], 2)).toEqual([0, 2, 4]);
    expect(toggleDay([0, 2, 4], 2)).toEqual([0, 4]);
    expect(toggleDay([], 6)).toEqual([6]);
  });
});

describe('describeSchedule', () => {
  const en = translator('en');
  const es = translator('es');

  it.each<[Schedule | null, string, string]>([
    [{ kind: 'daily', time: '09:00' }, 'Every day at 09:00', 'Todos los días a las 09:00'],
    [{ kind: 'daily', time: '01:30' }, 'Every day at 01:30', 'Todos los días a la 01:30'],
    [{ kind: 'weekly', time: '09:00', days: [0, 1, 2, 3, 4] }, 'Monday to Friday at 09:00', 'De lunes a viernes a las 09:00'],
    [{ kind: 'weekly', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6] }, 'Every day at 09:00', 'Todos los días a las 09:00'],
    [{ kind: 'weekly', time: '17:00', days: [4] }, 'Every Friday at 17:00', 'Cada viernes a las 17:00'],
    [{ kind: 'weekly', time: '08:00', days: [0, 2] }, 'Every Monday and Wednesday at 08:00', 'Cada lunes y miércoles a las 08:00'],
    [{ kind: 'weekly', time: '08:00', days: [5, 0, 2] }, 'Every Monday, Wednesday and Saturday at 08:00', 'Cada lunes, miércoles y sábado a las 08:00'],
    [{ kind: 'monthly', time: '09:00', day_of_month: 1 }, 'On day 1 of every month at 09:00', 'El día 1 de cada mes a las 09:00'],
    [
      { kind: 'monthly', time: '09:00', day_of_month: 30 },
      'On day 30 of every month at 09:00 (the last day in shorter months)',
      'El día 30 de cada mes a las 09:00 (el último día en los meses más cortos)',
    ],
    [{ kind: 'monthly', time: '09:00', day_of_month: 31 }, 'On the last day of every month at 09:00', 'El último día de cada mes a las 09:00'],
    [{ kind: 'interval', every_minutes: 1 }, 'Every minute', 'Cada minuto'],
    [{ kind: 'interval', every_minutes: 15 }, 'Every 15 minutes', 'Cada 15 minutos'],
    [{ kind: 'interval', every_minutes: 60 }, 'Every hour', 'Cada hora'],
    [{ kind: 'interval', every_minutes: 180 }, 'Every 3 hours', 'Cada 3 horas'],
    [{ kind: 'once', at: '2027-01-31T18:30' }, 'Once, on 31 January 2027 at 18:30', 'Una vez, el 31 de enero de 2027 a las 18:30'],
    [{ kind: 'once', at: '2026-12-20T23:30:00Z' }, 'Once, on 21 December 2026 at 00:30', 'Una vez, el 21 de diciembre de 2026 a las 00:30'],
    [null, 'Custom schedule', 'Programación personalizada'],
    [{ kind: 'weekly', time: '09:00', days: [] }, 'Custom schedule', 'Programación personalizada'],
  ])('%o', (schedule, english, spanish) => {
    expect(describeSchedule(schedule, en, MADRID)).toBe(english);
    expect(describeSchedule(schedule, es, MADRID)).toBe(spanish);
  });

  it('never shows cron syntax', () => {
    const text = describeSchedule({ kind: 'weekly', time: '09:00', days: [0, 4] }, en, MADRID);
    expect(text).not.toMatch(/[*/]|\bcron\b/i);
  });
});

describe('nextRuns', () => {
  const next = (schedule: Schedule, count = 3, zone = MADRID) => iso(nextRuns(schedule, NOW, zone, count));

  it('daily: later today when the time is still to come, else tomorrow', () => {
    expect(next({ kind: 'daily', time: '18:00' }, 2)).toEqual(['2026-12-13T17:00:00.000Z', '2026-12-14T17:00:00.000Z']);
    expect(next({ kind: 'daily', time: '09:00' }, 2)).toEqual(['2026-12-14T08:00:00.000Z', '2026-12-15T08:00:00.000Z']);
    // Exactly now does not count as "next".
    expect(next({ kind: 'daily', time: '10:00' }, 1)).toEqual(['2026-12-14T09:00:00.000Z']);
  });

  it('weekly: only on the chosen days', () => {
    expect(next({ kind: 'weekly', time: '09:00', days: [0, 4] })).toEqual([
      '2026-12-14T08:00:00.000Z', // Monday
      '2026-12-18T08:00:00.000Z', // Friday
      '2026-12-21T08:00:00.000Z',
    ]);
    expect(next({ kind: 'weekly', time: '09:00', days: [] })).toEqual([]);
  });

  it('monthly: a day the month lacks falls on its last day', () => {
    expect(next({ kind: 'monthly', time: '09:00', day_of_month: 31 }, 4)).toEqual([
      '2026-12-31T08:00:00.000Z',
      '2027-01-31T08:00:00.000Z',
      '2027-02-28T08:00:00.000Z',
      '2027-03-31T07:00:00.000Z', // summer time has begun
    ]);
    expect(next({ kind: 'monthly', time: '09:00', day_of_month: 30 }, 3)).toEqual([
      '2026-12-30T08:00:00.000Z',
      '2027-01-30T08:00:00.000Z',
      '2027-02-28T08:00:00.000Z',
    ]);
    expect(next({ kind: 'monthly', time: '09:00', day_of_month: 13 }, 1)).toEqual(['2027-01-13T08:00:00.000Z']);
  });

  it('keeps the wall-clock time when the clocks change', () => {
    const runs = nextRuns({ kind: 'daily', time: '09:00' }, new Date('2026-10-24T12:00:00Z'), MADRID, 2);
    expect(iso(runs)).toEqual(['2026-10-25T08:00:00.000Z', '2026-10-26T08:00:00.000Z']);
    expect(runs.map((run) => wallClock(run, MADRID).hour)).toEqual([9, 9]);
  });

  it('interval: counted from now', () => {
    expect(next({ kind: 'interval', every_minutes: 90 }, 2)).toEqual(['2026-12-13T10:30:00.000Z', '2026-12-13T12:00:00.000Z']);
    expect(next({ kind: 'interval', every_minutes: 0 })).toEqual([]);
  });

  it('once: the moment itself, unless it has passed', () => {
    expect(next({ kind: 'once', at: '2026-12-20T18:30' })).toEqual(['2026-12-20T17:30:00.000Z']);
    expect(next({ kind: 'once', at: '2026-12-01T18:30' })).toEqual([]);
  });

  it('depends on the zone', () => {
    expect(next({ kind: 'daily', time: '09:00' }, 1, 'America/New_York')).toEqual(['2026-12-13T14:00:00.000Z']);
  });

  it('answers nothing for no schedule', () => {
    expect(nextRuns(null, NOW, MADRID)).toEqual([]);
    expect(nextRuns({ kind: 'daily' }, NOW, MADRID)).toEqual([]);
  });
});
