import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import type { AutomationTemplate } from '@/lib/types';
import { AutomationCard } from '../AutomationCard';
import type { AutomationRun, AutomationTask } from '../client';
import { ScheduleBuilder } from '../ScheduleBuilder';
import { defaultBuilder } from '../schedule';
import { TemplateGallery } from '../TemplateGallery';

/** Markup only: no browser here, so these check what a screen says, not clicks. */
function render(node: ReactNode, language: 'en' | 'es' = 'en'): string {
  vi.stubGlobal('navigator', { language });
  vi.stubGlobal('localStorage', { getItem: () => language, setItem: () => {} });
  return renderToStaticMarkup(
    <MemoryRouter>
      <LanguageProvider>{node}</LanguageProvider>
    </MemoryRouter>,
  );
}

const NOW = new Date('2026-12-13T09:00:00Z');
const noop = () => {};

const task = (patch: Partial<AutomationTask> = {}): AutomationTask => ({
  id: 't1',
  name: 'Weekly review',
  prompt: 'Review what we worked on this week.',
  trigger_type: 'cron',
  trigger_args: { day_of_week: '4', hour: 17, minute: 0 },
  enabled: true,
  created_at: null,
  updated_at: null,
  last_run_at: null,
  next_run_at: '2026-12-18T16:00:00Z',
  next_run: '2026-12-18T16:00:00Z',
  schedule: { kind: 'weekly', time: '17:00', days: [4] },
  human: 'Every Friday at 17:00',
  timezone: 'Europe/Madrid',
  ...patch,
});

const run = (patch: Partial<AutomationRun> = {}): AutomationRun => ({
  id: 'r1',
  task_id: 't1',
  started_at: '2026-12-13T07:00:00Z',
  finished_at: '2026-12-13T07:00:12Z',
  duration_seconds: 12,
  status: 'success',
  succeeded: true,
  result: 'Three things got done.',
  result_summary: 'Three things got done. And a lot more detail.',
  error: null,
  tokens_used: 100,
  ...patch,
});

const card = (props: Partial<Parameters<typeof AutomationCard>[0]> = {}, language: 'en' | 'es' = 'en') =>
  render(
    <AutomationCard task={task()} runs={[]} now={NOW} onToggle={noop} onRun={noop} onEdit={noop} onDelete={noop} {...props} />,
    language,
  );

afterEach(() => vi.unstubAllGlobals());

describe('AutomationCard', () => {
  it('says what, when and what you can do — in words, never cron', () => {
    const html = card();
    expect(html).toContain('Weekly review');
    expect(html).toContain('Review what we worked on this week.');
    expect(html).toContain('Every Friday at 17:00');
    expect(html).toContain('Has not run yet');
    expect(html).toContain('Run now');
    expect(html).toContain('Edit');
    expect(html).toContain('Delete');
    expect(html).toMatch(/role="switch" aria-checked="true" aria-label="Turn off “Weekly review”"/);
    expect(html).not.toContain('day_of_week');
    expect(html).not.toMatch(/cron/i);
  });

  it('speaks Spanish', () => {
    const html = card({}, 'es');
    expect(html).toContain('Cada viernes a las 17:00');
    expect(html).toContain('Ejecutar ahora');
    expect(html).toContain('Aún no se ha ejecutado');
  });

  it('shows how the last run went and offers its history', () => {
    const html = card({ task: task({ last_run_at: '2026-12-13T07:00:00Z' }), runs: [run()] });
    expect(html).toContain('2 hours ago');
    expect(html).toContain('Worked');
    expect(html).toContain('Three things got done.');
    expect(html).toContain('History');
    expect(html).toContain('aria-expanded="false"');
  });

  it('explains a failed run in plain words', () => {
    const failed = run({ status: 'error', succeeded: false, result: null, failure_reason: 'NOVA could not reach the language model.', error: 'ConnectError' });
    const html = card({ task: task({ last_run_at: failed.started_at }), runs: [failed] });
    expect(html).toContain('Did not work');
    expect(html).toContain('NOVA could not reach the language model.');
    expect(html).not.toContain('ConnectError');
  });

  it('still shows when it last ran if the history cannot be read', () => {
    const html = card({ task: task({ last_run_at: '2026-12-12T09:00:00Z' }), runs: null });
    expect(html).toContain('yesterday');
    expect(html).not.toContain('History');
  });

  it('shows a switched-off automation as paused', () => {
    const html = card({ task: task({ enabled: false, next_run: null, next_run_at: null }) });
    expect(html).toContain('Paused while it is off');
    expect(html).toMatch(/aria-checked="false" aria-label="Turn on “Weekly review”"/);
  });

  it('falls back to the API’s wording for a schedule it cannot express', () => {
    expect(card({ task: task({ schedule: null, human: 'Custom schedule' }) })).toContain('Custom schedule');
    expect(card({ task: task({ schedule: null, human: null }) }, 'es')).toContain('Programación personalizada');
  });

  it('hides "Run now" when the API cannot do it', () => {
    expect(card({ canRun: false })).not.toContain('Run now');
  });
});

describe('TemplateGallery', () => {
  const templates: AutomationTemplate[] = [
    {
      id: 'email-summary-google',
      name: 'Daily email summary (Gmail)',
      prompt: 'Summarise the emails.',
      schedule: { kind: 'daily', time: '08:00' },
      human: 'Every day at 08:00',
      requires: 'google' as unknown as string[],
    },
    {
      id: 'weekly-review',
      name: 'Weekly review',
      prompt: 'Review the week.',
      schedule: { kind: 'weekly', time: '17:00', days: [4] },
      human: 'Every Friday at 17:00',
      requires: null as unknown as string[],
    },
  ];

  it('shows each example with its schedule in words', () => {
    const html = render(<TemplateGallery templates={templates} services={{ connected: new Set(['google']), labels: {} }} onUse={noop} />);
    expect(html).toContain('Daily email summary (Gmail)');
    expect(html).toContain('Every day at 08:00');
    expect(html).toContain('Every Friday at 17:00');
    expect(html).toContain('aria-label="Use the example “Weekly review”"');
    expect(html).not.toContain('/connections');
  });

  it('points to Connections when an example needs a service that is not connected', () => {
    const html = render(
      <TemplateGallery templates={templates} services={{ connected: new Set(), labels: { google: 'Google' } }} onUse={noop} />,
    );
    expect(html).toContain('This needs Google to be connected first.');
    expect(html.match(/href="\/connections"/g)).toHaveLength(1);
  });
});

describe('ScheduleBuilder', () => {
  const base = defaultBuilder(NOW, 'Europe/Madrid');
  const builder = (patch = {}, problems: Parameters<typeof ScheduleBuilder>[0]['problems'] = [], language: 'en' | 'es' = 'en') =>
    render(
      <ScheduleBuilder
        state={{ ...base, ...patch }}
        onChange={noop}
        problems={problems}
        timeZone="Europe/Madrid"
        zoneIsLocal
        now={NOW}
        today="2026-12-13"
      />,
      language,
    );

  it('summarises the schedule, lists the next runs and names the time zone', () => {
    const html = builder();
    expect(html).toContain('Every day at 09:00');
    expect(html).toContain('Next runs:');
    expect(html).toContain('Mon 14 Dec, 09:00');
    expect(html).toContain('Times are in your local time zone (Europe/Madrid).');
    expect(html).toContain('type="time"');
  });

  it('offers every frequency in plain words', () => {
    const html = builder();
    for (const label of ['Once', 'Every day', 'Monday to Friday', 'Every week, on the days I choose', 'Every month', 'Every few minutes or hours']) {
      expect(html).toContain(`>${label}</option>`);
    }
  });

  it('shows the day buttons for a weekly schedule, with their state', () => {
    const html = builder({ frequency: 'weekly', days: [0, 4] });
    expect(html).toContain('aria-pressed="true" aria-label="Monday"');
    expect(html).toContain('aria-pressed="false" aria-label="Tuesday"');
    expect(html).toContain('Every Monday and Friday at 09:00');
  });

  it('asks for a date only for "once", and a number instead of a time for an interval', () => {
    expect(builder({ frequency: 'once' })).toContain('type="date"');
    expect(builder()).not.toContain('type="date"');
    const interval = builder({ frequency: 'interval', every: 2, unit: 'hours' });
    expect(interval).toContain('type="number"');
    expect(interval).not.toContain('type="time"');
    expect(interval).toContain('Every 2 hours');
  });

  it('says what is missing instead of a summary', () => {
    const html = builder({ frequency: 'weekly', days: [] }, ['days']);
    expect(html).toContain('Choose when it should run.');
    expect(html).toContain('Choose at least one day.');
    expect(html).not.toContain('Next runs:');
  });

  it('speaks Spanish', () => {
    const html = builder({ frequency: 'weekdays' }, [], 'es');
    expect(html).toContain('De lunes a viernes a las 09:00');
    expect(html).toContain('Las horas están en tu zona horaria local (Europe/Madrid).');
  });
});
