import { useCallback, useEffect, useState } from 'react';
import { FileQuestion, Link2, MoreHorizontal, Pencil, Save, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { MarkdownEditor } from '@/components/ui/MarkdownEditor';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import * as api from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { BrainGraph, Note } from '@/lib/types';
import { resolveWikilink } from '@/lib/wikilinks';
import { RenameNoteDialog } from './NoteDialogs';
import { TypeDot } from './NoteLists';
import { backlinks, isProtected, knownType, loadFailure, overwriteNote, saveNoteBody, type SaveOutcome } from './notes';
import { useLoad } from './useLoad';

interface NotePanelProps {
  path: string;
  /** Every note in the brain: wikilinks are resolved against it, backlinks read from it. */
  graph: BrainGraph | undefined;
  onOpen: (path: string) => void;
  onClose: () => void;
  /** The note was saved: lists and links may have changed. */
  onChanged: () => void;
  onRenamed: (path: string) => void;
  onDeleted: () => void;
  /** Tells the page whether there is text that would be lost by leaving. */
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * One note: read it, edit it, follow its links, see what links to it, rename
 * or delete it. Mount it with `key={path}` so each note starts clean.
 */
export function NotePanel({ path, graph, onOpen, onClose, onChanged, onRenamed, onDeleted, onDirtyChange }: NotePanelProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const load = useCallback(() => api.getNote(path), [path]);
  const { data: loaded, error, loading, reload } = useLoad(path, load);

  /** The note as last saved from here; newer than what was loaded. */
  const [saved, setSaved] = useState<Note | null>(null);
  /** The text being edited, or null while it is untouched. */
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const note = saved ?? loaded;
  const body = draft ?? note?.body ?? '';
  const dirty = !!note && draft !== null && draft !== note.body;

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  // Closing the tab with unsaved text asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const finish = (outcome: SaveOutcome) => {
    if (outcome.kind === 'conflict') {
      setConflict(true);
      return;
    }
    setSaved(outcome.note);
    setDraft(null);
    setConflict(false);
    toast(t('brain.note.saved'), 'success');
    onChanged();
  };

  const run = async (write: () => Promise<SaveOutcome>) => {
    setSaving(true);
    try {
      finish(await write());
    } catch (err) {
      toast(errorText(err, t('brain.note.saveFailed'), t('brain.offline')), 'error');
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (!note || !dirty || saving) return;
    void run(() => saveNoteBody(note, body));
  };

  /** After a conflict: keep what is on disk and drop the text typed here. */
  const takeTheirs = () => {
    setDraft(null);
    setSaved(null);
    setConflict(false);
    reload();
  };

  /** After a conflict: read the note again, then save the text typed here over it. */
  const keepMine = () => {
    if (saving) return;
    void run(() => overwriteNote(path, body));
  };

  const follow = (target: string) => {
    const found = resolveWikilink(target, graph?.nodes.map((n) => n.id) ?? []);
    if (found) onOpen(found);
    else toast(t('brain.note.linkMissing', { name: target }), 'info');
  };

  const remove = async () => {
    setDeleteBusy(true);
    try {
      await api.deleteNote(path);
      toast(t('brain.note.deleted'), 'success');
      setDeleting(false);
      onDeleted();
    } catch (err) {
      toast(errorText(err, t('brain.note.deleteFailed'), t('brain.offline')), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const closeButton = (
    <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('brain.note.close')} title={t('brain.note.close')}>
      <X className="h-4 w-4" aria-hidden />
    </Button>
  );

  if (!note) {
    const failure = error ? loadFailure(error) : null;
    return (
      <section aria-label={t('brain.note.panel')} className="flex h-full flex-col rounded-2xl border border-line bg-surface">
        <div className="flex justify-end p-2">{closeButton}</div>
        {loading && !failure ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner label={t('common.loading')} />
          </div>
        ) : failure === 'missing' ? (
          <EmptyState icon={<FileQuestion className="h-5 w-5" />} title={t('brain.note.missing')}>
            {t('brain.note.missingHint', { path })}
          </EmptyState>
        ) : (
          <EmptyState
            icon={<FileQuestion className="h-5 w-5" />}
            title={failure === 'unavailable' ? t('common.unavailable') : t('brain.note.loadFailed')}
            action={
              <Button variant="secondary" onClick={reload}>
                {t('common.retry')}
              </Button>
            }
          >
            {failure === 'unavailable' ? t('common.unavailableHint') : api.errorMessage(error, t('brain.note.loadFailedHint'))}
          </EmptyState>
        )}
      </section>
    );
  }

  const type = knownType(note.type);
  const locked = isProtected(note.path);
  const linkedFrom = graph ? backlinks(graph, note.path) : [];

  return (
    <section aria-label={t('brain.note.panel')} className="flex h-full min-h-0 flex-col rounded-2xl border border-line bg-surface">
      <header className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-base font-semibold text-fg">{note.title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              <TypeDot type={type} className="h-2 w-2" /> {t(`brain.typeOne.${type}`)}
            </span>
            <span className="break-all font-mono text-fg-subtle">{note.path}</span>
          </p>
        </div>
        {!locked && (
          <Menu
            label={t('common.more')}
            trigger={(props) => (
              <Button {...props} variant="ghost" size="icon" aria-label={t('common.more')} title={t('common.more')}>
                <MoreHorizontal className="h-4 w-4" aria-hidden />
              </Button>
            )}
          >
            <MenuItem icon={<Pencil className="h-4 w-4" />} onSelect={() => setRenaming(true)}>
              {t('common.rename')}
            </MenuItem>
            <MenuItem icon={<Trash2 className="h-4 w-4" />} danger onSelect={() => setDeleting(true)}>
              {t('common.delete')}
            </MenuItem>
          </Menu>
        )}
        {closeButton}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin">
        {locked && <p className="text-xs text-fg-subtle">{t('brain.note.protected')}</p>}

        {conflict && (
          <Notice tone="warning" role="alert">
            <p className="font-medium">{t('brain.conflict.title')}</p>
            <p className="mt-1">{t('brain.conflict.body')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={takeTheirs} disabled={saving}>
                {t('brain.conflict.reload')}
              </Button>
              <Button variant="secondary" size="sm" onClick={keepMine} disabled={saving}>
                {t('brain.conflict.overwrite')}
              </Button>
            </div>
          </Notice>
        )}

        <MarkdownEditor
          value={body}
          onChange={setDraft}
          label={t('brain.note.editorLabel', { title: note.title })}
          placeholder={t('brain.note.placeholder')}
          onLinkClick={follow}
          onSave={save}
          defaultMode="preview"
          emptyPreview={t('brain.note.emptyBody')}
          className="h-[30rem] max-h-[70dvh] min-h-64"
          toolbar={
            <>
              {dirty && <span className="text-xs text-fg-subtle">{t('common.unsavedChanges')}</span>}
              <Button size="sm" onClick={save} disabled={!dirty || saving}>
                <Save className="h-3.5 w-3.5" aria-hidden /> {saving ? t('common.saving') : t('common.save')}
              </Button>
            </>
          }
        />

        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Link2 className="h-4 w-4 text-fg-muted" aria-hidden /> {t('brain.backlinks.title')}
          </h3>
          {linkedFrom.length === 0 ? (
            <p className="mt-1.5 text-sm text-fg-muted">{t('brain.backlinks.empty')}</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {linkedFrom.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(node.id)}
                    title={node.id}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-left text-sm text-fg transition-colors hover:bg-muted"
                  >
                    <TypeDot type={knownType(node.type)} className="h-2 w-2" />
                    <span className="min-w-0 break-words">{node.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <RenameNoteDialog
        open={renaming}
        note={note}
        unsaved={dirty}
        paths={graph?.nodes.map((n) => n.id) ?? []}
        onClose={() => setRenaming(false)}
        onRenamed={(renamed) => {
          setRenaming(false);
          onRenamed(renamed.path);
        }}
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={() => void remove()}
        title={t('brain.delete.title', { title: note.title })}
        confirmLabel={t('brain.delete.confirm')}
        danger
        busy={deleteBusy}
      >
        <p>{t('brain.delete.body')}</p>
        {linkedFrom.length > 0 && (
          <p>{linkedFrom.length === 1 ? t('brain.delete.linkedOne') : t('brain.delete.linked', { n: linkedFrom.length })}</p>
        )}
      </ConfirmDialog>
    </section>
  );
}

/** The API's own words when it gave any; otherwise say whether NOVA is unreachable or the action failed. */
function errorText(err: unknown, fallback: string, offline: string): string {
  return api.errorMessage(err, api.isUnavailable(err) ? offline : fallback);
}
