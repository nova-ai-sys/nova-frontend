import { useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { GitHubIcon, GoogleIcon, MicrosoftIcon } from '@/components/ui/BrandIcons';
import { Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { DeviceCodePanel } from '@/components/connections/DeviceCodePanel';
import { useDeviceSignIn, usePopupSignIn } from '@/components/connections/useSignIn';
import { useI18n } from '@/lib/i18n';
import type { ConnectionProvider } from '@/lib/types';
import { cardText, type ConnectRequest } from './cards';

const ICONS: Record<ConnectionProvider, ComponentType<{ className?: string; mono?: boolean }>> = {
  google: GoogleIcon,
  microsoft: MicrosoftIcon,
  github: GitHubIcon,
};

interface ConnectCardProps {
  request: ConnectRequest;
  /** Tell NOVA the sign-in is done. Resolves to false when the API disagrees. */
  onConnected: () => Promise<boolean>;
  onDismiss: () => void;
  /** Another card is being answered. */
  disabled?: boolean;
}

/**
 * "Connect with Microsoft", inside the chat: NOVA needed a service that is not
 * connected, so the sign-in happens here, with the same flows as the
 * Connections page, and NOVA carries on afterwards.
 */
export function ConnectCard({ request, onConnected, onDismiss, disabled }: ConnectCardProps) {
  const { t, lang } = useI18n();
  const { provider, label: service, signIn } = request;
  const Icon = ICONS[provider];
  const [telling, setTelling] = useState(false);
  const [notYet, setNotYet] = useState(false);

  const finish = async () => {
    setTelling(true);
    setNotYet(false);
    try {
      if (!(await onConnected())) setNotYet(true);
    } finally {
      setTelling(false);
    }
  };

  const popup = usePopupSignIn(provider, () => {
    popup.reset();
    void finish();
  });
  const device = useDeviceSignIn(() => {
    device.reset();
    void finish();
  });

  const text = (key: string) => cardText(lang, key, { service });
  const busy = disabled || telling;

  const body = () => {
    if (telling) {
      return (
        <p role="status" className="flex items-center gap-2 text-sm text-fg">
          <Spinner className="h-4 w-4" />
          {text('chatcard.connect.checking')}
        </p>
      );
    }

    if (signIn === 'setup_required') {
      return (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">{text('chatcard.connect.setup')}</p>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/connections"
              className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover"
            >
              {text('chatcard.connect.setupAction')}
            </Link>
            <Button variant="secondary" disabled={busy} onClick={() => void finish()}>
              {text('chatcard.connect.setupDone')}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onDismiss}>
              {text('chatcard.connect.notNow')}
            </Button>
          </div>
        </div>
      );
    }

    if (signIn === 'device' && device.state.phase === 'waiting') {
      return (
        <DeviceCodePanel
          service={service}
          userCode={device.state.userCode}
          verificationUri={device.state.verificationUri}
          secondsLeft={device.state.secondsLeft}
          onRestart={device.start}
          onCancel={device.reset}
        />
      );
    }

    if (signIn === 'pkce' && popup.state.phase === 'waiting') {
      const { url, blocked } = popup.state;
      return (
        <div className="space-y-3">
          <p role="status" className="flex items-start gap-2 text-sm text-fg">
            {!blocked && <Spinner className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t(blocked ? 'connections.signIn.blocked' : 'connections.signIn.waiting', { service })}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-text underline-offset-2 hover:underline"
            >
              {blocked ? t('connections.signIn.openPage', { service }) : t('connections.signIn.reopen')}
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

    const state = signIn === 'device' ? device.state : popup.state;
    const starting = state.phase === 'starting';
    const ended = state.phase === 'expired' || state.phase === 'denied' || state.phase === 'timedOut';
    return (
      <div className="space-y-3">
        {ended && (
          <Notice tone="warning" role="alert">
            {t(state.phase === 'denied' ? 'connections.code.denied' : state.phase === 'expired' ? 'connections.code.expired' : 'connections.signIn.timedOut', { service })}
          </Notice>
        )}
        {state.phase === 'failed' && <Notice tone="danger">{t('connections.error.signIn')}</Notice>}
        {notYet && <Notice tone="warning" role="alert">{text('chatcard.connect.notYet')}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || starting} onClick={() => (signIn === 'device' ? device.start() : popup.start(lang))}>
            {starting ? <Spinner className="mr-2 h-4 w-4" /> : <Icon mono className="mr-2 h-4 w-4" />}
            {t('connections.signIn', { service })}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onDismiss}>
            {text('chatcard.connect.notNow')}
          </Button>
        </div>
        <p className="text-xs text-fg-subtle">{text('chatcard.connect.privacy')}</p>
      </div>
    );
  };

  return (
    <section className="rounded-xl border border-line bg-surface px-4 py-3.5" aria-label={text('chatcard.connect.title')}>
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-muted">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">{text('chatcard.connect.title')}</h3>
          <p className="mt-0.5 text-sm text-fg-muted">{text(`chatcard.connect.${provider}`)}</p>
        </div>
      </div>
      {body()}
    </section>
  );
}
