import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, FileText, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import type { ProjectDocument, RemoteFile } from '@/lib/types';
import {
  MAX_FILE_MB,
  addRemoteFile,
  createRemoteSearch,
  documentType,
  failureReason,
  type FailureReason,
  type RemoteProvider,
  type RemoteSearchState,
} from './documents';

interface RemoteFilePickerProps {
  /** Which drive to browse; `null` keeps the dialog closed. */
  provider: RemoteProvider | null;
  projectId: string;
  onClose: () => void;
  onAdded: (document: ProjectDocument) => void;
}

/** Find a file in Google Drive or OneDrive and add it to the project. */
export function RemoteFilePicker({ provider, projectId, onClose, onAdded }: RemoteFilePickerProps) {
  const { t } = useI18n();
  // The service shown stays put while the dialog animates out.
  const [shown, setShown] = useState<RemoteProvider>(provider ?? 'google');
  if (provider && provider !== shown) setShown(provider);
  const service = t(`projects.remote.service.${shown}`);

  return (
    <Modal
      open={!!provider}
      onClose={onClose}
      title={t('projects.remote.title', { service })}
      description={t('projects.remote.description')}
      maxWidthClassName="max-w-xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('projects.remote.done')}
        </Button>
      }
    >
      {/* Mounted only while open, so each opening starts from a fresh search. */}
      <PickerBody key={shown} provider={shown} service={service} projectId={projectId} onAdded={onAdded} />
    </Modal>
  );
}

type AddState = { status: 'adding' } | { status: 'added' } | { status: 'failed'; reason: FailureReason };

function PickerBody({ provider, service, projectId, onAdded }: {
  provider: RemoteProvider;
  service: string;
  projectId: string;
  onAdded: (document: ProjectDocument) => void;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<RemoteSearchState>({ status: 'loading' });
  const [adds, setAdds] = useState<Record<string, AddState>>({});
  const search = useRef<ReturnType<typeof createRemoteSearch> | null>(null);

  useEffect(() => {
    const controller = createRemoteSearch(provider, setState);
    search.current = controller;
    controller.searchNow('');
    return () => controller.dispose();
  }, [provider]);

  const add = async (file: RemoteFile) => {
    setAdds((prev) => ({ ...prev, [file.id]: { status: 'adding' } }));
    try {
      const document = await addRemoteFile(projectId, provider, file);
      setAdds((prev) => ({ ...prev, [file.id]: { status: 'added' } }));
      onAdded(document);
    } catch (err) {
      setAdds((prev) => ({ ...prev, [file.id]: { status: 'failed', reason: failureReason(err) } }));
    }
  };

  const notConnected = state.status === 'failed' && state.reason === 'notConnected';

  return (
    <div className="space-y-4">
      {!notConnected && (
        <Field label={t('projects.remote.searchLabel', { service })}>
          {(ids) => (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-subtle" aria-hidden />
              <Input
                {...ids}
                type="search"
                data-autofocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  search.current?.search(e.target.value);
                }}
                placeholder={t('projects.remote.searchPlaceholder')}
                className="pl-9"
                autoComplete="off"
              />
            </div>
          )}
        </Field>
      )}

      <div aria-live="polite" className="min-h-40">
        {state.status === 'loading' && (
          <div className="flex justify-center py-10">
            <Spinner label={t('projects.remote.searching')} />
          </div>
        )}

        {notConnected && (
          <Notice tone="warning">
            <p className="font-medium">{t('projects.remote.notConnected', { service })}</p>
            <p className="mt-1">{t('projects.remote.notConnectedHint')}</p>
            <Link
              to="/connections"
              className="mt-2 inline-block rounded font-medium underline underline-offset-2"
            >
              {t('projects.remote.goToConnections')}
            </Link>
          </Notice>
        )}

        {state.status === 'failed' && !notConnected && (
          <Notice
            tone="danger"
            action={
              <Button variant="secondary" size="sm" onClick={() => search.current?.searchNow()}>
                {t('common.retry')}
              </Button>
            }
          >
            {state.reason === 'offline' ? t('common.unavailableHint') : t('projects.remote.searchError', { service })}
          </Notice>
        )}

        {state.status === 'ready' && state.files.length === 0 && (
          <EmptyState icon={<FileText className="h-5 w-5" />} title={t('projects.remote.empty')} className="py-8">
            {state.query ? t('projects.remote.emptyQueryHint') : t('projects.remote.emptyHint', { service })}
          </EmptyState>
        )}

        {state.status === 'ready' && state.files.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {state.files.map((file) => {
              const adding = adds[file.id];
              const modified = file.modified ? new Date(file.modified) : null;
              const details = [
                t(`projects.docs.type.${documentType(file)}`),
                modified && !Number.isNaN(modified.getTime())
                  ? t('projects.remote.modified', {
                      date: modified.toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }),
                    })
                  : null,
              ].filter(Boolean);
              return (
                <li key={file.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{file.name}</p>
                    <p
                      className={
                        adding?.status === 'failed' ? 'text-xs text-danger-text' : 'text-xs text-fg-muted'
                      }
                      role={adding?.status === 'failed' ? 'alert' : undefined}
                    >
                      {adding?.status === 'failed'
                        ? t(`projects.docs.fail.${adding.reason}`, { mb: MAX_FILE_MB })
                        : details.join(' · ')}
                    </p>
                  </div>
                  {adding?.status === 'added' ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-accent-text">
                      <Check className="h-4 w-4" aria-hidden /> {t('projects.remote.added')}
                    </span>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={adding?.status === 'adding'}
                      onClick={() => void add(file)}
                      aria-label={t('projects.remote.addOf', { name: file.name })}
                    >
                      {adding?.status === 'adding' ? (
                        <>
                          <Spinner className="h-3.5 w-3.5" /> {t('projects.remote.adding')}
                        </>
                      ) : (
                        t('projects.remote.add')
                      )}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
