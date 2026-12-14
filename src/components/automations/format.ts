import type { Lang } from '@/lib/i18n';

/** Dates and times as this screen shows them. */

const LOCALE: Record<Lang, string> = { en: 'en-GB', es: 'es-ES' };

function valid(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Mon 14 Dec, 09:00" in the given zone (the browser's when none is given). */
export function formatMoment(
  moment: Date | string | null | undefined,
  lang: Lang,
  timeZone?: string,
  now: Date = new Date(),
): string {
  const date = typeof moment === 'string' || moment == null ? valid(moment) : moment;
  if (!date) return '';
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  };
  try {
    return new Intl.DateTimeFormat(LOCALE[lang], { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(LOCALE[lang], options).format(date);
  }
}

const STEPS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['minute', 60_000],
  ['hour', 3_600_000],
  ['day', 86_400_000],
];

/** "5 minutes ago", "yesterday", "in 2 hours"; a date once it is more than a week away. */
export function formatRelative(iso: string | null | undefined, now: Date, lang: Lang): string {
  const date = valid(iso);
  if (!date) return '';
  const diff = date.getTime() - now.getTime();
  const distance = Math.abs(diff);
  if (distance >= 7 * 86_400_000) return formatMoment(date, lang, undefined, now);
  const relative = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto' });
  if (distance < 60_000) return relative.format(0, 'minute');
  let [unit, size] = STEPS[0];
  for (const step of STEPS) if (distance >= step[1]) [unit, size] = step;
  return relative.format(Math.trunc(diff / size), unit);
}
