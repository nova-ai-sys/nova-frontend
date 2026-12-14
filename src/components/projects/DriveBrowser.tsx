import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FileAudio,
  Folder,
  HardDrive,
  Presentation,
  Search,
  Star,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { browseDrive, listDrivePlaces, startDriveImport } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { DriveCrumb, DriveImport, DriveItem, DrivePlace } from '@/lib/types';
import { cn } from '@/lib/utils';
import { SEARCH_DELAY_MS, documentType, searchFailureReason, type FailureReason } from './documents';
import {
  MAX_IMPORT_ITEMS,
  START,
  appendPage,
  currentFolder,
  goToCrumb,
  importLabel,
  listKey,
  openFolder,
  openPlace,
  pageSelectState,
  placeName,
  selectable,
  selectionCounts,
  toggleItem,
  togglePage,
  type DriveSelection,
  type Location,
  type PageSelectState,
  FOLDER_LIMITS,
  formatDay,
} from './driveState';

interface DriveBrowserProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  /** The import began; the documents list follows it from here. */
  onStarted: (job: DriveImport) => void;
}

/**
 * Browse Google Drive -- My Drive, what was shared, starred and recent files,
 * each shared drive -- and tick files and whole folders to add to the project.
 */
export function DriveBrowser({ open, projectId, onClose, onStarted }: DriveBrowserProps) {
  const { t } = useI18n();
  const [selection, setSelection] = useState<DriveSelection>(() => new Map());
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  // Until Google answers it is assumed connected; the body says when it is not.
  const [connected, setConnected] = useState(true);
  // Each opening starts afresh: nothing ticked, at My Drive.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSelection(new Map());
      setStartError(false);
      setConnected(true);
      setSession((n) => n + 1);
    }
  }

  const add = async () => {
    if (starting || selection.size === 0 || selection.size > MAX_IMPORT_ITEMS) return;
    setStarting(true);
    setStartError(false);
    try {
      const job = await startDriveImport(projectId, [...selection.keys()], importLabel(selection));
      onStarted(job);
      onClose();
    } catch {
      setStartError(true);
    } finally {
      setStarting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('projects.drive.title')}
      description={t('projects.drive.description')}
      maxWidthClassName="sm:max-w-4xl"
      footer={
        connected && (
          <BrowserFooter
            selection={selection}
            starting={starting}
            failed={startError}
            onClear={() => setSelection(new Map())}
            onAdd={() => void add()}
          />
        )
      }
    >
      {open && (
        <BrowserBody
          key={session}
          selection={selection}
          onSelection={setSelection}
          onNotConnected={() => setConnected(false)}
        />
      )}
    </Modal>
  );
}

/* ── Body ─────────────────────────────────────────────────── */

type PlacesState = { status: 'loading' } | { status: 'ready'; places: DrivePlace[] } | { status: 'failed'; reason: FailureReason };

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; items: DriveItem[]; next: string | null; incomplete: boolean; more: 'idle' | 'loading' | 'failed' }
  | { status: 'failed'; reason: FailureReason };

const FALLBACK_PLACES: DrivePlace[] = [
  { id: 'my-drive', kind: 'my_drive', name: null },
  { id: 'shared-with-me', kind: 'shared_with_me', name: null },
  { id: 'starred', kind: 'starred', name: null },
  { id: 'recent', kind: 'recent', name: null },
];

function BrowserBody({
  selection,
  onSelection,
  onNotConnected,
}: {
  selection: DriveSelection;
  onSelection: (next: DriveSelection) => void;
  onNotConnected: () => void;
}) {
  const { t } = useI18n();
  const [places, setPlaces] = useState<PlacesState>({ status: 'loading' });
  const [location, setLocation] = useState<Location>(START);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const more = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listDrivePlaces(controller.signal)
      .then((found) => setPlaces({ status: 'ready', places: found }))
      .catch((err) => {
        if (!controller.signal.aborted) setPlaces({ status: 'failed', reason: searchFailureReason(err) });
      });
    return () => controller.abort();
  }, [attempt]);

  // Typing waits for a pause before asking Drive.
  useEffect(() => {
    if (typed.trim() === query) return;
    const timer = setTimeout(() => setQuery(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, query]);

  const key = listKey(location, query);
  const connected =
    (places.status !== 'failed' || places.reason !== 'notConnected') &&
    (list.status !== 'failed' || list.reason !== 'notConnected');
  useEffect(() => {
    if (!connected) onNotConnected();
  }, [connected, onNotConnected]);
  useEffect(() => {
    if (!connected) return;
    const controller = new AbortController();
    more.current?.abort();
    setList({ status: 'loading' });
    browseDrive({ place: location.place, folder: currentFolder(location), q: query }, controller.signal)
      .then((page) =>
        setList({ status: 'ready', items: page.items, next: page.next_page_token, incomplete: page.incomplete, more: 'idle' }),
      )
      .catch((err) => {
        if (!controller.signal.aborted) setList({ status: 'failed', reason: searchFailureReason(err) });
      });
    return () => controller.abort();
    // `key` names the list; location and query are read through it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, connected]);

  const loadMore = useCallback(() => {
    if (list.status !== 'ready' || !list.next || list.more === 'loading') return;
    const controller = new AbortController();
    more.current = controller;
    const token = list.next;
    setList({ ...list, more: 'loading' });
    browseDrive({ place: location.place, folder: currentFolder(location), q: query, page_token: token }, controller.signal)
      .then((page) =>
        setList((prev) =>
          prev.status === 'ready'
            ? { ...prev, items: appendPage(prev.items, page.items), next: page.next_page_token, more: 'idle' }
            : prev,
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setList((prev) => (prev.status === 'ready' ? { ...prev, more: 'failed' } : prev));
      });
  }, [list, location, query]);

  const go = (next: Location) => {
    setLocation(next);
    setTyped('');
    setQuery('');
    // Each list starts at its top.
    scrollRef.current?.scrollTo?.({ top: 0 });
  };

  if (!connected) return <NotConnected />;

  const shown = places.status === 'ready' ? places.places : FALLBACK_PLACES;
  const place = shown.find((p) => p.id === location.place) ?? FALLBACK_PLACES[0];
  const name = placeName(place, t);
  const items = list.status === 'ready' ? list.items : [];

  return (
    <div className="grid gap-4 sm:h-[min(60dvh,560px)] sm:grid-cols-[13rem_minmax(0,1fr)]">
      <PlaceList
        places={shown}
        current={location.place}
        failed={places.status === 'failed'}
        onRetry={() => setAttempt((n) => n + 1)}
        onOpen={(id) => go(openPlace(id))}
      />

      <div className="flex min-h-0 min-w-0 flex-col gap-3 max-sm:h-[62dvh]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-subtle" aria-hidden />
          <Input
            type="search"
            data-autofocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t('projects.drive.searchPlaceholder')}
            aria-label={t('projects.drive.searchLabel', { place: location.trail.at(-1)?.name ?? name })}
            className="pl-9"
          />
        </div>

        <Breadcrumbs placeName={name} trail={location.trail} onGo={(index) => go(goToCrumb(location, index))} />
        {query && location.trail.length > 0 && <p className="-mt-1.5 text-xs text-fg-subtle">{t('projects.drive.searchFolderHint')}</p>}

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
          <PageHead
            state={pageSelectState(selection, items)}
            disabled={!items.some(selectable)}
            onToggle={() => onSelection(togglePage(selection, items))}
          />
          <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto scrollbar-thin" ref={scrollRef}>
            {list.status === 'loading' && (
              <div className="flex justify-center py-12">
                <Spinner label={t('projects.drive.loading')} />
              </div>
            )}
            {list.status === 'failed' && (
              <Notice
                tone="danger"
                className="m-3"
                action={
                  <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {list.reason === 'offline' ? t('common.unavailableHint') : t('projects.drive.loadError')}
              </Notice>
            )}
            {list.status === 'ready' && items.length === 0 && (
              <EmptyState
                icon={query ? <Search className="h-5 w-5" /> : <Folder className="h-5 w-5" />}
                title={query ? t('projects.drive.emptySearch', { q: query }) : t('projects.drive.empty')}
                className="py-10"
              >
                {query ? t('projects.drive.emptySearchHint') : t('projects.drive.emptyHint')}
              </EmptyState>
            )}
            {list.status === 'ready' && items.length > 0 && (
              <>
                <ItemList
                  items={items}
                  selection={selection}
                  onToggle={(item) => onSelection(toggleItem(selection, item))}
                  onOpen={(item) => go(openFolder(location, item))}
                />
                {list.incomplete && <p className="px-4 py-2 text-xs text-fg-subtle">{t('projects.drive.incomplete')}</p>}
                {list.next && <MoreLoader state={list.more} onMore={loadMore} />}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function NotConnected() {
  const { t } = useI18n();
  const service = t('projects.remote.service.google');
  return (
    <Notice tone="warning">
      <p className="font-medium">{t('projects.remote.notConnected', { service })}</p>
      <p className="mt-1">{t('projects.remote.notConnectedHint')}</p>
      <Link to="/connections" className="mt-2 inline-block rounded font-medium underline underline-offset-2">
        {t('projects.remote.goToConnections')}
      </Link>
    </Notice>
  );
}

/** "Load more", pressed or reached by scrolling to the end of the list. */
function MoreLoader({ state, onMore }: { state: 'idle' | 'loading' | 'failed'; onMore: () => void }) {
  const { t } = useI18n();
  const sentinel = useRef<HTMLDivElement>(null);
  const onMoreRef = useRef(onMore);
  useEffect(() => {
    onMoreRef.current = onMore;
  }, [onMore]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined' || state !== 'idle') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onMoreRef.current();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [state]);
  return (
    <div ref={sentinel} className="flex justify-center border-t border-line px-4 py-2.5">
      <Button variant="secondary" size="sm" disabled={state === 'loading'} onClick={onMore}>
        {state === 'loading' ? (
          <>
            <Spinner className="h-3.5 w-3.5" /> {t('projects.drive.loadingMore')}
          </>
        ) : state === 'failed' ? (
          t('common.retry')
        ) : (
          t('projects.drive.loadMore')
        )}
      </Button>
    </div>
  );
}

/* ── Parts ────────────────────────────────────────────────── */

const PLACE_ICON: Record<string, ReactNode> = {
  my_drive: <HardDrive className="h-4 w-4" aria-hidden />,
  shared_with_me: <Users className="h-4 w-4" aria-hidden />,
  starred: <Star className="h-4 w-4" aria-hidden />,
  recent: <Clock className="h-4 w-4" aria-hidden />,
  shared_drive: <HardDrive className="h-4 w-4" aria-hidden />,
};

/** The places: a list beside the files on a wide screen, a select above them on a phone. */
export function PlaceList({
  places,
  current,
  failed = false,
  onOpen,
  onRetry,
}: {
  places: readonly DrivePlace[];
  current: string;
  failed?: boolean;
  onOpen: (id: string) => void;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  const fixed = places.filter((p) => p.kind !== 'shared_drive');
  const shared = places.filter((p) => p.kind === 'shared_drive');
  const button = (place: DrivePlace) => (
    <li key={place.id}>
      <button
        type="button"
        onClick={() => onOpen(place.id)}
        aria-current={place.id === current ? 'location' : undefined}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors motion-reduce:transition-none',
          place.id === current ? 'bg-accent-soft font-medium text-accent-text' : 'text-fg-muted hover:bg-muted hover:text-fg',
        )}
      >
        <span className="shrink-0">{PLACE_ICON[place.kind]}</span>
        <span className="min-w-0 truncate">{placeName(place, t)}</span>
      </button>
    </li>
  );
  return (
    <>
      <div className="sm:hidden">
        <Select
          value={current}
          onChange={(e) => onOpen(e.target.value)}
          aria-label={t('projects.drive.placeSelect')}
        >
          {fixed.map((place) => (
            <option key={place.id} value={place.id}>
              {placeName(place, t)}
            </option>
          ))}
          {shared.length > 0 && (
            <optgroup label={t('projects.drive.sharedDrives')}>
              {shared.map((place) => (
                <option key={place.id} value={place.id}>
                  {placeName(place, t)}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </div>
      <nav aria-label={t('projects.drive.places')} className="hidden min-h-0 overflow-y-auto pr-1 scrollbar-thin sm:block">
        <ul className="space-y-0.5">{fixed.map(button)}</ul>
        {shared.length > 0 && (
          <>
            <h3 className="mb-1 mt-4 px-2.5 text-xs font-medium uppercase tracking-wide text-fg-subtle">
              {t('projects.drive.sharedDrives')}
            </h3>
            <ul className="space-y-0.5">{shared.map(button)}</ul>
          </>
        )}
        {failed && (
          <div className="mt-3 px-2.5 text-xs text-fg-muted">
            <p>{t('projects.drive.placesError')}</p>
            {onRetry && (
              <button type="button" onClick={onRetry} className="mt-1 font-medium text-accent-text underline underline-offset-2">
                {t('common.retry')}
              </button>
            )}
          </div>
        )}
      </nav>
    </>
  );
}

export function Breadcrumbs({
  placeName: name,
  trail,
  onGo,
}: {
  placeName: string;
  trail: readonly DriveCrumb[];
  onGo: (index: number) => void;
}) {
  const { t } = useI18n();
  const crumbs = [{ id: '', name }, ...trail];
  return (
    <nav aria-label={t('projects.drive.breadcrumbs')} className="min-w-0">
      <ol className="flex flex-wrap items-center gap-0.5 text-sm">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${i}-${crumb.id}`} className="flex min-w-0 items-center gap-0.5">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden />}
              {last ? (
                <span aria-current="page" className="truncate px-1.5 py-0.5 font-medium text-fg">
                  {crumb.name}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onGo(i - 1)}
                  className="max-w-[12rem] truncate rounded px-1.5 py-0.5 text-fg-muted hover:bg-muted hover:text-fg"
                >
                  {crumb.name}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function PageHead({ state, disabled, onToggle }: { state: PageSelectState; disabled: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-muted px-3">
      <label className="-m-2 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={state === 'all'}
          disabled={disabled}
          data-state={state}
          aria-label={t('projects.drive.selectPage')}
          ref={(el) => {
            if (el) el.indeterminate = state === 'some';
          }}
          onChange={onToggle}
          className="h-4 w-4 cursor-pointer accent-accent disabled:cursor-not-allowed"
        />
      </label>
      <span className="text-xs text-fg-muted">{t('projects.drive.selectPage')}</span>
    </div>
  );
}

/** The kind of item, as an icon. */
export function ItemIcon({ item }: { item: Pick<DriveItem, 'folder' | 'mime' | 'name'> }) {
  const cls = 'h-4 w-4 shrink-0';
  if (item.folder) return <Folder className={cn(cls, 'text-accent-text')} aria-hidden />;
  const mime = item.mime.toLowerCase();
  if (mime.startsWith('video/')) return <FileVideo className={cn(cls, 'text-fg-subtle')} aria-hidden />;
  if (mime.startsWith('image/')) return <FileImage className={cn(cls, 'text-fg-subtle')} aria-hidden />;
  if (mime.startsWith('audio/')) return <FileAudio className={cn(cls, 'text-fg-subtle')} aria-hidden />;
  const type = documentType(item);
  if (type === 'excel' || type === 'csv') return <FileSpreadsheet className={cn(cls, 'text-fg-muted')} aria-hidden />;
  if (type === 'powerpoint') return <Presentation className={cn(cls, 'text-fg-muted')} aria-hidden />;
  if (type === 'file') return <File className={cn(cls, 'text-fg-subtle')} aria-hidden />;
  return <FileText className={cn(cls, 'text-fg-muted')} aria-hidden />;
}

function ItemList({
  items,
  selection,
  onToggle,
  onOpen,
}: {
  items: readonly DriveItem[];
  selection: DriveSelection;
  onToggle: (item: DriveItem) => void;
  onOpen: (item: DriveItem) => void;
}) {
  const { t } = useI18n();
  // Up and down move between rows, to the same control in the next row when it has one.
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-row]'));
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    const index = row ? rows.indexOf(row) : -1;
    const next = rows[index + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    const role = (e.target as HTMLElement).dataset.control;
    const target =
      next.querySelector<HTMLElement>(`[data-control="${role}"]:not([disabled])`) ??
      next.querySelector<HTMLElement>('[data-control]:not([disabled])');
    target?.focus();
  };
  return (
    <ul aria-label={t('projects.drive.list')} className="divide-y divide-line" onKeyDown={onKeyDown}>
      {items.map((item) => (
        <BrowserRow
          key={item.id}
          item={item}
          selected={selection.has(item.id)}
          onToggle={() => onToggle(item)}
          onOpen={() => onOpen(item)}
        />
      ))}
    </ul>
  );
}

export function BrowserRow({
  item,
  selected,
  onToggle,
  onOpen,
}: {
  item: DriveItem;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const { t, lang } = useI18n();
  const can = selectable(item);
  const modified = formatDay(item.modified, lang);
  const details = [
    item.folder ? t('projects.drive.folder') : null,
    item.shortcut ? t('projects.drive.shortcut') : null,
    modified ? t('projects.drive.modified', { date: modified }) : null,
    item.owner,
  ].filter(Boolean);
  return (
    <li data-row className={cn('flex items-center gap-3 px-3 py-2', selected && 'bg-accent-soft', !can && 'opacity-70')}>
      <label className="-m-2 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          data-control="select"
          checked={selected}
          disabled={!can}
          onChange={onToggle}
          aria-label={t('projects.drive.selectOf', { name: item.name })}
          className="h-4 w-4 cursor-pointer accent-accent disabled:cursor-not-allowed"
        />
      </label>
      <ItemIcon item={item} />
      <div className="min-w-0 flex-1">
        {item.folder ? (
          <button
            type="button"
            data-control="open"
            onClick={onOpen}
            aria-label={t('projects.drive.openFolder', { name: item.name })}
            className="block max-w-full truncate rounded text-left text-sm font-medium text-fg hover:text-accent-text hover:underline"
          >
            {item.name}
          </button>
        ) : (
          <p className="truncate text-sm text-fg" title={item.name}>
            {item.name}
          </p>
        )}
        <p className="truncate text-xs text-fg-muted">
          {can ? details.join(' · ') : [t('projects.drive.unsupported'), ...details.slice(1)].join(' · ')}
        </p>
      </div>
      {item.folder && (
        <ChevronRight className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
      )}
    </li>
  );
}

export function BrowserFooter({
  selection,
  starting,
  failed,
  onClear,
  onAdd,
}: {
  selection: DriveSelection;
  starting: boolean;
  failed: boolean;
  onClear: () => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const { total, folders } = selectionCounts(selection);
  const tooMany = total > MAX_IMPORT_ITEMS;
  return (
    <div className="flex w-full flex-col gap-2">
      {folders > 0 && (
        <p className="text-xs text-fg-muted" role="note">
          {t('projects.drive.folderLimit', { depth: FOLDER_LIMITS.depth, max: FOLDER_LIMITS.files })}
        </p>
      )}
      {tooMany && (
        <p className="text-xs text-danger-text" role="alert">
          {t('projects.drive.tooMany', { max: MAX_IMPORT_ITEMS })}
        </p>
      )}
      {failed && (
        <p className="text-xs text-danger-text" role="alert">
          {t('projects.drive.startError')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm text-fg-muted" aria-live="polite">
          {total === 0
            ? t('projects.drive.selectedNone')
            : total === 1
              ? t('projects.drive.selectedOne')
              : t('projects.drive.selected', { n: total })}
        </span>
        {total > 0 && (
          <Button variant="ghost" size="sm" onClick={onClear} aria-label={t('projects.drive.clearSelection')}>
            {t('projects.drive.clear')}
          </Button>
        )}
        <Button disabled={total === 0 || tooMany || starting} onClick={onAdd}>
          {starting ? (
            <>
              <Spinner className="h-4 w-4 text-accent-fg" /> {t('projects.drive.adding')}
            </>
          ) : (
            t('projects.drive.add')
          )}
        </Button>
      </div>
    </div>
  );
}
