import { useState, useCallback, useEffect } from 'react';
import {
  Clock,
  Plus,
  Trash2,
  RefreshCw,
  Play,
  Pause,
  AlertCircle,
  CheckCircle,
  Loader2,
  ChevronDown,
  History,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useI18n } from '@/lib/i18n';
import {
  getScheduledTasks,
  createScheduledTask,
  updateScheduledTask,
  deleteScheduledTask,
  getTaskExecutionLogs,
} from '@/lib/api';
import type { ScheduledTask, TaskExecution } from '@/lib/types';

type TFn = (key: string, vars?: Record<string, string | number>) => string;

/* ── Helpers ──────────────────────────────────────────────── */

function relativeTime(iso: string | null, t: TFn): string {
  if (!iso) return '--';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return t('sched.justNow');
  if (diff < 3_600_000) return t('sched.minAgo', { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return t('sched.hourAgo', { n: Math.floor(diff / 3_600_000) });
  return t('sched.dayAgo', { n: Math.floor(diff / 86_400_000) });
}

function triggerLabel(task: ScheduledTask, t: TFn): string {
  const args = task.trigger_args as Record<string, unknown>;
  if (task.trigger_type === 'interval') {
    if (args.hours) return t('sched.everyH', { n: String(args.hours) });
    if (args.minutes) return t('sched.everyMin', { n: String(args.minutes) });
    if (args.seconds) return t('sched.everyS', { n: String(args.seconds) });
    return t('sched.interval');
  }
  // cron -- build a human-readable label
  const h = args.hour != null ? String(args.hour).padStart(2, '0') : '*';
  const m = args.minute != null ? String(args.minute).padStart(2, '0') : '00';
  const dow = args.day_of_week as string | undefined;
  if (dow) {
    const dayLabel = t(`sched.${dow}Short`);
    return `${dayLabel} ${h}:${m}`;
  }
  if (h !== '*') return t('sched.dailyAt', { time: `${h}:${m}` });
  return t('sched.cron');
}

/* ── Status badge ─────────────────────────────────────────── */

function ExecStatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { bg: string; icon: typeof CheckCircle }> = {
    success: { bg: 'bg-accent-soft text-accent-text border-accent-line', icon: CheckCircle },
    error: { bg: 'bg-danger-soft text-danger-text border-danger-line', icon: AlertCircle },
    running: { bg: 'bg-warning-soft text-warning-text border-warning-line', icon: Loader2 },
    timeout: { bg: 'bg-orange-soft text-orange-text border-orange-line', icon: AlertCircle },
  };
  const c = cfg[status] || cfg.error;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${c.bg}`}>
      <Icon className={`h-2.5 w-2.5 ${status === 'running' ? 'animate-spin' : ''}`} />
      {status}
    </span>
  );
}

/* ── Execution log viewer ─────────────────────────────────── */

function ExecutionLogs({ taskId }: { taskId: string }) {
  const { t } = useI18n();
  const [logs, setLogs] = useState<TaskExecution[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    getTaskExecutionLogs(taskId, 10)
      .then((r) => setLogs(r.executions))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [taskId]);

  if (loading) return <Loader2 className="mx-auto my-2 h-4 w-4 animate-spin text-fg-subtle" />;
  if (logs.length === 0) return <p className="py-2 text-center text-[11px] text-fg-subtle">{t('sched.noExecutions')}</p>;

  return (
    <div className="mt-1 space-y-1">
      {logs.map((log) => (
        <div key={log.id} className="rounded border border-line px-2.5 py-1.5">
          <div className="flex items-center gap-2">
            <ExecStatusBadge status={log.status} />
            <span className="text-[11px] text-fg-subtle">
              {new Date(log.started_at).toLocaleString()}
            </span>
            {log.duration_seconds != null && (
              <span className="text-[11px] text-fg-subtle">{log.duration_seconds}s</span>
            )}
          </div>
          {log.result_summary && (
            <p className="mt-1 line-clamp-2 text-[11px] text-fg-muted">{log.result_summary}</p>
          )}
          {log.error && (
            <p className="mt-1 line-clamp-2 text-[11px] text-danger-text">{log.error}</p>
          )}
        </div>
      ))}
    </div>
  );
}

/* ── Task card ────────────────────────────────────────────── */

function TaskCard({
  task,
  onToggle,
  onDelete,
}: {
  task: ScheduledTask;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const [showLogs, setShowLogs] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="rounded-lg border border-line px-3 py-2.5 hover:bg-muted/30">
      <div className="flex items-center gap-2">
        <button
          onClick={onToggle}
          className={`rounded p-1 transition-colors ${
            task.enabled
              ? 'text-accent-text hover:bg-accent-soft'
              : 'text-fg-subtle hover:bg-muted-strong'
          }`}
          title={task.enabled ? t('sched.pause') : t('sched.enable')}
        >
          {task.enabled ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-fg">{task.name}</p>
          <p className="truncate text-[11px] text-fg-subtle">{task.prompt}</p>
        </div>

        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-fg-muted">
          {triggerLabel(task, t)}
        </span>

        <button
          onClick={() => setShowLogs(!showLogs)}
          className="rounded p-1 text-fg-subtle hover:bg-muted-strong hover:text-fg-muted"
          title={t('sched.logs')}
        >
          {showLogs ? <ChevronDown className="h-3 w-3" /> : <History className="h-3 w-3" />}
        </button>

        {confirmDelete ? (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="px-1.5 text-danger-text hover:text-danger-text"
              onClick={onDelete}
            >
              {t('sched.yes')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="px-1.5"
              onClick={() => setConfirmDelete(false)}
            >
              {t('sched.no')}
            </Button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="rounded p-1 text-fg-subtle hover:bg-muted-strong hover:text-danger-text"
            title={t('sched.deleteTask')}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      <div className="mt-1 flex gap-3 text-[11px] text-fg-subtle">
        <span>{t('sched.last', { time: relativeTime(task.last_run_at, t) })}</span>
        {task.created_at && <span>{t('sched.created', { date: new Date(task.created_at).toLocaleDateString() })}</span>}
      </div>

      {showLogs && <ExecutionLogs taskId={task.id} />}
    </div>
  );
}

/* ── Shared select style ──────────────────────────────────── */

const selectClass =
  'rounded border border-line bg-muted px-2 py-1.5 text-xs text-fg outline-none focus:border-accent-line appearance-none cursor-pointer';

/* ── New task form ─────────────────────────────────────────── */

type Frequency = 'minutes' | 'hours' | 'daily' | 'weekly';

const WEEKDAY_VALUES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function buildTrigger(freq: Frequency, opts: { intervalValue: number; hour: number; minute: number; weekday: string }) {
  switch (freq) {
    case 'minutes':
      return { type: 'interval' as const, args: { minutes: opts.intervalValue } };
    case 'hours':
      return { type: 'interval' as const, args: { hours: opts.intervalValue } };
    case 'daily':
      return { type: 'cron' as const, args: { hour: opts.hour, minute: opts.minute } };
    case 'weekly':
      return { type: 'cron' as const, args: { day_of_week: opts.weekday, hour: opts.hour, minute: opts.minute } };
  }
}

function describeSchedule(
  freq: Frequency,
  opts: { intervalValue: number; hour: number; minute: number; weekday: string },
  t: TFn,
): string {
  const time = `${String(opts.hour).padStart(2, '0')}:${String(opts.minute).padStart(2, '0')}`;
  switch (freq) {
    case 'minutes':
      return t('sched.descMinutes', { n: opts.intervalValue });
    case 'hours':
      return t('sched.descHours', { n: opts.intervalValue });
    case 'daily':
      return t('sched.descDaily', { time });
    case 'weekly':
      return t('sched.descWeekly', { day: t(`sched.${opts.weekday}`), time });
  }
}

function NewTaskForm({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('daily');
  const [intervalValue, setIntervalValue] = useState(30);
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const [weekday, setWeekday] = useState('mon');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim() || !prompt.trim()) {
      setError(t('sched.nameRequired'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const trigger = buildTrigger(frequency, { intervalValue, hour, minute, weekday });
      await createScheduledTask({
        name: name.trim(),
        prompt: prompt.trim(),
        trigger_type: trigger.type,
        trigger_args: trigger.args,
      });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('sched.createError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-accent-line bg-accent-soft p-3">
      <div>
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fg-muted">
          {t('sched.name')}
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('sched.namePlaceholder')}
          className="w-full rounded border border-line bg-muted px-2.5 py-1.5 text-xs text-fg outline-none focus:border-accent-line"
        />
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fg-muted">
          {t('sched.prompt')}
        </label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('sched.promptPlaceholder')}
          rows={2}
          className="w-full resize-none rounded border border-line bg-muted px-2.5 py-1.5 text-xs text-fg outline-none focus:border-accent-line"
        />
      </div>

      {/* ── Frequency selector ─────────────────────────────── */}
      <div>
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fg-muted">
          {t('sched.run')}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {([
            { value: 'minutes', label: t('sched.freqMinutes') },
            { value: 'hours', label: t('sched.freqHours') },
            { value: 'daily', label: t('sched.freqDaily') },
            { value: 'weekly', label: t('sched.freqWeekly') },
          ] as const).map((opt) => (
            <button
              key={opt.value}
              onClick={() => setFrequency(opt.value)}
              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                frequency === opt.value
                  ? 'bg-accent-soft text-accent-text ring-1 ring-accent-line'
                  : 'text-fg-muted hover:bg-muted-strong'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Interval controls ──────────────────────────────── */}
      {(frequency === 'minutes' || frequency === 'hours') && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-fg-muted">{t('sched.every')}</span>
          <input
            type="number"
            min={1}
            max={frequency === 'minutes' ? 1440 : 168}
            value={intervalValue}
            onChange={(e) => setIntervalValue(Math.max(1, parseInt(e.target.value) || 1))}
            className="w-16 rounded border border-line bg-muted px-2 py-1.5 text-center text-xs text-fg outline-none focus:border-accent-line"
          />
          <span className="text-xs text-fg-muted">
            {frequency === 'minutes' ? t('sched.minutesUnit') : t('sched.hoursUnit')}
          </span>
        </div>
      )}

      {/* ── Day picker (weekly only) ───────────────────────── */}
      {frequency === 'weekly' && (
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fg-muted">
            {t('sched.day')}
          </label>
          <select
            value={weekday}
            onChange={(e) => setWeekday(e.target.value)}
            className={selectClass + ' w-full'}
          >
            {WEEKDAY_VALUES.map((d) => (
              <option key={d} value={d}>{t(`sched.${d}`)}</option>
            ))}
          </select>
        </div>
      )}

      {/* ── Time picker (daily / weekly) ───────────────────── */}
      {(frequency === 'daily' || frequency === 'weekly') && (
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fg-muted">
            {t('sched.at')}
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={hour}
              onChange={(e) => setHour(parseInt(e.target.value))}
              className={selectClass + ' w-16 text-center'}
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>{String(i).padStart(2, '0')}</option>
              ))}
            </select>
            <span className="text-xs font-bold text-fg-muted">:</span>
            <select
              value={minute}
              onChange={(e) => setMinute(parseInt(e.target.value))}
              className={selectClass + ' w-16 text-center'}
            >
              {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => (
                <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* ── Preview ────────────────────────────────────────── */}
      <p className="rounded bg-muted/50 px-2.5 py-1.5 text-[11px] text-accent-text">
        {describeSchedule(frequency, { intervalValue, hour, minute, weekday }, t)}
      </p>

      {error && (
        <div className="flex items-center gap-2 rounded border border-danger-line bg-danger-soft px-2.5 py-1.5">
          <AlertCircle className="h-3 w-3 shrink-0 text-danger-text" />
          <p className="text-[11px] text-danger-text">{error}</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {t('sched.cancel')}
        </Button>
        <Button variant="primary" size="sm" onClick={handleSubmit} disabled={submitting}>
          {submitting ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
          {t('sched.create')}
        </Button>
      </div>
    </div>
  );
}

/* ── Main panel ───────────────────────────────────────────── */

interface SchedulerPanelProps {
  open: boolean;
  onClose: () => void;
}

export function SchedulerPanel({ open, onClose }: SchedulerPanelProps) {
  const { t } = useI18n();
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getScheduledTasks();
      setTasks(res.tasks);
    } catch {
      /* silently fail */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      loadTasks();
      setShowForm(false);
    }
  }, [open, loadTasks]);

  const handleToggle = async (task: ScheduledTask) => {
    try {
      const updated = await updateScheduledTask(task.id, { enabled: !task.enabled });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch {
      /* ignore */
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteScheduledTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch {
      /* ignore */
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('sched.title')}>
      <div className="max-h-[60vh] space-y-4 overflow-y-auto scrollbar-thin">
        {/* Actions bar */}
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-medium text-fg-muted">
            <Clock className="h-3.5 w-3.5 text-accent-text" />
            {t('sched.tasks', { n: tasks.length })}
          </h3>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={loadTasks} disabled={loading}>
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowForm(!showForm)}
              className="gap-1"
            >
              {showForm ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <Plus className="h-3 w-3" />
              )}
              {showForm ? t('sched.hide') : t('sched.new')}
            </Button>
          </div>
        </div>

        {/* New task form */}
        {showForm && (
          <NewTaskForm
            onCreated={() => {
              setShowForm(false);
              loadTasks();
            }}
            onCancel={() => setShowForm(false)}
          />
        )}

        {/* Task list */}
        {tasks.length === 0 && !loading ? (
          <p className="py-4 text-center text-[11px] text-fg-subtle">
            {t('sched.empty')}
          </p>
        ) : (
          <div className="space-y-1.5">
            {tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onToggle={() => handleToggle(task)}
                onDelete={() => handleDelete(task.id)}
              />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
