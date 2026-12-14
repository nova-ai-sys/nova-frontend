import { Link } from 'react-router-dom';
import { Check, CircleAlert, Folder, RefreshCw, X } from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import type { DriveImport, LinkedFolder } from '@/lib/types';
import { MAX_FILE_MB } from './documents';
import {
  canCancel,
  failureGroups,
  isRunning,
  progressPercent,
  skippedReasons,
  formatDay,
} from './driveState';
import type { useDriveImports } from './useDriveImports';

/** The imports of a project, running and finished, and its linked folders. */
export function DriveImports({
  imports,
}: {
  imports: ReturnType<typeof useDriveImports>;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { jobs, linked } = imports;
  const syncing = jobs.some(isRunning);
  if (jobs.length === 0 && linked.length === 0) return null;
  return (
    <section aria-label={t('projects.import.region')} className="space-y-3">
      {jobs.length > 0 && (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {jobs.map((job) => (
              <ImportRow
                key={job.id}
                job={job}
                onCancel={() => imports.cancel(job).catch(() => toast(t('projects.import.cancelError'), 'error'))}
                onDismiss={() => imports.dismiss(job)}
              />
            ))}
          </ul>
        </Card>
      )}
      {linked.length > 0 && (
        <LinkedFolders
          folders={linked}
          busy={syncing}
          onSync={(folder) => imports.syncAgain(folder).catch(() => toast(t('projects.import.syncError'), 'error'))}
          onUnlink={(folder) => imports.unlink(folder).catch(() => toast(t('projects.import.unlinkError'), 'error'))}
        />
      )}
    </section>
  );
}

function title(job: DriveImport, t: (key: string, vars?: Record<string, string | number>) => string): string {
  const name = job.label || t('projects.import.selection');
  switch (job.status) {
    case 'listing':
      return t('projects.import.listing', { name, found: job.found });
    case 'importing':
      return t('projects.import.importing', { name, done: job.done, total: job.total });
    case 'saving':
      return t('projects.import.saving', { name });
    case 'done':
      return t('projects.import.done', { name });
    case 'cancelled':
      return t('projects.import.cancelled', { name });
    default:
      return t('projects.import.failed', { name });
  }
}

/** One import: live progress while it runs, then what it did, skipped and could not read. */
export function ImportRow({ job, onCancel, onDismiss }: { job: DriveImport; onCancel: () => void; onDismiss: () => void }) {
  const { t } = useI18n();
  const running = isRunning(job);
  const percent = progressPercent(job);
  const name = job.label || t('projects.import.selection');
  const counts = [
    job.imported > 0
      ? job.imported === 1
        ? t('projects.import.importedOne')
        : t('projects.import.imported', { n: job.imported })
      : null,
    job.updated > 0
      ? job.updated === 1
        ? t('projects.import.updatedOne')
        : t('projects.import.updated', { n: job.updated })
      : null,
  ].filter(Boolean);
  return (
    <li className="px-4 py-3 text-sm" data-status={job.status}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
          {running && <Spinner className="h-4 w-4" />}
          {job.status === 'done' && <Check className="h-4 w-4 text-accent-text" />}
          {(job.status === 'failed' || job.status === 'cancelled') && <CircleAlert className="h-4 w-4 text-fg-muted" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-fg" aria-live={running ? 'polite' : undefined}>
            {title(job, t)}
          </p>
          {running && (
            <>
              {percent !== null && (
                <div
                  role="progressbar"
                  aria-label={title(job, t)}
                  aria-valuemin={0}
                  aria-valuemax={job.total || undefined}
                  aria-valuenow={job.done}
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none"
                    style={{ width: `${Math.max(percent, 2)}%` }}
                  />
                </div>
              )}
              {job.current && (
                <p className="mt-1 truncate text-xs text-fg-muted">
                  {/* While listing, the folder being looked in; then the file being read. */}
                  {job.status === 'listing' ? job.current : t('projects.import.current', { name: job.current })}
                </p>
              )}
            </>
          )}
          {!running && <ImportSummary job={job} counts={counts as string[]} />}
        </div>
        {canCancel(job) && (
          <Button variant="ghost" size="sm" onClick={onCancel} aria-label={t('projects.import.cancelOf', { name })}>
            {t('common.cancel')}
          </Button>
        )}
        {!running && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDismiss}
            aria-label={t('projects.import.dismissOf', { name })}
            title={t('projects.import.dismiss')}
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        )}
      </div>
    </li>
  );
}

function ImportSummary({ job, counts }: { job: DriveImport; counts: string[] }) {
  const { t } = useI18n();
  const lines: { text: string; tone?: 'danger' }[] = [];
  lines.push({ text: counts.length ? counts.join(' · ') : t('projects.import.nothing') });
  for (const { reason, n } of skippedReasons(job)) {
    const key = n === 1 ? `projects.import.skipOne.${reason}` : `projects.import.skip.${reason}`;
    lines.push({ text: t(key, { n, mb: MAX_FILE_MB, max: job.limits.max_files }) });
  }
  if (job.too_deep > 0) {
    const key = job.too_deep === 1 ? 'projects.import.tooDeepOne' : 'projects.import.tooDeep';
    lines.push({ text: t(key, { n: job.too_deep, depth: job.limits.max_depth }) });
  }
  for (const group of failureGroups(job)) {
    const more = group.n > group.names.length ? ` +${group.n - group.names.length}` : '';
    lines.push({
      text: `${group.n === 1 ? t('projects.import.failedCountOne') : t('projects.import.failedCount', { n: group.n })} (${t(`projects.import.fail.${group.reason}`)}): ${group.names.join(', ')}${more}`,
      tone: 'danger',
    });
  }
  return (
    <>
      <ul className="mt-1 space-y-0.5 text-xs">
        {lines.map((line, i) => (
          <li key={i} className={line.tone === 'danger' ? 'text-danger-text' : 'text-fg-muted'}>
            {line.text}
          </li>
        ))}
      </ul>
      {job.status === 'failed' && (
        <p className="mt-1 text-xs text-danger-text" role="alert">
          {job.error === 'not_connected' ? (
            <>
              {t('projects.import.error.not_connected')}{' '}
              <Link to="/connections" className="font-medium underline underline-offset-2">
                {t('projects.remote.goToConnections')}
              </Link>
            </>
          ) : (
            t('projects.import.error.other')
          )}
        </p>
      )}
    </>
  );
}

export function LinkedFolders({
  folders,
  busy,
  onSync,
  onUnlink,
}: {
  folders: readonly LinkedFolder[];
  busy: boolean;
  onSync: (folder: LinkedFolder) => void;
  onUnlink: (folder: LinkedFolder) => void;
}) {
  const { t, lang } = useI18n();
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-4 py-2.5">
        <h3 className="text-sm font-medium text-fg">{t('projects.import.linked')}</h3>
        <p className="mt-0.5 text-xs text-fg-muted">{t('projects.import.linkedHint')}</p>
      </div>
      <ul className="divide-y divide-line">
        {folders.map((folder) => {
          const synced = formatDay(folder.last_synced_at, lang);
          return (
            <li key={folder.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
              <Folder className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
              <span className="min-w-0 flex-1 basis-40">
                <span className="block truncate text-fg">{folder.name}</span>
                {synced && <span className="block text-xs text-fg-muted">{t('projects.import.lastSynced', { date: synced })}</span>}
              </span>
              <span className="flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => onSync(folder)}
                  aria-label={t('projects.import.syncOf', { name: folder.name })}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t('projects.import.syncAgain')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onUnlink(folder)}
                  aria-label={t('projects.import.unlinkOf', { name: folder.name })}
                >
                  {t('projects.import.unlink')}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
