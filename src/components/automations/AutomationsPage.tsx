import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Lightbulb, Plus } from 'lucide-react';
import { Page, Section } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { deleteScheduledTask, getAutomationTemplates, getConnections, isUnavailable } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { AutomationTemplate } from '@/lib/types';
import { AutomationCardWithRuns } from './AutomationCard';
import { AutomationDialog } from './AutomationDialog';
import {
  listAutomations,
  missingServices,
  runAutomationNow,
  runFailure,
  setAutomationEnabled,
  type AutomationTask,
  type ServiceInfo,
} from './client';
import { TemplateGallery } from './TemplateGallery';

type LoadState = 'loading' | 'ready' | 'offline' | 'error';

interface Editor {
  /** A new number for each opening, so the form starts afresh. */
  seed: number;
  task?: AutomationTask;
  template?: AutomationTemplate;
}

const NO_SERVICES: ServiceInfo = { connected: null, labels: {} };

/**
 * Routines (internally automations): things NOVA does on its own, on a
 * schedule. Route: `/routines` (`/automations` redirects); `?task=<id>` brings
 * one routine into view.
 *
 * The user never sees cron. Schedules are built in `ScheduleBuilder` (logic in
 * `schedule.ts`), or read from a sentence through `parseAutomation`; examples
 * come from `getAutomationTemplates`. Strings are in `lib/locales/automations.ts`.
 */
export function AutomationsPage() {
  const { t, lang } = useI18n();
  const { toast } = useToast();

  const [tasks, setTasks] = useState<AutomationTask[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [templates, setTemplates] = useState<AutomationTemplate[]>([]);
  const [services, setServices] = useState<ServiceInfo>(NO_SERVICES);
  const [now, setNow] = useState(() => new Date());
  const [reloadKey, setReloadKey] = useState(0);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [deleting, setDeleting] = useState<AutomationTask | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [canRun, setCanRun] = useState(true);

  // Arriving from the inbox's "Go to routine": bring that one into view.
  const [searchParams] = useSearchParams();
  const focusTask = searchParams.get('task');
  useEffect(() => {
    if (!focusTask || loadState !== 'ready') return;
    document.getElementById(`routine-${focusTask}`)?.scrollIntoView({ block: 'center' });
  }, [focusTask, loadState]);

  const refresh = useCallback(async () => {
    try {
      const list = await listAutomations(lang);
      setTasks(list);
      setLoadState('ready');
      setNow(new Date());
      setReloadKey((key) => key + 1);
    } catch (err) {
      setLoadState(isUnavailable(err) ? 'offline' : 'error');
    }
  }, [lang]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Examples and connections are extras: without them the page still works.
  useEffect(() => {
    let live = true;
    getAutomationTemplates(lang).then(
      (list) => live && setTemplates(Array.isArray(list) ? list : []),
      () => live && setTemplates([]),
    );
    return () => {
      live = false;
    };
  }, [lang]);

  useEffect(() => {
    let live = true;
    getConnections().then(
      ({ connections }) => {
        if (!live) return;
        setServices({
          connected: new Set(connections.filter((c) => c.connected).map((c) => c.provider)),
          labels: Object.fromEntries(connections.map((c) => [c.provider, c.label])),
        });
      },
      () => live && setServices(NO_SERVICES),
    );
    return () => {
      live = false;
    };
  }, []);

  const retry = () => {
    setLoadState('loading');
    void refresh();
  };

  const openEditor = (target: Pick<Editor, 'task' | 'template'>) => {
    setExamplesOpen(false);
    setEditor((current) => ({ seed: (current?.seed ?? 0) + 1, ...target }));
    setEditorOpen(true);
  };

  const replaceTask = (task: AutomationTask) =>
    setTasks((list) => (list.some((item) => item.id === task.id) ? list.map((item) => (item.id === task.id ? task : item)) : [task, ...list]));

  const withBusy = async (id: string, work: () => Promise<void>) => {
    setBusy((map) => ({ ...map, [id]: true }));
    try {
      await work();
    } finally {
      setBusy((map) => ({ ...map, [id]: false }));
    }
  };

  const toggle = (task: AutomationTask, enabled: boolean) =>
    withBusy(task.id, async () => {
      replaceTask({ ...task, enabled });
      try {
        replaceTask(await setAutomationEnabled(task.id, enabled, lang));
      } catch (err) {
        replaceTask(task);
        toast(t(isUnavailable(err) ? 'automations.error.offline' : 'automations.error.toggle'), 'error');
      }
    });

  const run = (task: AutomationTask) =>
    withBusy(task.id, async () => {
      try {
        await runAutomationNow(task.id);
        toast(t('automations.run.started', { name: task.name }), 'success');
        await refresh();
      } catch (err) {
        const why = runFailure(err);
        if (why === 'unsupported') {
          // This version of NOVA cannot run on demand: stop offering it.
          setCanRun(false);
          toast(t('automations.run.unavailable'), 'info');
        } else if (why === 'running') {
          toast(t('automations.run.already', { name: task.name }), 'info');
        } else if (why === 'gone') {
          toast(t('automations.run.gone'), 'error');
          await refresh();
        } else {
          toast(t(why === 'offline' ? 'automations.error.offline' : 'automations.run.error'), 'error');
        }
      }
    });

  const confirmDelete = () => {
    const task = deleting;
    if (!task) return;
    void withBusy(task.id, async () => {
      try {
        await deleteScheduledTask(task.id);
        setTasks((list) => list.filter((item) => item.id !== task.id));
        setDeleting(null);
        toast(t('automations.delete.done', { name: task.name }), 'success');
      } catch (err) {
        toast(t(isUnavailable(err) ? 'automations.error.offline' : 'automations.delete.error'), 'error');
      }
    });
  };

  const onSaved = (task: AutomationTask, created: boolean) => {
    replaceTask(task);
    setEditorOpen(false);
    toast(t(created ? 'automations.form.created' : 'automations.form.saved', { name: task.name }), 'success');
    void refresh();
  };

  const ready = loadState === 'ready';
  const hasTemplates = templates.length > 0;
  const gallery = <TemplateGallery templates={templates} services={services} onUse={(template) => openEditor({ template })} />;

  return (
    <Page
      title={t('automations.title')}
      description={t('automations.subtitle')}
      width="narrow"
      actions={
        ready && (
          <>
            {hasTemplates && tasks.length > 0 && (
              <Button variant="secondary" onClick={() => setExamplesOpen(true)}>
                <Lightbulb className="h-4 w-4" aria-hidden /> {t('automations.templates.open')}
              </Button>
            )}
            <Button onClick={() => openEditor({})}>
              <Plus className="h-4 w-4" aria-hidden /> {t('automations.new')}
            </Button>
          </>
        )
      }
    >
      {loadState === 'loading' && (
        <div className="flex justify-center py-16">
          <Spinner label={t('common.loading')} />
        </div>
      )}

      {(loadState === 'offline' || loadState === 'error') && (
        <Notice
          tone={loadState === 'offline' ? 'warning' : 'danger'}
          action={
            <Button variant="secondary" size="sm" onClick={retry}>
              {t('common.retry')}
            </Button>
          }
        >
          <p className="font-medium">{t(loadState === 'offline' ? 'automations.error.offlineTitle' : 'automations.error.loadTitle')}</p>
          <p className="mt-0.5">{t(loadState === 'offline' ? 'automations.error.offline' : 'automations.error.load')}</p>
        </Notice>
      )}

      {ready && tasks.length === 0 && (
        <>
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title={t('automations.empty.title')}
            action={
              <Button onClick={() => openEditor({})}>
                <Plus className="h-4 w-4" aria-hidden /> {t('automations.new')}
              </Button>
            }
          >
            {t('automations.empty.body')}
          </EmptyState>
          {hasTemplates && (
            <Section title={t('automations.templates.title')} description={t('automations.templates.body')}>
              {gallery}
            </Section>
          )}
        </>
      )}

      {ready && tasks.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label={t('automations.title')}>
          {tasks.map((task) => (
            <li
              key={task.id}
              id={`routine-${task.id}`}
              className={cn('scroll-mt-4 rounded-2xl', task.id === focusTask && 'ring-2 ring-accent')}
            >
              <AutomationCardWithRuns
                task={task}
                now={now}
                reloadKey={reloadKey}
                busy={busy[task.id]}
                canRun={canRun}
                onToggle={(enabled) => void toggle(task, enabled)}
                onRun={() => void run(task)}
                onEdit={() => openEditor({ task })}
                onDelete={() => setDeleting(task)}
              />
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={examplesOpen}
        onClose={() => setExamplesOpen(false)}
        title={t('automations.templates.title')}
        description={t('automations.templates.body')}
        maxWidthClassName="max-w-2xl"
      >
        {gallery}
      </Modal>

      {editor && (
        <AutomationDialog
          key={editor.seed}
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          task={editor.task}
          template={editor.template}
          missingServices={editor.template ? missingServices(editor.template, services) : []}
          onSaved={onSaved}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title={t('automations.delete.title')}
        confirmLabel={t('automations.delete.confirm')}
        danger
        busy={deleting ? busy[deleting.id] : false}
      >
        <p>{t('automations.delete.body', { name: deleting?.name ?? '' })}</p>
      </ConfirmDialog>
    </Page>
  );
}
