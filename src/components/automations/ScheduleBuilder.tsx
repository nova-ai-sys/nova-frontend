import { CalendarClock } from 'lucide-react';
import { Field, Input, Select } from '@/components/ui/Field';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatMoment } from './format';
import {
  ALL_DAYS,
  FREQUENCIES,
  describeSchedule,
  nextRuns,
  scheduleFromBuilder,
  toggleDay,
  type BuilderState,
  type Frequency,
  type IntervalUnit,
  type ScheduleProblem,
} from './schedule';

interface ScheduleBuilderProps {
  state: BuilderState;
  onChange: (patch: Partial<BuilderState>) => void;
  /** Problems to show; pass an empty list until the user has tried to save. */
  problems: ScheduleProblem[];
  /** The zone the times are in, and whether it is the browser's own. */
  timeZone: string;
  zoneIsLocal: boolean;
  /** The moment "next runs" are counted from. */
  now: Date;
  /** The earliest date "once" accepts, "YYYY-MM-DD". */
  today: string;
}

/** "When?" without cron: how often, at what time, on which days. */
export function ScheduleBuilder({ state, onChange, problems, timeZone, zoneIsLocal, now, today }: ScheduleBuilderProps) {
  const { t, lang } = useI18n();
  const has = (problem: ScheduleProblem) => problems.includes(problem);
  const { frequency } = state;

  const schedule = scheduleFromBuilder(state);
  const upcoming = nextRuns(schedule, now, timeZone, 3);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('automations.form.frequency')}>
          {(ids) => (
            <Select {...ids} value={frequency} onChange={(e) => onChange({ frequency: e.target.value as Frequency })}>
              {FREQUENCIES.map((value) => (
                <option key={value} value={value}>
                  {t(`automations.frequency.${value}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {frequency === 'once' && (
          <Field
            label={t('automations.form.date')}
            error={has('date') ? t('automations.problem.date') : has('past') ? t('automations.problem.past') : undefined}
          >
            {(ids) => (
              <Input {...ids} type="date" min={today} value={state.date} onChange={(e) => onChange({ date: e.target.value })} />
            )}
          </Field>
        )}

        {frequency === 'monthly' && (
          <Field
            label={t('automations.form.dayOfMonth')}
            hint={state.dayOfMonth === 29 || state.dayOfMonth === 30 ? t('automations.form.shortMonths') : undefined}
            error={has('dayOfMonth') ? t('automations.problem.dayOfMonth') : undefined}
          >
            {(ids) => (
              <Select {...ids} value={state.dayOfMonth} onChange={(e) => onChange({ dayOfMonth: Number(e.target.value) })}>
                {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    {t('automations.form.dayN', { n: day })}
                  </option>
                ))}
                <option value={31}>{t('automations.form.lastDay')}</option>
              </Select>
            )}
          </Field>
        )}

        {frequency === 'interval' && (
          <Field label={t('automations.form.every')} error={has('interval') ? t('automations.problem.interval') : undefined}>
            {(ids) => (
              <div className="flex gap-2">
                <Input
                  {...ids}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  className="w-24"
                  value={state.every > 0 ? state.every : ''}
                  onChange={(e) => onChange({ every: e.target.value === '' ? 0 : Number(e.target.value) })}
                />
                <Select
                  aria-label={t('automations.form.unit')}
                  value={state.unit}
                  onChange={(e) => onChange({ unit: e.target.value as IntervalUnit })}
                >
                  <option value="minutes">{t('automations.unit.minutes')}</option>
                  <option value="hours">{t('automations.unit.hours')}</option>
                </Select>
              </div>
            )}
          </Field>
        )}

        {frequency !== 'interval' && (
          <Field label={t('automations.form.time')} error={has('time') ? t('automations.problem.time') : undefined}>
            {(ids) => <Input {...ids} type="time" value={state.time} onChange={(e) => onChange({ time: e.target.value })} />}
          </Field>
        )}
      </div>

      {frequency === 'weekly' && (
        <fieldset>
          <legend className="text-sm font-medium text-fg">{t('automations.form.days')}</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ALL_DAYS.map((day) => {
              const chosen = state.days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={chosen}
                  aria-label={t(`automations.day.${day}`)}
                  onClick={() => onChange({ days: toggleDay(state.days, day) })}
                  className={cn(
                    'h-9 min-w-11 cursor-pointer rounded-lg border px-2.5 text-sm font-medium transition-colors',
                    chosen
                      ? 'border-accent-line bg-accent-soft text-accent-text'
                      : 'border-line bg-surface text-fg-muted hover:bg-muted hover:text-fg',
                  )}
                >
                  {t(`automations.dayShort.${day}`)}
                </button>
              );
            })}
          </div>
          {has('days') && (
            <p role="alert" className="mt-1.5 text-xs text-danger-text">
              {t('automations.problem.days')}
            </p>
          )}
        </fieldset>
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-line bg-muted px-3.5 py-3 text-sm" aria-live="polite">
        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-fg">
            {schedule ? describeSchedule(schedule, t, timeZone) : t('automations.form.summaryIncomplete')}
          </p>
          {upcoming.length > 0 && (
            <p className="mt-1 text-fg-muted">
              {t(upcoming.length === 1 ? 'automations.form.nextOne' : 'automations.form.nextMany')}{' '}
              {upcoming.map((run) => formatMoment(run, lang, timeZone, now)).join(' · ')}
            </p>
          )}
          <p className="mt-1 text-xs text-fg-subtle">
            {t(zoneIsLocal ? 'automations.form.zoneLocal' : 'automations.form.zoneOther', { zone: timeZone.replace(/_/g, ' ') })}
          </p>
        </div>
      </div>
    </div>
  );
}
