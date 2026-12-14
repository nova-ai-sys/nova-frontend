import { useCallback, useEffect, useState } from 'react';
import { LockKeyhole, Plug, RefreshCw } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useConnections } from '@/hooks/useConnections';
import { useI18n } from '@/lib/i18n';
import { ProviderCard } from './ProviderCard';

/**
 * Connections. Route: `/connections`. Strings in `lib/locales/connections.ts`.
 *
 * One card per service (`ProviderCard`) with a single way in, chosen by the
 * API's `ConnectionStatus.sign_in`:
 * - `pkce`: `getAuthorizeUrl` opens the service's own page in a window, then
 *   the connections are re-read until the service is connected (`popupFlow`);
 * - `device` (GitHub): `startGitHubDeviceFlow` gives a code to type there and
 *   `getGitHubDeviceStatus` is checked until it settles (`deviceFlow`);
 * - `setup_required`: this copy of NOVA has no client id for the service yet,
 *   so the card says it is coming soon and offers nothing to press.
 *
 * A sign-in that succeeds plays a short confirmation on its card and is
 * announced once through the polite live region at the end of the page.
 *
 * The list itself comes from `useConnections`, shared with the sidebar, so a
 * sign-in here re-tints the service marks there.
 */
export function ConnectionsPage() {
  const { t } = useI18n();
  const { connections, ok, refresh } = useConnections();
  // The shared store starts empty and "not ok"; only after one answer (or one
  // failure) do we know which of loading / offline / empty this is.
  const [settled, setSettled] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    let alive = true;
    void refresh().finally(() => {
      if (alive) setSettled(true);
    });
    return () => {
      alive = false;
    };
  }, [refresh]);

  // Both the sign-in window and the GitHub app-registration window say they
  // are done through postMessage, when they share this page's origin.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if ((event.data as { source?: unknown } | null)?.source !== 'nova-oauth') return;
      void refresh();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refresh]);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }, [refresh]);

  const retryButton = (
    <Button variant="secondary" size="sm" onClick={retry} disabled={retrying}>
      <RefreshCw className={retrying ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden />
      {t('common.retry')}
    </Button>
  );

  let body;
  if (connections.length > 0) {
    body = (
      <>
        {!ok && settled && (
          <Notice tone="warning" className="mb-4" action={retryButton}>
            {t('connections.stale')}
          </Notice>
        )}
        <ul className="space-y-4">
          {connections.map((conn) => (
            <li key={conn.provider}>
              <ProviderCard conn={conn} onChanged={refresh} onAnnounce={setAnnouncement} />
            </li>
          ))}
        </ul>
        <p className="mt-6 flex items-start gap-2 px-1 text-xs leading-relaxed text-fg-subtle">
          <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{t('connections.privacy')}</span>
        </p>
      </>
    );
  } else if (!settled) {
    body = (
      <div className="flex justify-center py-16">
        <Spinner label={t('common.loading')} />
      </div>
    );
  } else if (!ok) {
    body = (
      <EmptyState icon={<Plug className="h-5 w-5" />} title={t('connections.offline.title')} action={retryButton}>
        {t('connections.offline.hint')}
      </EmptyState>
    );
  } else {
    body = (
      <EmptyState icon={<Plug className="h-5 w-5" />} title={t('connections.empty.title')}>
        {t('connections.empty.hint')}
      </EmptyState>
    );
  }

  return (
    <Page title={t('connections.title')} description={t('connections.subtitle')} width="narrow">
      {body}
      <p role="status" aria-live="polite" className="sr-only" data-connections-live>
        {announcement}
      </p>
    </Page>
  );
}
