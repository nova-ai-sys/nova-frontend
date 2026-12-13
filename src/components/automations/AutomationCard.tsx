import { useEffect, useId, useState } from 'react';
import { ChevronDown, History, Pencil, Play, Trash2 } from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Badge, Switch } from '@/components/ui/Feedback';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { listRuns, runOutcome, type AutomationRun, type AutomationTask } from './client';
import { formatMoment, formatRelative } from './format';
import { describeSchedule, localTimeZone } from './schedule';

export interface AutomationCardProps {
  task: AutomationTask;
  /** Latest runs, newest first; `null` when the history could not be read. */
  runs: AutomationRun[] | null;
  now: Date;
  /** A request about this automation is on its way. */
  busy?: boolean;
  /** Hide "Run now" when the API cannot do it. */
  canRun?: boolean;
  onToggle: (enabled: boolean) => void;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function OutcomeBadge({ run }: { run: AutomationRun }) {
  const { t } = useI18n();
  const outcome = runOutcome(run);
  if (outcome === null) return <Badge tone="info">{t('automations.run.running')}</Badge>;
  return outcome ? (
    <Badge tone="accent">{t('automations.run.worked')}</Badge>
  ) : (
    <Badge tone="danger">{t('automations.run.failed')}</Badge>
  );
}

/** What a run produced, or why it did not work. */
function runText(run: AutomationRun): string {
  if (runOutcome(run) === false) return run.failure_reason || run.error || '';
  return run.result || run.result_summary || '';
}

/** One automation: what, when, how the last run went, and what you can do with it. */
export function AutomationCard({ task, runs, now, busy, canRun = true, onToggle, onRun, onEdit, onDelete }: AutomationCardProps) {
  const { t, lang } = useI18n();
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyId = useId();

  const zone = task.timezone || localTimeZone();
  const when = task.schedule ? describeSchedule(task.schedule, t, zone) : task.human || t('automations.when.custom');
  const nextRun = task.next_run ?? task.next_run_at;
  const lastRun = runs?.[0] ?? null;
  const lastText = lastRun ? runText(lastRun) : '';

  return (
    <Card className={cn('p-4 sm:p-5', !task.enabled && 'bg-muted')}>
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 break-words text-[15px] font-semibold text-fg">{task.name}</h2>
        <span className="flex shrink-0 items-center gap-2 text-sm text-fg-muted">
          <span aria-hidden>{t(task.enabled ? 'automations.card.on' : 'automations.card.off')}</span>
          <Switch
            checked={task.enabled}
            onChange={onToggle}
            disabled={busy}
            label={t(task.enabled ? 'automations.card.turnOff' : 'automations.card.turnOn', { name: task.name })}
          />
        </span>
      </div>

      <p className="mt-1.5 line-clamp-3 whitespace-pre-line break-words text-sm text-fg-muted">{task.prompt}</p>

      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-fg-subtle">{t('automations.card.when')}</dt>
        <dd className="text-fg">{when}</dd>

        <dt className="text-fg-subtle">{t('automations.card.next')}</dt>
        <dd className="text-fg">
          {!task.enabled
            ? t('automations.card.paused')
            : nextRun
              ? formatMoment(nextRun, lang)
              : t('automations.card.noNext')}
        </dd>

        <dt className="text-fg-subtle">{t('automations.card.last')}</dt>
        <dd className="min-w-0 text-fg">
          {task.last_run_at || lastRun ? (
            <>
              <span className="flex flex-wrap items-center gap-2">
                <span title={formatMoment(lastRun?.started_at ?? task.last_run_at, lang)}>
                  {formatRelative(lastRun?.started_at ?? task.last_run_at, now, lang)}
                </span>
                {lastRun && <OutcomeBadge run={lastRun} />}
              </span>
              {lastText && <span className="mt-1 line-clamp-2 block break-words text-fg-muted">{lastText}</span>}
            </>
          ) : (
            <span className="text-fg-muted">{t('automations.card.never')}</span>
          )}
        </dd>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {canRun && (
          <Button variant="secondary" size="sm" onClick={onRun} disabled={busy}>
            <Play className="h-3.5 w-3.5" aria-hidden /> {t('automations.card.run')}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" aria-hidden /> {t('common.edit')}
        </Button>
        {runs && runs.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={historyOpen}
            aria-controls={historyId}
            onClick={() => setHistoryOpen((open) => !open)}
          >
            <History className="h-3.5 w-3.5" aria-hidden /> {t('automations.card.history')}
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', historyOpen && 'rotate-180')} aria-hidden />
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onDelete} disabled={busy} className="ml-auto hover:text-danger-text">
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> {t('common.delete')}
        </Button>
      </div>

      {historyOpen && runs && runs.length > 0 && (
        <ol id={historyId} aria-label={t('automations.history.label', { name: task.name })} className="mt-4 divide-y divide-line border-t border-line">
          {runs.map((run) => {
            const text = runText(run);
            return (
              <li key={run.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-fg">{formatMoment(run.started_at, lang)}</span>
                  <OutcomeBadge run={run} />
                  {typeof run.duration_seconds === 'number' && (
                    <span className="text-xs text-fg-subtle">
                      {t('automations.history.took', { n: Math.max(1, Math.round(run.duration_seconds)) })}
                    </span>
                  )}
                </div>
                {text && <p className="mt-1 whitespace-pre-line break-words text-fg-muted">{text}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/** The card with its run history loaded (one request, and again after each run). */
export function AutomationCardWithRuns(props: Omit<AutomationCardProps, 'runs'> & { reloadKey?: number }) {
  const { lang } = useI18n();
  const { task, reloadKey } = props;
  const [loaded, setLoaded] = useState<{ id: string; runs: AutomationRun[] | null } | null>(null);

  useEffect(() => {
    let live = true;
    listRuns(task.id, lang).then(
      (runs) => live && setLoaded({ id: task.id, runs }),
      () => live && setLoaded({ id: task.id, runs: null }),
    );
    return () => {
      live = false;
    };
  }, [task.id, task.last_run_at, lang, reloadKey]);

  return <AutomationCard {...props} runs={loaded?.id === task.id ? loaded.runs : null} />;
}
