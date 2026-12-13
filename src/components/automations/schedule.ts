import type { Schedule } from '@/lib/types';

/**
 * Schedules without cron: everything the "When?" builder knows, with no React
 * and no network in it.
 *
 * The builder edits a `BuilderState` (what the controls show); the API speaks
 * `Schedule`. This module converts between the two, checks a state before it
 * is sent, says a schedule in words and works out when it next runs. Days count
 * from Monday (0) to Sunday (6), like the API.
 */

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export type Frequency = 'once' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'interval';
export type IntervalUnit = 'minutes' | 'hours';

export const FREQUENCIES: Frequency[] = ['daily', 'weekdays', 'weekly', 'monthly', 'interval', 'once'];
export const WEEKDAYS = [0, 1, 2, 3, 4];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
/** The API refuses an interval longer than a year. */
export const MAX_INTERVAL_MINUTES = 366 * 24 * 60;

/** What the builder's controls hold. Every field is kept while the frequency changes. */
export interface BuilderState {
  frequency: Frequency;
  /** "HH:MM", 24-hour. */
  time: string;
  /** Chosen weekdays for "every week". */
  days: number[];
  dayOfMonth: number;
  /** "Every N …" as typed; a whole number once valid. */
  every: number;
  unit: IntervalUnit;
  /** "YYYY-MM-DD" for "once". */
  date: string;
}

export type ScheduleProblem = 'time' | 'days' | 'dayOfMonth' | 'interval' | 'date' | 'past';

const pad = (n: number) => String(n).padStart(2, '0');

/* ── Time zones ───────────────────────────────────────────── */

/** The browser's IANA time zone, e.g. "Europe/Madrid". */
export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export interface WallClock {
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** What the clocks in a time zone show at an instant. */
export function wallClock(instant: Date, timeZone: string): WallClock {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(instant);
  } catch {
    // An unknown zone name: fall back to UTC rather than break the form.
    return {
      year: instant.getUTCFullYear(),
      month: instant.getUTCMonth() + 1,
      day: instant.getUTCDate(),
      hour: instant.getUTCHours(),
      minute: instant.getUTCMinutes(),
    };
  }
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute') };
}

/** The instant at which the clocks in a time zone show the given date and time. */
export function zonedInstant(clock: WallClock, timeZone: string): Date {
  const wanted = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute);
  let guess = wanted;
  // Two rounds settle the offset, including on the days the clocks change.
  for (let i = 0; i < 3; i++) {
    const shown = wallClock(new Date(guess), timeZone);
    const shownAsUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute);
    if (shownAsUtc === wanted) break;
    guess += wanted - shownAsUtc;
  }
  return new Date(guess);
}

export const dateText = (c: Pick<WallClock, 'year' | 'month' | 'day'>) => `${c.year}-${pad(c.month)}-${pad(c.day)}`;
export const timeText = (c: Pick<WallClock, 'hour' | 'minute'>) => `${pad(c.hour)}:${pad(c.minute)}`;

/* ── Reading the pieces ───────────────────────────────────── */

/** "9:5" or "09:05:00" as [9, 5]; `null` when it is not a time of day. */
export function parseTime(text: string | undefined | null): [number, number] | null {
  const match = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*$/.exec(text ?? '');
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? [hour, minute] : null;
}

function parseDate(text: string): Pick<WallClock, 'year' | 'month' | 'day'> | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Monday = 0 … Sunday = 6 for a calendar date. */
export function weekdayOf(year: number, month: number, day: number): number {
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

/**
 * The moment of a one-off schedule. An `at` without an offset is a wall-clock
 * time in the automation's zone; with one (or a `Z`) it is an exact instant.
 */
export function onceInstant(at: string | undefined | null, timeZone: string): Date | null {
  const text = (at ?? '').trim();
  if (!text) return null;
  if (/(z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const instant = new Date(text);
    return Number.isNaN(instant.getTime()) ? null : instant;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(text);
  if (!match) return null;
  return zonedInstant(
    {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      hour: Number(match[4] ?? 0),
      minute: Number(match[5] ?? 0),
    },
    timeZone,
  );
}

/* ── Builder state <-> Schedule ───────────────────────────── */

/** A sensible starting point: every day at 09:00, and "once" would be tomorrow. */
export function defaultBuilder(now: Date, timeZone: string): BuilderState {
  const tomorrow = wallClock(new Date(now.getTime() + 24 * 3_600_000), timeZone);
  return {
    frequency: 'daily',
    time: '09:00',
    days: [0],
    dayOfMonth: 1,
    every: 1,
    unit: 'hours',
    date: dateText(tomorrow),
  };
}

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);
const cleanDays = (days: number[] | undefined) =>
  [...new Set((days ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);

/**
 * Show a schedule in the builder. Fields the schedule does not use keep the
 * values of `base`, so switching frequency afterwards still starts somewhere
 * sensible.
 */
export function builderFromSchedule(schedule: Schedule, base: BuilderState, timeZone: string): BuilderState {
  const time = parseTime(schedule.time);
  const next: BuilderState = { ...base, time: time ? `${pad(time[0])}:${pad(time[1])}` : base.time };

  switch (schedule.kind) {
    case 'daily':
      return { ...next, frequency: 'daily' };
    case 'weekly': {
      const days = cleanDays(schedule.days);
      if (days.length === 7) return { ...next, frequency: 'daily' };
      if (sameDays(days, WEEKDAYS)) return { ...next, frequency: 'weekdays' };
      return { ...next, frequency: 'weekly', days: days.length ? days : base.days };
    }
    case 'monthly': {
      const day = schedule.day_of_month;
      const valid = typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 31;
      return { ...next, frequency: 'monthly', dayOfMonth: valid ? day : base.dayOfMonth };
    }
    case 'interval': {
      const minutes = schedule.every_minutes && schedule.every_minutes > 0 ? Math.round(schedule.every_minutes) : 60;
      return minutes % 60 === 0
        ? { ...next, frequency: 'interval', every: minutes / 60, unit: 'hours' }
        : { ...next, frequency: 'interval', every: minutes, unit: 'minutes' };
    }
    case 'once': {
      const instant = onceInstant(schedule.at, timeZone);
      if (!instant) return { ...next, frequency: 'once' };
      const clock = wallClock(instant, timeZone);
      return { ...next, frequency: 'once', date: dateText(clock), time: timeText(clock) };
    }
    default:
      return next;
  }
}

/** What is wrong with the builder as it stands; empty when it can be saved. */
export function builderProblems(state: BuilderState, now: Date, timeZone: string): ScheduleProblem[] {
  const problems: ScheduleProblem[] = [];
  const needsTime = state.frequency !== 'interval';
  const time = parseTime(state.time);
  if (needsTime && !time) problems.push('time');

  if (state.frequency === 'weekly' && cleanDays(state.days).length === 0) problems.push('days');

  if (
    state.frequency === 'monthly' &&
    !(Number.isInteger(state.dayOfMonth) && state.dayOfMonth >= 1 && state.dayOfMonth <= 31)
  ) {
    problems.push('dayOfMonth');
  }

  if (state.frequency === 'interval') {
    const minutes = state.every * (state.unit === 'hours' ? 60 : 1);
    if (!Number.isInteger(state.every) || state.every < 1 || minutes > MAX_INTERVAL_MINUTES) problems.push('interval');
  }

  if (state.frequency === 'once') {
    const date = parseDate(state.date);
    if (!date) problems.push('date');
    else if (time) {
      const instant = zonedInstant({ ...date, hour: time[0], minute: time[1] }, timeZone);
      if (instant.getTime() <= now.getTime()) problems.push('past');
    }
  }
  return problems;
}

/**
 * The schedule the builder describes, or `null` while something is missing
 * (see `builderProblems`; a date in the past still builds, so it can be shown).
 */
export function scheduleFromBuilder(state: BuilderState): Schedule | null {
  const time = parseTime(state.time);
  const hhmm = time ? `${pad(time[0])}:${pad(time[1])}` : null;

  switch (state.frequency) {
    case 'daily':
      return hhmm ? { kind: 'daily', time: hhmm } : null;
    case 'weekdays':
      return hhmm ? { kind: 'weekly', time: hhmm, days: [...WEEKDAYS] } : null;
    case 'weekly': {
      const days = cleanDays(state.days);
      return hhmm && days.length ? { kind: 'weekly', time: hhmm, days } : null;
    }
    case 'monthly':
      return hhmm && Number.isInteger(state.dayOfMonth) && state.dayOfMonth >= 1 && state.dayOfMonth <= 31
        ? { kind: 'monthly', time: hhmm, day_of_month: state.dayOfMonth }
        : null;
    case 'interval': {
      const minutes = state.every * (state.unit === 'hours' ? 60 : 1);
      return Number.isInteger(state.every) && state.every >= 1 && minutes <= MAX_INTERVAL_MINUTES
        ? { kind: 'interval', every_minutes: minutes }
        : null;
    }
    case 'once':
      // No offset: the API reads it in the time zone sent alongside.
      return hhmm && parseDate(state.date) ? { kind: 'once', at: `${state.date.trim()}T${hhmm}` } : null;
    default:
      return null;
  }
}

/** Add or remove a weekday, keeping the list sorted. */
export function toggleDay(days: number[], day: number): number[] {
  return days.includes(day) ? days.filter((d) => d !== day) : cleanDays([...days, day]);
}

/* ── Schedule -> words ────────────────────────────────────── */

function joinList(items: string[], t: Translate): string {
  if (items.length <= 1) return items.join('');
  return t('automations.when.list', { items: items.slice(0, -1).join(', '), last: items[items.length - 1] });
}

/** "at 09:00" — Spanish says "a la 01:30" but "a las 09:00". */
function atTime(time: string, t: Translate): string {
  return t(time.startsWith('01:') ? 'automations.when.atOne' : 'automations.when.at', { time });
}

/**
 * Say a schedule as a person would: "Every Friday at 09:00". `null` (a
 * schedule made elsewhere that the builder cannot express) reads as custom.
 */
export function describeSchedule(schedule: Schedule | null | undefined, t: Translate, timeZone: string): string {
  if (!schedule) return t('automations.when.custom');
  const time = parseTime(schedule.time);
  const at = atTime(time ? `${pad(time[0])}:${pad(time[1])}` : '00:00', t);

  switch (schedule.kind) {
    case 'daily':
      return t('automations.when.daily', { at });
    case 'weekly': {
      const days = cleanDays(schedule.days);
      if (days.length === 7) return t('automations.when.daily', { at });
      if (sameDays(days, WEEKDAYS)) return t('automations.when.weekdays', { at });
      if (days.length === 0) return t('automations.when.custom');
      return t('automations.when.weekly', { days: joinList(days.map((d) => t(`automations.day.${d}`)), t), at });
    }
    case 'monthly': {
      const day = schedule.day_of_month ?? 1;
      if (day >= 31) return t('automations.when.monthlyLast', { at });
      return t(day > 28 ? 'automations.when.monthlyShort' : 'automations.when.monthly', { day, at });
    }
    case 'interval': {
      const minutes = schedule.every_minutes ?? 1;
      if (minutes % 60 === 0) {
        const hours = minutes / 60;
        return hours === 1 ? t('automations.when.everyHour') : t('automations.when.everyHours', { n: hours });
      }
      return minutes === 1 ? t('automations.when.everyMinute') : t('automations.when.everyMinutes', { n: minutes });
    }
    case 'once': {
      const instant = onceInstant(schedule.at, timeZone);
      if (!instant) return t('automations.when.custom');
      const clock = wallClock(instant, timeZone);
      return t('automations.when.once', {
        day: clock.day,
        month: t(`automations.month.${clock.month}`),
        year: clock.year,
        at: atTime(timeText(clock), t),
      });
    }
    default:
      return t('automations.when.custom');
  }
}

/* ── Next runs ────────────────────────────────────────────── */

/**
 * The next few moments a schedule fires after `now`, in the given zone.
 *
 * It mirrors the API's rules: a monthly day the month does not have falls on
 * its last day. For "every N minutes" the first run is counted from now, which
 * is what happens when the automation is saved.
 */
export function nextRuns(schedule: Schedule | null | undefined, now: Date, timeZone: string, count = 3): Date[] {
  if (!schedule || count < 1) return [];

  if (schedule.kind === 'once') {
    const instant = onceInstant(schedule.at, timeZone);
    return instant && instant.getTime() > now.getTime() ? [instant] : [];
  }

  if (schedule.kind === 'interval') {
    const minutes = schedule.every_minutes ?? 0;
    if (!(minutes >= 1)) return [];
    return Array.from({ length: count }, (_, i) => new Date(now.getTime() + (i + 1) * minutes * 60_000));
  }

  const time = parseTime(schedule.time);
  if (!time) return [];
  const days = cleanDays(schedule.days);
  if (schedule.kind === 'weekly' && days.length === 0) return [];
  const wantedDay = schedule.day_of_month ?? 1;

  const runs: Date[] = [];
  const today = wallClock(now, timeZone);
  // Walk the calendar day by day; noon UTC keeps the date arithmetic clear of clock changes.
  const cursor = new Date(Date.UTC(today.year, today.month - 1, today.day, 12));
  for (let i = 0; i < 800 && runs.length < count; i++, cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const [year, month, day] = [cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate()];
    if (schedule.kind === 'weekly' && !days.includes(weekdayOf(year, month, day))) continue;
    if (schedule.kind === 'monthly' && day !== Math.min(wantedDay, daysInMonth(year, month))) continue;
    const instant = zonedInstant({ year, month, day, hour: time[0], minute: time[1] }, timeZone);
    if (instant.getTime() > now.getTime()) runs.push(instant);
  }
  return runs;
}
