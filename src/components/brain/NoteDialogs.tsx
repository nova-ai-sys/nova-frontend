import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import * as api from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { Note } from '@/lib/types';
import { noteName, notePath, pathExists, placeFolder, renamedPath, type NewNotePlace } from './notes';

/** What went wrong, in the user's terms: a taken name, NOVA unreachable, or the API's own message. */
function useFailureText() {
  const { t } = useI18n();
  return (err: unknown, fallback: string) => {
    if (err instanceof api.ApiError && err.status === 409) return t('brain.name.taken');
    return api.errorMessage(err, api.isUnavailable(err) ? t('brain.offline') : fallback);
  };
}

interface RenameNoteDialogProps {
  open: boolean;
  note: Pick<Note, 'path' | 'title'>;
  /** The note has unsaved text: renaming now would lose it. */
  unsaved: boolean;
  paths: string[];
  onClose: () => void;
  onRenamed: (note: Note) => void;
}

export function RenameNoteDialog({ open, note, unsaved, paths, onClose, onRenamed }: RenameNoteDialogProps) {
  return (
    // Mounted per opening, so the field always starts from the current name.
    open ? <RenameForm note={note} unsaved={unsaved} paths={paths} onClose={onClose} onRenamed={onRenamed} /> : null
  );
}

function RenameForm({ note, unsaved, paths, onClose, onRenamed }: Omit<RenameNoteDialogProps, 'open'>) {
  const { t } = useI18n();
  const { toast } = useToast();
  const failureText = useFailureText();
  const [name, setName] = useState(() => noteName(note.path));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = renamedPath(note.path, name);
  const unchanged = target === note.path;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || unsaved) return;
    if (!target) return setError(t('brain.name.required'));
    if (unchanged) return onClose();
    if (pathExists(target, paths)) return setError(t('brain.name.taken'));
    setBusy(true);
    try {
      const renamed = await api.renameNote(note.path, target);
      toast(t('brain.rename.done'), 'success');
      onRenamed(renamed);
    } catch (err) {
      setError(failureText(err, t('brain.rename.failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t('brain.rename.title')}
      description={t('brain.rename.description')}
      maxWidthClassName="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="brain-rename-form" disabled={busy || unsaved}>
            {busy ? t('common.saving') : t('common.rename')}
          </Button>
        </>
      }
    >
      <form id="brain-rename-form" onSubmit={(e) => void submit(e)} className="space-y-4">
        {unsaved && <Notice tone="warning">{t('brain.rename.saveFirst')}</Notice>}
        <Field label={t('brain.name.label')} error={error ?? undefined} hint={target ? t('brain.name.file', { path: target }) : undefined}>
          {(ids) => (
            <Input
              {...ids}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              data-autofocus
              autoComplete="off"
              maxLength={120}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

interface NewNoteDialogProps {
  open: boolean;
  /** Projects a note can be filed under. */
  projects: { slug: string; name: string }[];
  /** The project the brain is currently narrowed to, offered first. */
  project: string | null;
  paths: string[];
  onClose: () => void;
  onCreated: (note: Note) => void;
}

export function NewNoteDialog({ open, ...rest }: NewNoteDialogProps) {
  return open ? <NewNoteForm {...rest} /> : null;
}

const PROJECT_PREFIX = 'project:';

function NewNoteForm({ projects, project, paths, onClose, onCreated }: Omit<NewNoteDialogProps, 'open'>) {
  const { t } = useI18n();
  const { toast } = useToast();
  const failureText = useFailureText();
  const [name, setName] = useState('');
  const [where, setWhere] = useState(() =>
    project && projects.some((p) => p.slug === project) ? `${PROJECT_PREFIX}${project}` : 'memory',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const place: NewNotePlace = where.startsWith(PROJECT_PREFIX)
    ? { kind: 'project', slug: where.slice(PROJECT_PREFIX.length) }
    : where === 'context'
      ? { kind: 'context' }
      : { kind: 'memory' };
  const target = notePath(placeFolder(place), name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!target) return setError(t('brain.name.required'));
    if (pathExists(target, paths)) return setError(t('brain.name.taken'));
    setBusy(true);
    try {
      // No `mtime`: this creates the note.
      const created = await api.saveNote({ path: target, body: `# ${name.trim()}\n\n` });
      toast(t('brain.new.done'), 'success');
      onCreated(created);
    } catch (err) {
      setError(failureText(err, t('brain.new.failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t('brain.new.title')}
      description={t('brain.new.description')}
      maxWidthClassName="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="brain-new-form" disabled={busy}>
            {busy ? t('common.saving') : t('brain.new.create')}
          </Button>
        </>
      }
    >
      <form id="brain-new-form" onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label={t('brain.name.label')} error={error ?? undefined} hint={target ? t('brain.name.file', { path: target }) : undefined}>
          {(ids) => (
            <Input
              {...ids}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder={t('brain.new.namePlaceholder')}
              data-autofocus
              autoComplete="off"
              maxLength={120}
            />
          )}
        </Field>
        <Field label={t('brain.new.where')} hint={t(`brain.new.hint.${place.kind}`)}>
          {(ids) => (
            <Select
              {...ids}
              value={where}
              onChange={(e) => {
                setWhere(e.target.value);
                setError(null);
              }}
            >
              <option value="memory">{t('brain.new.place.memory')}</option>
              <option value="context">{t('brain.new.place.context')}</option>
              {projects.map((p) => (
                <option key={p.slug} value={`${PROJECT_PREFIX}${p.slug}`}>
                  {t('brain.new.place.project', { name: p.name })}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </form>
    </Modal>
  );
}
