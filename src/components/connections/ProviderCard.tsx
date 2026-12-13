import { useCallback, useId, useRef, useState, type ReactElement } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleDot,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Mail,
  type LucideIcon,
} from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { GitHubIcon, GoogleIcon, MicrosoftIcon } from '@/components/ui/BrandIcons';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Badge, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { disconnectProvider } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { ConnectionProvider, ConnectionStatus } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DeviceCodePanel } from './DeviceCodePanel';
import { ProviderSetup } from './ProviderSetup';
import { CAPABILITIES, accountLabel, explainError, signInMethod, type Capability } from './signIn';
import { useDeviceSignIn, usePopupSignIn } from './useSignIn';

const PROVIDER_ICONS: Record<ConnectionProvider, (p: { className?: string; mono?: boolean }) => ReactElement> = {
  google: GoogleIcon,
  microsoft: MicrosoftIcon,
  github: GitHubIcon,
};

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
}

/** One service: what connecting it gives NOVA, who is signed in, and the way in or out. */
export function ProviderCard({ conn, onChanged }: ProviderCardProps) {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const service = conn.label;
  const Icon = PROVIDER_ICONS[conn.provider];
  const method = signInMethod(conn);
  const account = accountLabel(conn);

  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedId = useId();
  const advancedToggle = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const announceConnected = useCallback(() => {
    toast(t('connections.connected', { service }), 'success');
  }, [toast, t, service]);

  const popup = usePopupSignIn(conn.provider, () => {
    // The flow already re-read the connections to find this out.
    popup.reset();
    announceConnected();
  });

  const device = useDeviceSignIn(() => {
    void onChanged().finally(() => {
      device.reset();
      announceConnected();
    });
  });

  const disconnect = async () => {
    setDisconnecting(true);
    setDisconnectError(null);
    try {
      await disconnectProvider(conn.provider);
      popup.reset();
      device.reset();
      await onChanged();
      toast(t('connections.disconnected', { service }), 'success');
    } catch (err) {
      setDisconnectError(explainError(err, t, 'connections.error.disconnect'));
    } finally {
      setDisconnecting(false);
      setConfirming(false);
    }
  };

  const signInLabel = t('connections.signIn', { service });

  /** The part of the card that gets the user signed in. */
  const renderSignIn = () => {
    if (method === 'setup_required') {
      return (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">{t('connections.signIn.setupRequired', { service })}</p>
          {!advancedOpen && (
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => {
                setAdvancedOpen(true);
                // This button goes away once the section is open; hand the
                // keyboard focus to the control that now owns it.
                advancedToggle.current?.focus();
              }}
            >
              {t('connections.signIn.setupAction')}
            </Button>
          )}
        </div>
      );
    }

    if (method === 'device') {
      const state = device.state;
      if (state.phase === 'waiting') {
        return (
          <DeviceCodePanel
            service={service}
            userCode={state.userCode}
            verificationUri={state.verificationUri}
            secondsLeft={state.secondsLeft}
            onRestart={device.start}
            onCancel={device.reset}
          />
        );
      }
      if (state.phase === 'connected') return <Finishing />;
      const ended = state.phase === 'expired' || state.phase === 'denied';
      return (
        <div className="space-y-3">
          {ended && state.reason && (
            // The API ended it for a reason of its own; "ran out of time" would be wrong.
            <Notice tone="warning" role="alert">{t('connections.code.stopped', { service, reason: state.reason })}</Notice>
          )}
          {state.phase === 'expired' && !state.reason && (
            <Notice tone="warning" role="alert">{t('connections.code.expired')}</Notice>
          )}
          {state.phase === 'denied' && !state.reason && (
            <Notice tone="warning" role="alert">{t('connections.code.denied', { service })}</Notice>
          )}
          {state.phase === 'failed' && (
            <Notice tone="danger">{explainError(state.error, t, 'connections.error.signIn')}</Notice>
          )}
          <SignInButton
            label={ended ? t('connections.code.restart') : signInLabel}
            busy={state.phase === 'starting'}
            icon={<Icon mono className="h-4 w-4" />}
            onClick={device.start}
            note={t('connections.signIn.codeNote', { service })}
          />
        </div>
      );
    }

    const state = popup.state;
    if (state.phase === 'waiting') {
      return (
        <div className="space-y-3 rounded-xl border border-line bg-muted p-4">
          <p role="status" className="flex items-start gap-2 text-sm text-fg">
            {!state.blocked && <Spinner className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t(state.blocked ? 'connections.signIn.blocked' : 'connections.signIn.waiting', { service })}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={state.url}
              target="_blank"
              rel="noreferrer"
              className={cn(
                'inline-flex items-center gap-1.5 text-sm font-medium',
                state.blocked
                  ? 'h-9 w-full justify-center rounded-lg bg-accent px-4 text-accent-fg hover:bg-accent-hover sm:w-auto'
                  : 'text-accent-text underline-offset-2 hover:underline',
              )}
            >
              {state.blocked ? t('connections.signIn.openPage', { service }) : t('connections.signIn.reopen')}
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
    if (state.phase === 'connected') return <Finishing />;
    return (
      <div className="space-y-3">
        {state.phase === 'timedOut' && <Notice tone="warning" role="alert">{t('connections.signIn.timedOut')}</Notice>}
        {state.phase === 'failed' && (
          <Notice tone="danger">{explainError(state.error, t, 'connections.error.signIn')}</Notice>
        )}
        <SignInButton
          label={signInLabel}
          busy={state.phase === 'starting'}
          icon={<Icon mono className="h-4 w-4" />}
          onClick={() => popup.start(lang)}
          note={t('connections.signIn.popupNote', { service })}
        />
      </div>
    );
  };

  return (
    <Card className="p-4 sm:p-5">
      <section aria-labelledby={titleId} className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-fg"
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 id={titleId} className="text-base font-semibold text-fg">
                {service}
              </h2>
              {conn.connected ? (
                <Badge tone="accent">
                  <Check className="h-3 w-3" aria-hidden />
                  {t('connections.status.connected')}
                </Badge>
              ) : (
                <Badge>{t('connections.status.notConnected')}</Badge>
              )}
            </div>
            {conn.connected && (
              <p className="mt-0.5 break-words text-sm text-fg-muted">
                {account ? t('connections.signedInAs', { account }) : t('connections.signedIn')}
              </p>
            )}
          </div>
          {conn.connected && (
            <Button
              variant="secondary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => setConfirming(true)}
            >
              {t('connections.disconnect')}
            </Button>
          )}
        </div>

        <div>
          <p className="text-sm text-fg-muted">
            {t(conn.connected ? 'connections.can.connected' : 'connections.can.notConnected')}
          </p>
          <ul className="mt-2 space-y-1.5">
            {CAPABILITIES[conn.provider].map((capability) => {
              const CapabilityIcon = CAPABILITY_ICONS[capability];
              return (
                <li key={capability} className="flex items-start gap-2.5 text-sm text-fg">
                  <CapabilityIcon className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
                  <span>{t(`connections.can.${conn.provider}.${capability}`)}</span>
                </li>
              );
            })}
          </ul>
        </div>

        {disconnectError && <Notice tone="danger">{disconnectError}</Notice>}

        {conn.connected ? (
          <Button variant="secondary" className="w-full sm:hidden" onClick={() => setConfirming(true)}>
            {t('connections.disconnect')}
          </Button>
        ) : (
          renderSignIn()
        )}

        <div className="border-t border-line pt-3">
          <button
            ref={advancedToggle}
            type="button"
            aria-expanded={advancedOpen}
            aria-controls={advancedId}
            onClick={() => setAdvancedOpen((open) => !open)}
            className="-mx-1.5 flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-fg-muted transition-colors hover:text-fg"
          >
            <ChevronDown
              className={cn('h-4 w-4 transition-transform', advancedOpen ? '' : '-rotate-90')}
              aria-hidden
            />
            {t('connections.advanced.toggle')}
          </button>
          <div id={advancedId} hidden={!advancedOpen} className="mt-3">
            {advancedOpen && <ProviderSetup conn={conn} onChanged={onChanged} />}
          </div>
        </div>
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

/** The single primary action of a card that is not connected, with what it does underneath. */
function SignInButton({ label, busy, icon, onClick, note }: {
  label: string;
  busy: boolean;
  icon: ReactElement;
  onClick: () => void;
  note: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <Button className="w-full sm:w-auto" onClick={onClick} disabled={busy} aria-busy={busy || undefined}>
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
