import { useSyncExternalStore } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { MarkdownEditor } from '@/components/ui/MarkdownEditor';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { NoteDocument } from './noteDocument';

interface DocumentEditorProps {
  document: NoteDocument;
  /** Accessible name of the text field. */
  label: string;
  placeholder: string;
  onSave: () => void;
  onOverwrite: () => void;
  onLinkClick: (target: string) => void;
}

/** The editor of one personalisation note, with its loading, error and conflict states. */
export function DocumentEditor({ document, label, placeholder, onSave, onOverwrite, onLinkClick }: DocumentEditorProps) {
  const { t } = useI18n();
  const state = useSyncExternalStore(document.subscribe, document.getState, document.getState);
  const dirty = state.draft !== state.saved;

  if (state.phase === 'loading') {
    return (
      <div className="flex justify-center py-16">
        <Spinner label={t('common.loading')} />
      </div>
    );
  }

  if (state.phase === 'unavailable') {
    return (
      <EmptyState
        title={t('common.unavailable')}
        action={
          <Button variant="secondary" onClick={() => void document.load()}>
            <RefreshCw className="h-4 w-4" aria-hidden /> {t('common.retry')}
          </Button>
        }
      >
        {t('common.unavailableHint')}
      </EmptyState>
    );
  }

  if (state.phase === 'error') {
    return (
      <Notice
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={() => void document.load()}>
            {t('common.retry')}
          </Button>
        }
      >
        {errorMessage(state.error, t('perso.loadFailed'))}
      </Notice>
    );
  }

  return (
    <div className="space-y-3">
      {state.conflict && (
        <Notice tone="warning" role="alert">
          <p className="font-medium">{t('perso.conflictTitle')}</p>
          <p className="mt-1">{t('perso.conflictBody')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void document.load()} disabled={state.saving}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t('perso.conflictReload')}
            </Button>
            <Button variant="ghost" size="sm" onClick={onOverwrite} disabled={state.saving}>
              {t('perso.conflictKeepMine')}
            </Button>
          </div>
        </Notice>
      )}

      {!state.conflict && state.error != null && (
        <Notice tone="danger">{errorMessage(state.error, t('perso.saveFailed'))}</Notice>
      )}

      <MarkdownEditor
        value={state.draft}
        onChange={(value) => document.setDraft(value)}
        label={label}
        placeholder={placeholder}
        onLinkClick={onLinkClick}
        className="h-[60vh] min-h-80"
        toolbar={
          <>
            <span className="text-xs text-fg-muted" role="status">
              {state.saving ? t('common.saving') : dirty ? t('common.unsavedChanges') : t('perso.allSaved')}
            </span>
            <Button size="sm" onClick={onSave} disabled={!dirty || state.saving || state.conflict}>
              <Save className="h-3.5 w-3.5" aria-hidden /> {t('common.save')}
            </Button>
          </>
        }
      />
    </div>
  );
}
