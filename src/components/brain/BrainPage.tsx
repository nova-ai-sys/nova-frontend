import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Brain, CloudOff, List, Plus, RefreshCw, Search, Share2, X } from 'lucide-react';
import { Card, Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { Spinner } from '@/components/ui/Spinner';
import { SegmentedControl } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useLeaveGuard, type LeaveTarget } from '@/hooks/useLeaveGuard';
import * as api from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { NoteType } from '@/lib/types';
import { useWorkspace } from '@/state/workspace';
import { BrainGraphCanvas } from './BrainGraphCanvas';
import { NewNoteDialog } from './NoteDialogs';
import { NoteList, SearchResults, TypeLegend } from './NoteLists';
import { NotePanel } from './NotePanel';
import { filterNotes, knownType, typeCounts, visibleGraph } from './notes';
import { useLoad } from './useLoad';

/**
 * The brain: NOVA's memory as a graph of linked Markdown notes.
 *
 * Route: `/brain`. `?note=<path>` opens a note and `?project=<slug>` narrows
 * the brain to one project — both are plain links other screens can point at.
 * Everything for this area lives in this folder; its strings in
 * `lib/locales/brain.ts`; the layout maths in `lib/brainGraph.ts`.
 */

type View = 'graph' | 'list';

const SEARCH_DELAY_MS = 250;
const SEARCH_LIMIT = 30;

export function BrainPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const { projects } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const notePath = params.get('note');
  const project = params.get('project');

  const [view, setView] = useState<View>('graph');
  const [query, setQuery] = useState('');
  const [hidden, setHidden] = useState<ReadonlySet<NoteType>>(() => new Set());
  const [creating, setCreating] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  /** Whether the open note has unsaved text. */
  const [dirty, setDirty] = useState(false);
  const { pathname } = useLocation();
  // Leaving the note asks first: another note, another screen, the back
  // button, closing the tab. Staying on the note (another project filter) does not.
  const leavesNote = useCallback(
    (to: LeaveTarget | null) =>
      !to || to.pathname !== pathname || new URLSearchParams(to.search).get('note') !== notePath,
    [pathname, notePath],
  );
  const leaveGuard = useLeaveGuard(dirty, leavesNote);

  /* ── Data ───────────────────────────────────────────────── */

  // The whole brain is always loaded: links are followed and backlinks read
  // across projects. A project scope adds its own, narrower graph.
  const loadAll = useCallback(() => api.getBrainGraph(), []);
  const loadScoped = useCallback(() => api.getBrainGraph(project), [project]);
  const all = useLoad('all', loadAll);
  const scoped = useLoad(project ? `project:${project}` : null, loadScoped);
  const source = project ? scoped : all;
  const graph = source.data;

  const status = useLoad('status', api.getBrainStatus);

  const search = useDebounced(query.trim(), SEARCH_DELAY_MS);
  const runSearch = useCallback(
    () => api.searchBrain(search, { project, limit: SEARCH_LIMIT }),
    [search, project],
  );
  const found = useLoad(search ? `${project ?? ''}\n${search}` : null, runSearch);

  const refresh = () => {
    all.reload();
    if (project) scoped.reload();
    status.reload();
  };

  /* ── Derived ────────────────────────────────────────────── */

  const counts = useMemo(() => typeCounts(graph?.nodes ?? []), [graph]);
  const shownGraph = useMemo(() => (graph ? visibleGraph(graph, hidden) : undefined), [graph, hidden]);
  const listed = useMemo(() => filterNotes(graph?.nodes ?? [], '', hidden), [graph, hidden]);
  const byName = useMemo(() => (query.trim() ? filterNotes(graph?.nodes ?? [], query) : []), [graph, query]);
  const types = useMemo(
    () => new Map((all.data?.nodes ?? []).map((node) => [node.id, knownType(node.type)])),
    [all.data],
  );
  const allPaths = useMemo(() => (all.data?.nodes ?? []).map((node) => node.id), [all.data]);
  const realProjects = useMemo(
    () => projects.filter((p) => !p.local).map((p) => ({ slug: p.slug, name: p.name })),
    [projects],
  );

  /* ── Moving around ──────────────────────────────────────── */

  const go = useCallback(
    (path: string | null, replace = false) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (path) next.set('note', path);
          else next.delete('note');
          return next;
        },
        { replace },
      );
    },
    [setParams],
  );

  /** Open a note (or close the panel with `null`); the leave guard asks first if text would be lost. */
  const openNote = useCallback(
    (path: string | null) => {
      if (path !== notePath) go(path);
    },
    [go, notePath],
  );

  const setProject = (slug: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (slug) next.set('project', slug);
        else next.delete('project');
        return next;
      },
      { replace: true },
    );
  };

  const toggleType = (type: NoteType) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (!next.delete(type)) next.add(type);
      return next;
    });

  const reindex = async () => {
    setReindexing(true);
    try {
      const { notes } = await api.reindexBrain();
      toast(notes === 1 ? t('brain.status.reindexedOne') : t('brain.status.reindexed', { n: notes }), 'success');
      refresh();
    } catch (err) {
      toast(api.errorMessage(err, api.isUnavailable(err) ? t('brain.offline') : t('brain.status.reindexFailed')), 'error');
    } finally {
      setReindexing(false);
    }
  };

  /* ── Pieces ─────────────────────────────────────────────── */

  const searching = query.trim() !== '';
  const unavailable = !graph && !!source.error && api.isUnavailable(source.error);

  let main: React.ReactNode;
  if (searching) {
    main = (
      <SearchResults
        query={query.trim()}
        results={search === query.trim() ? found.data : undefined}
        searching={search !== query.trim() || found.loading}
        failed={!!found.error}
        byName={byName}
        types={types}
        selected={notePath}
        onOpen={openNote}
      />
    );
  } else if (!graph) {
    main = source.loading ? (
      <div className="flex h-full items-center justify-center">
        <Spinner label={t('common.loading')} />
      </div>
    ) : (
      <EmptyState
        className="h-full"
        icon={<CloudOff className="h-5 w-5" />}
        title={unavailable ? t('common.unavailable') : t('brain.loadFailed')}
        action={
          <Button variant="secondary" onClick={source.reload}>
            {t('common.retry')}
          </Button>
        }
      >
        {unavailable ? t('common.unavailableHint') : api.errorMessage(source.error, t('brain.loadFailedHint'))}
      </EmptyState>
    );
  } else if (graph.nodes.length === 0) {
    main = (
      <EmptyState
        className="h-full"
        icon={<Brain className="h-5 w-5" />}
        title={project ? t('brain.emptyProject') : t('brain.empty')}
        action={
          <Button variant="secondary" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" aria-hidden /> {t('brain.new.button')}
          </Button>
        }
      >
        {t('brain.emptyHint')}
      </EmptyState>
    );
  } else if (listed.length === 0) {
    main = (
      <EmptyState
        className="h-full"
        title={t('brain.allHidden')}
        action={
          <Button variant="secondary" onClick={() => setHidden(new Set())}>
            {t('brain.legend.showAll')}
          </Button>
        }
      />
    );
  } else if (view === 'graph' && shownGraph) {
    main = <BrainGraphCanvas graph={shownGraph} selected={notePath} onOpen={openNote} />;
  } else {
    main = <NoteList notes={listed} selected={notePath} onOpen={openNote} />;
  }

  const projectKnown = !project || realProjects.some((p) => p.slug === project);

  return (
    <Page
      title={t('brain.title')}
      description={t('brain.subtitle')}
      width="full"
      fill
      actions={
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" aria-hidden /> {t('brain.new.button')}
        </Button>
      }
      toolbar={
        // On a phone an open note takes the screen: the filters come back when it is closed.
        <div className={cn('flex-wrap items-end gap-x-4 gap-y-3', notePath ? 'hidden lg:flex' : 'flex')}>
          <Field label={t('brain.scope.label')} className="w-full sm:w-56">
            {(ids) => (
              <Select {...ids} value={project ?? ''} onChange={(e) => setProject(e.target.value)}>
                <option value="">{t('brain.scope.all')}</option>
                {realProjects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {t('brain.scope.project', { name: p.name })}
                  </option>
                ))}
                {!projectKnown && project && <option value={project}>{t('brain.scope.project', { name: project })}</option>}
              </Select>
            )}
          </Field>
          <Field label={t('brain.search.label')} className="min-w-0 flex-1 basis-56">
            {(ids) => (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-subtle" aria-hidden />
                <Input
                  {...ids}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && query) {
                      e.preventDefault();
                      setQuery('');
                    }
                  }}
                  placeholder={project ? t('brain.search.placeholderProject') : t('brain.search.placeholder')}
                  className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
                  autoComplete="off"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label={t('brain.search.clear')}
                    title={t('brain.search.clear')}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-fg-subtle hover:bg-muted hover:text-fg"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </div>
            )}
          </Field>
          <SegmentedControl
            label={t('brain.view.label')}
            value={view}
            onChange={setView}
            options={[
              { value: 'graph', label: t('brain.view.graph'), icon: <Share2 className="h-3.5 w-3.5" aria-hidden /> },
              { value: 'list', label: t('brain.view.list'), icon: <List className="h-3.5 w-3.5" aria-hidden /> },
            ]}
          />
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto px-5 pb-4 scrollbar-thin md:px-8">
        {status.data && !status.data.available && <Notice tone="warning">{t('brain.status.notAvailable')}</Notice>}

        <div className="flex min-h-[22rem] flex-1 gap-4">
          <Card className={cn('min-w-0 flex-1 flex-col overflow-hidden', notePath ? 'hidden lg:flex' : 'flex')}>
            {!searching && graph && graph.nodes.length > 0 && (
              <div className="border-b border-line px-3 py-2.5">
                <TypeLegend counts={counts} hidden={hidden} onToggle={toggleType} onShowAll={() => setHidden(new Set())} />
              </div>
            )}
            <div className="relative min-h-0 flex-1">{main}</div>
          </Card>

          {notePath && (
            <div className="min-w-0 flex-1 lg:w-[28rem] lg:flex-none xl:w-[34rem] 2xl:w-[42rem]">
              <NotePanel
                key={notePath}
                path={notePath}
                graph={all.data}
                onOpen={openNote}
                onClose={() => openNote(null)}
                onChanged={refresh}
                onRenamed={(path) => {
                  // The screen's own move, not the user leaving: no question.
                  leaveGuard.allow(() => go(path, true));
                  refresh();
                }}
                onDeleted={() => {
                  leaveGuard.allow(() => go(null, true));
                  refresh();
                }}
                onDirtyChange={setDirty}
              />
            </div>
          )}
        </div>

        <footer className="text-xs text-fg-muted">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {status.data ? (
              <>
                <span>{status.data.notes === 1 ? t('brain.status.notesOne') : t('brain.status.notes', { n: status.data.notes })}</span>
                <span className="min-w-0 break-all">
                  {t('brain.status.folder')} <code className="font-mono text-fg">{status.data.path}</code>
                </span>
              </>
            ) : status.loading ? (
              <span>{t('brain.status.loading')}</span>
            ) : (
              <span>{t('brain.status.unknown')}</span>
            )}
            <button
              type="button"
              aria-expanded={helpOpen}
              aria-controls="brain-obsidian-help"
              onClick={() => setHelpOpen((open) => !open)}
              className="cursor-pointer rounded font-medium text-accent-text underline-offset-2 hover:underline"
            >
              {t('brain.status.obsidian')}
            </button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => void reindex()} disabled={reindexing}>
              <RefreshCw className={cn('h-3.5 w-3.5', reindexing && 'animate-spin')} aria-hidden />
              {reindexing ? t('brain.status.reindexing') : t('brain.status.reindex')}
            </Button>
          </div>
          <div id="brain-obsidian-help" hidden={!helpOpen} className="mt-2 max-w-3xl rounded-xl border border-line bg-muted px-3.5 py-3 text-sm">
            <p>{t('brain.status.obsidianHelp')}</p>
            <p className="mt-1.5">{t('brain.status.reindexHelp')}</p>
          </div>
        </footer>
      </div>

      <NewNoteDialog
        open={creating}
        projects={realProjects}
        project={project}
        paths={allPaths}
        onClose={() => setCreating(false)}
        onCreated={(note) => {
          setCreating(false);
          setQuery('');
          refresh();
          openNote(note.path);
        }}
      />
      <ConfirmDialog
        open={leaveGuard.blocked}
        onClose={leaveGuard.stay}
        onConfirm={leaveGuard.proceed}
        title={t('brain.leave.title')}
        confirmLabel={t('brain.leave.confirm')}
        danger
      >
        <p>{t('brain.leave.body')}</p>
      </ConfirmDialog>
    </Page>
  );
}

/** `value`, once it has stopped changing for `delay` ms. */
function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
