import { useCallback, useEffect, useId, useReducer, useRef, useState, type ReactElement, type Ref } from 'react';
import { CalendarDays, Check, CircleDot, ExternalLink, FolderOpen, GitBranch, Mail, RefreshCw, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Badge, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { disconnectProvider } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { ConnectionStatus } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DeviceCodePanel } from './DeviceCodePanel';
import { PROVIDER_ICONS, brandStyle } from './brand';
import { ProviderMark } from './ProviderMark';
import { CELEBRATION_MS, celebration, missingServices, serviceRows, type ServiceRow } from './services';
import { accountLabel, explainError, signInMethod, type Capability, type Translate } from './signIn';
import { useDeviceSignIn, usePopupSignIn } from './useSignIn';

const CAPABILITY_ICONS: Record<Capability, LucideIcon> = {
  mail: Mail,
  calendar: CalendarDays,
  files: FolderOpen,
  repos: GitBranch,
  issues: CircleDot,
};

interface ProviderCardProps {
  conn: ConnectionStatus;
  /** Re-read the connections after something changed. */
  onChanged: () => Promise<unknown>;
  /** Say something through the page's polite live region. */
  onAnnounce?: (message: string) => void;
}

/**
 * One service: who is signed in, which of its services NOVA may use and what
 * for, and the way in or out. A sign-in that succeeds here plays a short
 * confirmation once (`celebration` in `services.ts`).
 */
export function ProviderCard({ conn, onChanged, onAnnounce }: ProviderCardProps) {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const service = conn.label;
  const Icon = PROVIDER_ICONS[conn.provider];
  const method = signInMethod(conn);
  const account = accountLabel(conn);
  const rows = serviceRows(conn);
  const titleId = useId();

  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  // Set when the provider did not confirm it removed NOVA's access: the page
  // where the user can do it themselves.
  const [manageUrl, setManageUrl] = useState<string | null>(null);
  // The Disconnect button goes away with the connection; the keyboard focus
  // moves on to the sign-in button that takes its place.
  const signInRef = useRef<HTMLButtonElement>(null);
  const [refocus, setRefocus] = useState(false);
  useEffect(() => {
    if (refocus && !conn.connected) {
      signInRef.current?.focus();
      setRefocus(false);
    }
  }, [refocus, conn.connected]);

  const [phase, dispatch] = useReducer(celebration, 'idle');
  const celebrating = phase === 'playing';

  useEffect(() => {
    dispatch({ type: 'sync', connected: conn.connected });
  }, [conn.connected, phase]);

  useEffect(() => {
    if (!celebrating) return;
    onAnnounce?.(t('connections.connected', { service }));
    const timer = window.setTimeout(() => dispatch({ type: 'finished' }), CELEBRATION_MS);
    return () => window.clearTimeout(timer);
    // Announce once per celebration, not on every language or callback change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrating]);

  const popup = usePopupSignIn(conn.provider, () => {
    // The flow already re-read the connections to find this out.
    popup.reset();
    dispatch({ type: 'signedIn' });
  });

  const device = useDeviceSignIn(() => {
    void onChanged().finally(() => {
      device.reset();
      dispatch({ type: 'signedIn' });
    });
  });

  const startSignIn = useCallback(() => {
    setManageUrl(null);
    if (method === 'device') device.start();
    else popup.start(lang);
  }, [method, device, popup, lang]);

  const disconnect = async () => {
    setDisconnecting(true);
    setDisconnectError(null);
    setManageUrl(null);
    try {
      const result = await disconnectProvider(conn.provider);
      popup.reset();
      device.reset();
      setRefocus(true);
      await onChanged();
      const revoked = result?.revoked === true;
      if (!revoked && result?.manage_url) setManageUrl(result.manage_url);
      toast(t(revoked ? 'connections.revoked' : 'connections.disconnected', { service }), 'success');
    } catch (err) {
      setDisconnectError(explainError(err, t, 'connections.error.disconnect'));
    } finally {
      setDisconnecting(false);
      setConfirming(false);
    }
  };

  const soon = method === 'setup_required' && !conn.connected;
  const state = soon ? 'soon' : conn.connected ? 'connected' : 'disconnected';

  /** A sign-in under way or just ended: the code, the waiting window, or why it stopped. */
  const flowPanel = (): ReactElement | null => {
    if (method === 'device') {
      const s = device.state;
      if (s.phase === 'waiting') {
        return (
          <DeviceCodePanel
            service={service}
            userCode={s.userCode}
            verificationUri={s.verificationUri}
            secondsLeft={s.secondsLeft}
            onRestart={device.start}
            onCancel={device.reset}
          />
        );
      }
      if (s.phase === 'connected') return <Finishing />;
      if (s.phase === 'expired' || s.phase === 'denied') {
        // The API ended it for a reason of its own; "ran out of time" would be wrong.
        const text = s.reason
          ? t('connections.code.stopped', { service, reason: s.reason })
          : t(s.phase === 'expired' ? 'connections.code.expired' : 'connections.code.denied', { service });
        return <Notice tone="warning" role="alert">{text}</Notice>;
      }
      if (s.phase === 'failed') return <Notice tone="danger">{explainError(s.error, t, 'connections.error.signIn')}</Notice>;
      return null;
    }

    const s = popup.state;
    if (s.phase === 'waiting') {
      return (
        <div className="space-y-3 rounded-xl border border-line bg-muted p-4">
          <p role="status" className="flex items-start gap-2 text-sm text-fg">
            {!s.blocked && <Spinner className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t(s.blocked ? 'connections.signIn.blocked' : 'connections.signIn.waiting', { service })}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className={cn(
                'inline-flex items-center gap-1.5 text-sm font-medium',
                s.blocked
                  ? 'h-9 w-full justify-center rounded-lg bg-accent px-4 text-accent-fg hover:bg-accent-hover sm:w-auto'
                  : 'text-accent-text underline-offset-2 hover:underline',
              )}
            >
              {s.blocked ? t('connections.signIn.openPage', { service }) : t('connections.signIn.reopen')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">({t('connections.signIn.newTab')})</span>
            </a>
            <Button variant="ghost" size="sm" onClick={popup.reset}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      );
    }
    if (s.phase === 'connected') return <Finishing />;
    if (s.phase === 'timedOut') return <Notice tone="warning" role="alert">{t('connections.signIn.timedOut')}</Notice>;
    if (s.phase === 'failed') return <Notice tone="danger">{explainError(s.error, t, 'connections.error.signIn')}</Notice>;
    return null;
  };

  const flowPhase = method === 'device' ? device.state.phase : popup.state.phase;
  const flowBusy = flowPhase === 'starting' || flowPhase === 'waiting' || flowPhase === 'connected';
  const panel = soon ? null : flowPanel();
  /** The panel replaces the sign-in button while it is the way forward. */
  const panelOwnsAction = flowPhase === 'waiting' || flowPhase === 'connected';

  const missing = missingServices(rows);

  const connectedActions = (className?: string) => (
    <div className={cn('flex items-center gap-2', className)}>
      <Button
        variant="secondary"
        size="sm"
        onClick={startSignIn}
        disabled={flowBusy}
        aria-label={t('connections.reconnect.label', { service })}
        className="flex-1 sm:flex-none"
      >
        {flowPhase === 'starting' ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
        {t('connections.reconnect')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setConfirming(true)}
        aria-label={t('connections.disconnect.label', { service })}
        className="flex-1 hover:text-danger-text sm:flex-none"
      >
        {t('connections.disconnect')}
      </Button>
    </div>
  );

  return (
    <Card className="overflow-hidden shadow-card">
      <section
        aria-labelledby={titleId}
        data-state={state}
        data-celebrating={celebrating || undefined}
        className="provider-card rounded-[inherit]"
        style={brandStyle(conn.provider)}
      >
        <header className={cn('flex gap-4 px-4 pb-4 pt-5 sm:px-5', state === 'disconnected' ? 'items-center' : 'items-start')}>
          <ProviderMark provider={conn.provider} connected={conn.connected} celebrating={celebrating} muted={soon} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 id={titleId} className="text-base font-semibold tracking-tight text-fg">
                {service}
              </h2>
              <StatusBadge state={state} t={t} />
            </div>
            {state !== 'disconnected' && (
              <p className="mt-0.5 break-words text-sm text-fg-muted">
                {soon ? (
                  t('connections.soon', { service })
                ) : account ? (
                  <>
                    {t('connections.signedInAs', { account: '' }).trim()}{' '}
                    <span className="font-medium text-fg">{account}</span>
                  </>
                ) : (
                  t('connections.signedIn')
                )}
              </p>
            )}
          </div>
          {conn.connected && connectedActions('hidden shrink-0 sm:flex')}
        </header>

        {!soon && (
          <div key={state} className="conn-fade flex flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-muted">
                {t(conn.connected ? 'connections.can.connected' : 'connections.can.notConnected')}
              </h3>
              <ServiceList rows={rows} provider={conn.provider} t={t} />
              {missing.length > 0 && (
                <p className="mt-2 text-xs text-fg-muted">
                  {t('connections.service.missing', {
                    service,
                    services: missing
                      .map((c) => t(`connections.service.${conn.provider}.${c}`))
                      .join(lang === 'es' ? ' y ' : ' and '),
                  })}
                </p>
              )}
            </div>

            {disconnectError && <Notice tone="danger">{disconnectError}</Notice>}
            {manageUrl && !conn.connected && <RevokeNotice service={service} url={manageUrl} t={t} />}
            {panel}

            {!conn.connected && !panelOwnsAction && (
              <SignInButton
                buttonRef={signInRef}
                label={
                  method === 'device' && (flowPhase === 'expired' || flowPhase === 'denied')
                    ? t('connections.code.restart')
                    : t('connections.signIn', { service })
                }
                busy={flowPhase === 'starting'}
                icon={<Icon mono className="h-4 w-4" />}
                onClick={startSignIn}
                note={t(method === 'device' ? 'connections.signIn.codeNote' : 'connections.signIn.popupNote', { service })}
              />
            )}

            {conn.connected && connectedActions('sm:hidden')}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={disconnect}
        title={t('connections.disconnect.title', { service })}
        confirmLabel={t('connections.disconnect')}
        danger
        busy={disconnecting}
      >
        <p>{t('connections.disconnect.body', { service })}</p>
        <p>{t('connections.disconnect.note', { service })}</p>
      </ConfirmDialog>
    </Card>
  );
}

/** After a disconnect the provider did not confirm: where to remove NOVA's access by hand. */
export function RevokeNotice({ service, url, t }: { service: string; url: string; t: Translate }) {
  return (
    <Notice tone="warning" role="status">
      {t('connections.revoke.notDone', { service })}{' '}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
      >
        {t('connections.revoke.link', { service })}
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </Notice>
  );
}

function StatusBadge({ state, t }: { state: 'connected' | 'disconnected' | 'soon'; t: Translate }) {
  if (state === 'connected') {
    return (
      <Badge tone="accent">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
        {t('connections.status.connected')}
      </Badge>
    );
  }
  return <Badge>{t(state === 'soon' ? 'connections.status.soon' : 'connections.status.notConnected')}</Badge>;
}

/** The provider's services as rows: icon, name, what NOVA does with it, and whether it is allowed. */
function ServiceList({ rows, provider, t }: { rows: ServiceRow[]; provider: ConnectionStatus['provider']; t: Translate }) {
  return (
    <ul className="service-list divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {rows.map((row) => {
        const ServiceIcon = CAPABILITY_ICONS[row.capability];
        return (
          <li
            key={row.capability}
            className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5"
          >
            <span className="service-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" aria-hidden>
              <ServiceIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-fg">{t(`connections.service.${provider}.${row.capability}`)}</span>
              <span className="block text-[13px] leading-snug text-fg-muted">{t(`connections.can.${provider}.${row.capability}`)}</span>
            </span>
            {row.allowed === true && (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-accent-text">
                <Check className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">{t('connections.service.allowed')}</span>
                <span className="sr-only sm:hidden">{t('connections.service.allowed')}</span>
              </span>
            )}
            {row.allowed === false && (
              <span className="shrink-0 text-xs text-fg-subtle">{t('connections.service.notAllowed')}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The single primary action of a card that is not connected, with what it does underneath. */
function SignInButton({ buttonRef, label, busy, icon, onClick, note }: {
  buttonRef?: Ref<HTMLButtonElement>;
  label: string;
  busy: boolean;
  icon: ReactElement;
  onClick: () => void;
  note: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <Button ref={buttonRef} className="w-full sm:w-auto" onClick={onClick} disabled={busy} aria-busy={busy || undefined}>
        {busy ? <Spinner className="h-4 w-4 text-accent-fg" /> : icon}
        {busy ? t('connections.signIn.starting') : label}
      </Button>
      <p className="text-xs text-fg-subtle">{note}</p>
    </div>
  );
}

/** Shown for the moment between the service saying yes and the card catching up. */
function Finishing() {
  const { t } = useI18n();
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
      <Spinner className="h-4 w-4" />
      {t('connections.signIn.finishing')}
    </p>
  );
}
