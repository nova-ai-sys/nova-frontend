import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { DocumentEditor } from './DocumentEditor';
import { useLeaveGuard } from './leaveGuard';
import { brainHref, NoteDocument, type SaveOutcome } from './noteDocument';

type DocumentKey = 'instructions' | 'profile';

/** Whether a document has changes that are not saved, as React state. */
function useDirty(document: NoteDocument): boolean {
  return useSyncExternalStore(
    document.subscribe,
    () => document.dirty,
    () => false,
  );
}

/**
 * Personalisation: the initial prompt (`instructions.md`) and the profile
 * (`profile.md`), two brain notes edited as Markdown.
 *
 * Route: `/personalisation`. Strings in `lib/locales/perso.ts`. Each note is a
 * `NoteDocument`, which reads and writes through `getNote` / `saveNote` and
 * echoes `mtime` back; a 409 means the file changed on disk.
 */
export function PersonalisationPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [documents] = useState(() => ({
    instructions: new NoteDocument('instructions.md'),
    profile: new NoteDocument('profile.md'),
  }));
  const [active, setActive] = useState<DocumentKey>('instructions');
  /** A navigation held back because of unsaved changes. */
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  const dirty = { instructions: useDirty(documents.instructions), profile: useDirty(documents.profile) };
  const anyDirty = dirty.instructions || dirty.profile;
  const current = documents[active];

  useEffect(() => {
    void documents.instructions.load();
    void documents.profile.load();
  }, [documents]);

  useLeaveGuard(anyDirty, (proceed) => setPendingLeave(() => proceed));

  const report = useCallback(
    (outcome: SaveOutcome) => {
      if (outcome === 'saved') toast(t('common.saved'), 'success');
      else if (outcome === 'failed') toast(t('perso.saveFailed'), 'error');
    },
    [toast, t],
  );

  const save = useCallback(() => void current.save().then(report), [current, report]);

  // ⌘/Ctrl+S anywhere on the screen saves the document in view.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save]);

  const tabLabel = (key: DocumentKey) =>
    dirty[key] ? t('perso.tabUnsaved', { name: t(`perso.${key}.title`) }) : t(`perso.${key}.title`);

  const examples = [1, 2, 3].map((n) => t(`perso.${active}.example${n}`));

  return (
    <Page
      title={t('perso.title')}
      description={t('perso.subtitle')}
      width="default"
      toolbar={
        <Tabs<DocumentKey>
          label={t('perso.documents')}
          value={active}
          onChange={setActive}
          options={[
            { value: 'instructions', label: tabLabel('instructions') },
            { value: 'profile', label: tabLabel('profile') },
          ]}
        />
      }
    >
      <section aria-label={t(`perso.${active}.title`)}>
        <p className="max-w-2xl text-sm text-fg-muted">{t(`perso.${active}.help`)}</p>
        <details className="mt-2 max-w-2xl text-sm text-fg-muted">
          <summary className="cursor-pointer rounded font-medium text-accent-text hover:underline">
            {t('perso.examples')}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {examples.map((example) => (
              <li key={example}>{example}</li>
            ))}
          </ul>
        </details>
        {active === 'profile' && <p className="mt-2 max-w-2xl text-sm text-fg-muted">{t('perso.profile.learnt')}</p>}

        <div className="mt-4">
          <DocumentEditor
            key={active}
            document={current}
            label={t(`perso.${active}.title`)}
            placeholder={t(`perso.${active}.placeholder`)}
            onSave={save}
            onOverwrite={() => void current.overwrite().then(report)}
            onLinkClick={(target) => navigate(brainHref(target))}
          />
        </div>

        <p className="mt-3 text-xs text-fg-subtle">
          {t('perso.plainFiles', { file: current.path })} {t('perso.shortcut')}
        </p>
      </section>

      {pendingLeave && (
        <ConfirmDialog
          open
          onClose={() => setPendingLeave(null)}
          onConfirm={() => {
            const proceed = pendingLeave;
            setPendingLeave(null);
            proceed();
          }}
          title={t('perso.leaveTitle')}
          confirmLabel={t('perso.leaveConfirm')}
          danger
        >
          <p>{t('perso.leaveBody')}</p>
        </ConfirmDialog>
      )}
    </Page>
  );
}
