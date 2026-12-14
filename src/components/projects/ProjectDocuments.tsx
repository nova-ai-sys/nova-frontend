import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, CircleAlert, ExternalLink, FileText, Trash2, Upload, X } from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { GoogleIcon, MicrosoftIcon } from '@/components/ui/BrandIcons';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { deleteProjectDocument, isUnavailable, listProjectDocuments } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { WorkspaceProject } from '@/lib/projects';
import type { ProjectDocument } from '@/lib/types';
import { cn, formatBytes } from '@/lib/utils';
import { useWorkspace } from '@/state/workspace';
import {
  ACCEPT_ATTRIBUTE,
  DOCUMENTS_PER_STEP,
  deleteDocuments,
  nextShown,
  pruneSelection,
  selectAllState,
  selectionPreview,
  shownAfterDelete,
  toggleAll,
  toggleSelected,
  type SelectAllState,
  MAX_FILE_MB,
  documentType,
  prepareUploads,
  runUploads,
  type RemoteProvider,
  type UploadItem,
} from './documents';
import { RemoteFilePicker } from './RemoteFilePicker';
import { DriveBrowser } from './DriveBrowser';
import { DriveImports } from './DriveImports';
import { useDriveImports } from './useDriveImports';
import { originOf } from './driveState';

/**
 * The documents of a project: upload from the computer (button or drag and
 * drop), add from Google Drive or OneDrive, open the text NOVA read, remove
 * one, or tick several (or all of them) and remove those together.
 *
 * A project with `local: true` exists only in this browser (the API was
 * unreachable when it was made) and cannot hold documents.
 */
export function ProjectDocuments({ project }: { project: WorkspaceProject }) {
  const { t } = useI18n();
  if (project.local) {
    return <Notice tone="warning">{t('projects.docs.localProject')}</Notice>;
  }
  // Keyed, so moving to another project starts from a clean list.
  return <Documents key={project.id} projectId={project.id} />;
}

type ListState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'unavailable' }
  | { status: 'error' };

function Documents({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { refreshProjects } = useWorkspace();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [picker, setPicker] = useState<RemoteProvider | null>(null);
  const [driveOpen, setDriveOpen] = useState(false);
  const [removing, setRemoving] = useState<ProjectDocument | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  // A long list opens a few files at a time; new files go on top, so they are always in view.
  const [shown, setShown] = useState(DOCUMENTS_PER_STEP);
  // Ticked documents. Read through `selection`, which drops ids no longer listed.
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Counts enter/leave pairs: moving over a child fires a leave on the parent.
  const dragDepth = useRef(0);

  useEffect(() => {
    let cancelled = false;
    listProjectDocuments(projectId)
      .then((docs) => {
        if (cancelled) return;
        setDocuments(docs);
        setList({ status: 'ready' });
      })
      .catch((err) => {
        if (!cancelled) setList({ status: isUnavailable(err) ? 'unavailable' : 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  // An import that brought documents: fetch the list again, and the counts on the project cards.
  const onImported = useCallback(() => {
    setAttempt((n) => n + 1);
    void refreshProjects().catch(() => undefined);
  }, [refreshProjects]);
  const imports = useDriveImports(projectId, onImported);

  const selection = pruneSelection(selected, documents);
  const selecting = selection.size > 0;
  const dialogOpen = bulkOpen || !!removing || !!picker || driveOpen;

  // Escape lets go of the selection, unless a dialog is open: there it closes the dialog.
  useEffect(() => {
    if (!selecting || dialogOpen || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting, dialogOpen]);

  const retry = () => {
    setList({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  const addDocument = useCallback(
    (document: ProjectDocument) => {
      setDocuments((prev) => [document, ...prev.filter((d) => d.id !== document.id)]);
      // The project cards count documents; keep that number honest.
      void refreshProjects().catch(() => undefined);
    },
    [refreshProjects],
  );

  const addFiles = (files: File[]) => {
    if (files.length === 0) return;
    const queue = prepareUploads(files);
    setUploads((prev) => [...prev, ...queue.map((q) => q.item)]);
    void runUploads(projectId, queue, {
      change: (id, patch) => setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u))),
      added: addDocument,
    });
  };

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    try {
      await deleteProjectDocument(projectId, removing.id);
      setDocuments((prev) => prev.filter((d) => d.id !== removing.id));
      setRemoving(null);
      void refreshProjects().catch(() => undefined);
    } catch {
      toast(t('projects.docs.removeError'), 'error');
    } finally {
      setRemoveBusy(false);
    }
  };

  const confirmBulkRemove = async () => {
    if (bulkBusy || selection.size === 0) return;
    setBulkBusy(true);
    const ids = documents.filter((d) => selection.has(d.id)).map((d) => d.id);
    const { deleted, failed } = await deleteDocuments(projectId, ids);
    setBulkBusy(false);
    setBulkOpen(false);
    if (deleted.length > 0) {
      const gone = new Set(deleted);
      const remaining = documents.filter((d) => !gone.has(d.id));
      setDocuments(remaining);
      setShown(shownAfterDelete(shown, remaining.length));
      // Fetch the list again: the API's word is the one that counts.
      setAttempt((n) => n + 1);
      void refreshProjects().catch(() => undefined);
    }
    // What could not be removed stays ticked, ready to try again.
    setSelected(new Set(failed));
    if (failed.length === 0) {
      toast(deleted.length === 1 ? t('projects.docs.removedOne') : t('projects.docs.removedMany', { n: deleted.length }), 'success');
    } else if (deleted.length === 0) {
      toast(t('projects.docs.removeManyError'), 'error');
    } else {
      toast(t('projects.docs.removedPartly', { done: deleted.length, total: ids.length }), 'warning');
    }
  };

  const busy = uploads.some((u) => u.status === 'waiting' || u.status === 'uploading');
  const canAdd = list.status === 'ready';

  return (
    <div className="space-y-3">
      {canAdd && (
        <div
          onDragEnter={onDragEnter}
          onDragOver={(e) => hasFiles(e) && e.preventDefault()}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={cn(
            'rounded-2xl border border-dashed px-4 py-5 text-center transition-colors',
            dragging ? 'border-accent-line bg-accent-soft' : 'border-line-strong bg-surface',
          )}
        >
          <p className="text-sm font-medium text-fg">
            {dragging ? t('projects.docs.dropNow') : t('projects.docs.dropHere')}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT_ATTRIBUTE}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                // So choosing the same file again fires a change.
                e.target.value = '';
              }}
            />
            <Button onClick={() => fileInput.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden /> {t('projects.docs.choose')}
            </Button>
            <Button variant="secondary" onClick={() => setDriveOpen(true)}>
              <GoogleIcon className="h-4 w-4" /> {t('projects.docs.fromDrive')}
            </Button>
            <Button variant="secondary" onClick={() => setPicker('microsoft')}>
              <MicrosoftIcon className="h-4 w-4" /> {t('projects.docs.fromOneDrive')}
            </Button>
          </div>
          <p className="mt-3 text-xs text-fg-subtle">{t('projects.docs.accepted', { mb: MAX_FILE_MB })}</p>
          <p className="mt-1 text-xs text-fg-muted">{t('projects.docs.textOnly')}</p>
        </div>
      )}

      {uploads.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
            <h3 className="text-sm font-medium text-fg">{t('projects.docs.uploads')}</h3>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setUploads([])}>
              <X className="h-3.5 w-3.5" aria-hidden /> {t('projects.docs.clearUploads')}
            </Button>
          </div>
          <ul className="divide-y divide-line" aria-live="polite">
            {uploads.map((upload) => (
              <UploadRow key={upload.id} upload={upload} />
            ))}
          </ul>
        </Card>
      )}

      <DriveImports imports={imports} />

      {list.status === 'loading' && (
        <Card className="flex justify-center py-10">
          <Spinner label={t('common.loading')} />
        </Card>
      )}

      {list.status === 'unavailable' && (
        <Card>
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title={t('projects.docs.unavailable')}
            className="py-8"
            action={
              <Button variant="secondary" onClick={retry}>
                {t('common.retry')}
              </Button>
            }
          >
            {t('common.unavailableHint')}
          </EmptyState>
        </Card>
      )}

      {list.status === 'error' && (
        <Notice
          tone="danger"
          action={
            <Button variant="secondary" size="sm" onClick={retry}>
              {t('common.retry')}
            </Button>
          }
        >
          {t('projects.docs.loadError')}
        </Notice>
      )}

      {list.status === 'ready' && documents.length === 0 && (
        <Card>
          <EmptyState icon={<FileText className="h-5 w-5" />} title={t('projects.docs.empty')} className="py-8">
            {t('projects.docs.emptyHint')}
          </EmptyState>
        </Card>
      )}

      {list.status === 'ready' && documents.length > 0 && (
        <Card className="overflow-hidden">
          <SelectionBar
            total={documents.length}
            count={selection.size}
            state={selectAllState(selection, documents)}
            onToggleAll={() => setSelected(toggleAll(selection, documents))}
            onRemove={() => setBulkOpen(true)}
            onCancel={() => setSelected(new Set())}
          />
          <ul className="divide-y divide-line">
            {documents.slice(0, shown).map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                selected={selection.has(document.id)}
                selecting={selecting}
                onToggle={() => setSelected(toggleSelected(selection, document.id))}
                onRemove={() => setRemoving(document)}
              />
            ))}
          </ul>
          {(documents.length > shown || shown > DOCUMENTS_PER_STEP) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
              <span className="text-xs text-fg-muted" aria-live="polite">
                {t('projects.docs.showing', { shown: Math.min(shown, documents.length), total: documents.length })}
              </span>
              <span className="flex items-center gap-1">
                {shown > DOCUMENTS_PER_STEP && (
                  <Button variant="ghost" size="sm" onClick={() => setShown(DOCUMENTS_PER_STEP)}>
                    {t('projects.docs.showLess')}
                  </Button>
                )}
                {documents.length > shown && (
                  <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => setShown(nextShown(shown, documents.length))}>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    {t('projects.docs.showMore', { n: nextShown(shown, documents.length) - shown })}
                  </Button>
                )}
              </span>
            </div>
          )}
        </Card>
      )}

      <DriveBrowser
        open={driveOpen}
        projectId={projectId}
        onClose={() => setDriveOpen(false)}
        onStarted={imports.add}
      />

      <RemoteFilePicker
        provider={picker}
        projectId={projectId}
        onClose={() => setPicker(null)}
        onAdded={addDocument}
      />

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        title={t('projects.docs.removeTitle', { name: removing?.name ?? '' })}
        confirmLabel={t('projects.docs.remove')}
        danger
        busy={removeBusy}
      >
        <p>{t('projects.docs.removeBody')}</p>
      </ConfirmDialog>

      <BulkRemoveDialog
        open={bulkOpen}
        busy={bulkBusy}
        preview={selectionPreview(selection, documents)}
        count={selection.size}
        onClose={() => setBulkOpen(false)}
        onConfirm={confirmBulkRemove}
      />
    </div>
  );
}

function UploadRow({ upload }: { upload: UploadItem }) {
  const { t } = useI18n();
  const failed = upload.status === 'failed';
  return (
    <li className="flex items-start gap-3 px-4 py-2.5 text-sm">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
        {upload.status === 'uploading' && <Spinner className="h-4 w-4" />}
        {upload.status === 'done' && <Check className="h-4 w-4 text-accent-text" />}
        {failed && <CircleAlert className="h-4 w-4 text-danger-text" />}
        {upload.status === 'waiting' && <span className="h-1.5 w-1.5 rounded-full bg-fg-subtle" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fg">{upload.name}</span>
        <span className={cn('block text-xs', failed ? 'text-danger-text' : 'text-fg-muted')}>
          {failed
            ? t(`projects.docs.fail.${upload.reason ?? 'failed'}`, { mb: MAX_FILE_MB })
            : t(`projects.docs.upload.${upload.status}`)}
        </span>
      </span>
      <span className="shrink-0 text-xs text-fg-subtle">{formatBytes(upload.size)}</span>
    </li>
  );
}

/** Classes that show a row's tick box on hover or focus, and always once choosing has started or on touch. */
const revealOnHover =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-100 [@media(hover:none)]:opacity-100';
const hideOnHover =
  'group-hover:opacity-0 group-focus-within:opacity-0 max-sm:opacity-0 [@media(hover:none)]:opacity-0';

/** A native tick box in NOVA's green; `indeterminate` is a DOM property, so it is set through the ref. */
function TickBox({
  checked,
  indeterminate = false,
  label,
  onChange,
  className,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: () => void;
  className?: string;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={label}
      data-state={indeterminate ? 'indeterminate' : checked ? 'checked' : 'unchecked'}
      ref={(el) => {
        if (el) el.indeterminate = indeterminate;
      }}
      className={cn('h-4 w-4 shrink-0 cursor-pointer accent-accent', className)}
    />
  );
}

/**
 * The head of the list: "select all" (every document of the project, not only
 * those shown) and, once something is ticked, how many and what to do.
 */
export function SelectionBar({
  total,
  count,
  state,
  onToggleAll,
  onRemove,
  onCancel,
}: {
  total: number;
  count: number;
  state: SelectAllState;
  onToggleAll: () => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const selectAll = total === 1 ? t('projects.docs.selectAllOne') : t('projects.docs.selectAll', { n: total });
  return (
    <div
      className={cn(
        'flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-1.5',
        count > 0 && 'bg-muted',
      )}
    >
      <label className="-m-2 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center">
        <TickBox checked={state === 'all'} indeterminate={state === 'some'} label={selectAll} onChange={onToggleAll} />
      </label>
      <span className="min-w-0 flex-1 text-xs text-fg-muted" aria-live="polite">
        {count === 0
          ? selectAll
          : count === 1
            ? t('projects.docs.selectedOne')
            : t('projects.docs.selected', { n: count })}
      </span>
      {count > 0 && (
        <span className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onCancel} title={t('projects.docs.cancelSelection')}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            size="sm"
            className="gap-1.5"
            onClick={onRemove}
            aria-label={t('projects.docs.removeSelected')}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            {t('projects.docs.remove')}
          </Button>
        </span>
      )}
    </div>
  );
}

/** "Remove these?" for several documents: names a few, counts the rest, says what happens to their notes. */
export function BulkRemoveDialog({
  open,
  busy,
  count,
  preview,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  count: number;
  preview: { names: string[]; more: number };
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const one = count === 1;
  return (
    <ConfirmDialog
      open={open && count > 0}
      onClose={onClose}
      onConfirm={onConfirm}
      title={
        one
          ? t('projects.docs.removeTitle', { name: preview.names[0] ?? '' })
          : t('projects.docs.removeManyTitle', { n: count })
      }
      confirmLabel={one ? t('projects.docs.remove') : t('projects.docs.removeManyConfirm', { n: count })}
      danger
      busy={busy}
    >
      {!one && (
        <ul className="space-y-1 rounded-xl border border-line bg-muted px-3.5 py-2.5 text-fg">
          {preview.names.map((name, i) => (
            <li key={`${i}-${name}`} className="truncate">
              {name}
            </li>
          ))}
          {preview.more > 0 && (
            <li className="text-fg-muted">{t('projects.docs.removeManyMore', { n: preview.more })}</li>
          )}
        </ul>
      )}
      <p>{one ? t('projects.docs.removeBody') : t('projects.docs.removeManyBody')}</p>
    </ConfirmDialog>
  );
}

export function DocumentRow({
  document,
  selected = false,
  selecting = false,
  onToggle,
  onRemove,
}: {
  document: ProjectDocument;
  selected?: boolean;
  selecting?: boolean;
  onToggle?: () => void;
  onRemove: () => void;
}) {
  const { t, lang } = useI18n();
  const added = formatDate(document.added_at, lang);
  const origin = originOf(document, t(`projects.docs.kind.${document.kind === 'onedrive' ? 'onedrive' : 'drive'}`));
  const details = [
    t(`projects.docs.type.${documentType(document)}`),
    document.size > 0
      ? formatBytes(document.size)
      : document.chunks === 1
        ? t('projects.docs.partsOne')
        : t('projects.docs.parts', { n: document.chunks }),
    added ? t('projects.docs.added', { date: added }) : null,
  ].filter(Boolean);

  return (
    <li
      className={cn('group flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3', selected && 'bg-accent-soft')}
    >
      {/* The tick box takes the place of the file icon, so nothing moves when it appears. */}
      <label className="relative -m-2 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center">
        <FileText
          className={cn('h-4 w-4 text-fg-muted transition-opacity', selecting ? 'opacity-0' : hideOnHover)}
          aria-hidden
        />
        <TickBox
          checked={selected}
          label={t('projects.docs.selectOf', { name: document.name })}
          onChange={() => onToggle?.()}
          className={cn('absolute transition-opacity focus-visible:opacity-100', selecting ? 'opacity-100' : revealOnHover)}
        />
      </label>
      <div className="min-w-0 flex-1 basis-48">
        <p className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-fg">{document.name}</span>
          {document.kind === 'drive' && <Badge>{t('projects.docs.kind.drive')}</Badge>}
          {document.kind === 'onedrive' && <Badge>{t('projects.docs.kind.onedrive')}</Badge>}
          {document.status === 'missing' && <Badge tone="warning">{t('projects.docs.status.missing')}</Badge>}
          {document.status === 'error' && <Badge tone="danger">{t('projects.docs.status.error')}</Badge>}
        </p>
        <p className="mt-0.5 text-xs text-fg-muted">{details.join(' · ')}</p>
        {origin && (
          <p className="mt-0.5 truncate text-xs text-fg-subtle" title={origin}>
            {t('projects.docs.origin', { origin })}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {document.status !== 'missing' && document.note_path && (
          <Link
            to={`/brain?note=${encodeURIComponent(document.note_path)}`}
            className="inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] font-medium text-accent-text hover:bg-muted"
            aria-label={t('projects.docs.openTextOf', { name: document.name })}
          >
            {t('projects.docs.openText')}
          </Link>
        )}
        {document.source_url && (
          <a
            href={document.source_url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-muted hover:text-fg"
            aria-label={t('projects.docs.openOriginalOf', { name: document.name })}
            title={t('projects.docs.openOriginal')}
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onRemove}
          aria-label={t('projects.docs.removeOf', { name: document.name })}
          title={t('projects.docs.remove')}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </li>
  );
}

function formatDate(iso: string | null | undefined, lang: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
