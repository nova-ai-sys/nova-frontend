import { useState } from 'react';
import { FileText, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BrainGraphNode, BrainSearchResult, NoteType } from '@/lib/types';
import { TYPE_COLOUR_VAR, knownType } from './notes';

/** The coloured dot that stands for a type of note. */
export function TypeDot({ type, className }: { type: NoteType; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)}
      style={{ backgroundColor: `var(${TYPE_COLOUR_VAR[type]})` }}
    />
  );
}

interface TypeLegendProps {
  counts: { type: NoteType; count: number }[];
  hidden: ReadonlySet<NoteType>;
  onToggle: (type: NoteType) => void;
  onShowAll: () => void;
}

/** What each colour means — and, pressed, which types of note are shown. */
export function TypeLegend({ counts, hidden, onToggle, onShowAll }: TypeLegendProps) {
  const { t } = useI18n();
  if (counts.length === 0) return null;
  return (
    <div role="group" aria-label={t('brain.legend.label')} className="flex flex-wrap items-center gap-1.5">
      {counts.map(({ type, count }) => {
        const shown = !hidden.has(type);
        return (
          <button
            key={type}
            type="button"
            aria-pressed={shown}
            onClick={() => onToggle(type)}
            title={shown ? t('brain.legend.hide') : t('brain.legend.show')}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors',
              shown
                ? 'border-line bg-surface text-fg hover:bg-muted'
                : 'border-dashed border-line bg-transparent text-fg-subtle line-through hover:text-fg',
            )}
          >
            <TypeDot type={type} className={cn('h-2 w-2', !shown && 'opacity-40')} />
            {t(`brain.type.${type}`)}
            <span className="tabular-nums text-fg-subtle">{count}</span>
          </button>
        );
      })}
      {hidden.size > 0 && (
        <Button variant="ghost" size="sm" className="h-7" onClick={onShowAll}>
          {t('brain.legend.showAll')}
        </Button>
      )}
    </div>
  );
}

interface NoteRowProps {
  path: string;
  title: string;
  type?: NoteType;
  snippet?: string;
  current: boolean;
  onOpen: (path: string) => void;
}

function NoteRow({ path, title, type, snippet, current, onOpen }: NoteRowProps) {
  const { t } = useI18n();
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(path)}
        aria-current={current ? 'true' : undefined}
        className={cn(
          'flex w-full cursor-pointer items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted',
          current && 'bg-accent-soft',
        )}
      >
        {type ? (
          <TypeDot type={type} className="mt-1.5" />
        ) : (
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 break-words text-sm font-medium text-fg">{title}</span>
            {type && <span className="text-xs text-fg-subtle">{t(`brain.typeOne.${type}`)}</span>}
          </span>
          <span className="block break-all font-mono text-xs text-fg-subtle">{path}</span>
          {snippet && <span className="mt-1 line-clamp-3 block break-words text-sm text-fg-muted">{snippet}</span>}
        </span>
      </button>
    </li>
  );
}

const PAGE = 200;

interface NoteListProps {
  /** Already filtered and sorted. */
  notes: BrainGraphNode[];
  selected: string | null;
  onOpen: (path: string) => void;
}

/** The notes as a plain list: the keyboard and screen-reader way into the brain. */
export function NoteList({ notes, selected, onOpen }: NoteListProps) {
  const { t } = useI18n();
  const [limit, setLimit] = useState(PAGE);
  const shown = notes.slice(0, limit);
  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <ul aria-label={t('brain.list.label')} className="divide-y divide-line">
        {shown.map((note) => (
          <NoteRow
            key={note.id}
            path={note.id}
            title={note.title}
            type={knownType(note.type)}
            current={note.id === selected}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {notes.length > limit && (
        <div className="flex justify-center border-t border-line p-3">
          <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
            {t('brain.list.more', { n: notes.length - limit })}
          </Button>
        </div>
      )}
    </div>
  );
}

interface SearchResultsProps {
  query: string;
  /** Matches inside the notes, from the API. Undefined while they load or when they failed. */
  results: BrainSearchResult[] | undefined;
  searching: boolean;
  failed: boolean;
  /** Notes whose name matches, found without the API. */
  byName: BrainGraphNode[];
  /** The type of each known note, by path, for the coloured dot. */
  types: ReadonlyMap<string, NoteType>;
  selected: string | null;
  onOpen: (path: string) => void;
}

/** Search results: what the API found inside notes, then any other note whose name matches. */
export function SearchResults({ query, results, searching, failed, byName, types, selected, onOpen }: SearchResultsProps) {
  const { t } = useI18n();
  const found = results ?? [];
  const inResults = new Set(found.map((r) => r.path));
  const others = byName.filter((node) => !inResults.has(node.id)).slice(0, 50);
  const total = found.length + others.length;

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="flex items-center gap-2 px-4 py-2.5 text-sm text-fg-muted" role="status" aria-live="polite">
        {searching ? (
          <>
            <Spinner className="h-4 w-4" /> {t('brain.search.searching')}
          </>
        ) : total === 1 ? (
          t('brain.search.countOne')
        ) : (
          t('brain.search.count', { n: total })
        )}
      </div>
      {failed && (
        <Notice tone="warning" className="mx-4 mb-2">
          {t('brain.search.namesOnly')}
        </Notice>
      )}
      {total === 0 && !searching ? (
        <EmptyState icon={<SearchX className="h-5 w-5" />} title={t('brain.search.empty', { q: query })}>
          {t('brain.search.emptyHint')}
        </EmptyState>
      ) : (
        <ul aria-label={t('brain.search.results')} className="divide-y divide-line border-t border-line">
          {found.map((result) => (
            <NoteRow
              key={result.path}
              path={result.path}
              title={result.title}
              type={types.get(result.path)}
              snippet={result.snippet}
              current={result.path === selected}
              onOpen={onOpen}
            />
          ))}
          {others.map((node) => (
            <NoteRow
              key={node.id}
              path={node.id}
              title={node.title}
              type={knownType(node.type)}
              current={node.id === selected}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
