import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { GitHubIcon } from '@/components/ui/BrandIcons';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { clearProviderCredentials, getGitHubManifest, saveProviderCredentials } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { ConnectionStatus } from '@/lib/types';
import { explainError, usesOwnApp } from './signIn';

/* ── Copyable value ───────────────────────────────────────── */

/** A value to paste somewhere else (an address, a command). Never used for secrets. */
function CopyBox({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable — the value is selectable anyway */
    }
  }, [value]);

  return (
    <div className="mt-2">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <div className="mt-1 flex items-center gap-2 rounded-lg border border-line bg-surface py-1 pl-3 pr-1">
        <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap py-1 font-mono text-xs text-fg scrollbar-thin">
          {value}
        </code>
        <Button
          variant="ghost"
          size="sm"
          onClick={copy}
          aria-label={t('connections.advanced.copyValue', { label })}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-accent-text" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          <span aria-live="polite">{copied ? t('connections.advanced.copied') : t('connections.advanced.copy')}</span>
        </Button>
      </div>
    </div>
  );
}

/* ── Numbered instruction ─────────────────────────────────── */

function Steps({ children }: { children: ReactNode }) {
  return <ol className="space-y-3">{children}</ol>;
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted-strong text-xs font-medium text-fg-muted"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-fg-muted">{children}</div>
    </li>
  );
}

function ConsoleLink({ href, children }: { href: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium text-accent-text underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden />
      <span className="sr-only">({t('connections.advanced.newTab')})</span>
    </a>
  );
}

/** A quieter block inside the setup: the shortcut each service offers. */
function Shortcut({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <h4 className="text-sm font-semibold text-fg">{title}</h4>
      <p className="mt-1 text-sm text-fg-muted">{hint}</p>
      {children}
    </div>
  );
}

/* ── GitHub one-click registration ────────────────────────── */

function GitHubAutoSetup({ onStarted }: { onStarted: () => void }) {
  const { t, lang } = useI18n();
  const [name, setName] = useState('NOVA Agent');
  const [org, setOrg] = useState('');
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * GitHub's manifest flow needs a real form POST, so build one on the fly
   * and target it at a popup. The popup is opened first, while the click is
   * still being handled, or the browser would block it.
   */
  const register = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      setError(null);
      setStarted(false);

      const popup = window.open('', 'nova-github-setup', 'width=980,height=760');
      if (!popup) {
        setError(t('connections.error.popup'));
        return;
      }

      setBusy(true);
      try {
        const { registration_url, manifest, state } = await getGitHubManifest(
          name.trim() || 'NOVA Agent',
          org.trim() || undefined,
          lang,
        );

        const form = document.createElement('form');
        form.method = 'POST';
        form.action = `${registration_url}?state=${encodeURIComponent(state)}`;
        form.target = 'nova-github-setup';

        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'manifest';
        input.value = manifest;
        form.appendChild(input);

        document.body.appendChild(form);
        form.submit();
        document.body.removeChild(form);

        setStarted(true);
        onStarted();
      } catch (err) {
        popup.close();
        setError(explainError(err, t, 'connections.error.register'));
      } finally {
        setBusy(false);
      }
    },
    [name, org, onStarted, t, lang],
  );

  return (
    <Shortcut title={t('connections.advanced.gh.autoTitle')} hint={t('connections.advanced.gh.autoHint')}>
      <form onSubmit={register} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('connections.advanced.gh.appName')} hint={t('connections.advanced.gh.appNameHint')}>
            {(ids) => <Input {...ids} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />}
          </Field>
          <Field label={t('connections.advanced.gh.org')} hint={t('connections.advanced.gh.orgHint')}>
            {(ids) => <Input {...ids} value={org} onChange={(e) => setOrg(e.target.value)} autoComplete="off" />}
          </Field>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}
        {started && !error && <Notice role="status">{t('connections.advanced.gh.started')}</Notice>}

        <Button type="submit" variant="secondary" className="w-full sm:w-auto" disabled={busy}>
          {busy ? <Spinner className="h-4 w-4" /> : <GitHubIcon className="h-4 w-4" />}
          {t('connections.advanced.gh.createApp')}
        </Button>
      </form>
    </Shortcut>
  );
}

/* ── Manual credential form ───────────────────────────────── */

function CredentialsForm({ conn, onSaved }: { conn: ConnectionStatus; onSaved: () => Promise<unknown> }) {
  const { t } = useI18n();
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [tenantId, setTenantId] = useState('common');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      setSaved(false);
      if (!clientId.trim() || !clientSecret.trim()) {
        setError(t('connections.advanced.required'));
        return;
      }
      setSaving(true);
      setError(null);
      try {
        await saveProviderCredentials(conn.provider, {
          client_id: clientId.trim(),
          client_secret: clientSecret.trim(),
          ...(conn.provider === 'microsoft' ? { tenant_id: tenantId.trim() || 'common' } : {}),
        });
        // The secret has done its job: do not keep it in the page.
        setClientId('');
        setClientSecret('');
        setSaved(true);
        await onSaved();
      } catch (err) {
        setError(explainError(err, t, 'connections.error.save'));
      } finally {
        setSaving(false);
      }
    },
    [clientId, clientSecret, tenantId, conn.provider, onSaved, t],
  );

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <h4 className="text-sm font-semibold text-fg">{t('connections.advanced.details')}</h4>

      <Field label={t('connections.advanced.clientId')}>
        {(ids) => (
          <Input
            {...ids}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
        )}
      </Field>

      <Field label={t('connections.advanced.clientSecret')} hint={t('connections.advanced.secretHint')}>
        {(ids) => (
          <Input
            {...ids}
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            className="font-mono"
          />
        )}
      </Field>

      {conn.provider === 'microsoft' && (
        <Field label={t('connections.advanced.ms.tenant')} hint={t('connections.advanced.ms.tenantHint')}>
          {(ids) => (
            <Input
              {...ids}
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          )}
        </Field>
      )}

      {error && <Notice tone="danger">{error}</Notice>}
      {saved && !error && (
        <Notice tone="accent" role="status">
          {t('connections.advanced.saved', { service: conn.label })}
        </Notice>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <Button type="submit" variant="secondary" className="w-full sm:w-auto" disabled={saving}>
          {saving && <Spinner className="h-4 w-4" />}
          {saving ? t('common.saving') : t('connections.advanced.save')}
        </Button>
        <p className="text-xs text-fg-subtle">{t('connections.advanced.storedNote')}</p>
      </div>
    </form>
  );
}

/* ── Per-provider instructions ────────────────────────────── */

function GoogleInstructions({ conn }: { conn: ConnectionStatus }) {
  const { t } = useI18n();
  return (
    <Steps>
      <Step n={1}>
        {t('connections.advanced.google.step1')}{' '}
        <ConsoleLink href="https://console.cloud.google.com/projectcreate">
          {t('connections.advanced.google.console')}
        </ConsoleLink>
      </Step>
      <Step n={2}>
        {t('connections.advanced.google.step2')}{' '}
        <ConsoleLink href="https://console.cloud.google.com/apis/library">
          {t('connections.advanced.google.apiLibrary')}
        </ConsoleLink>
        <p className="mt-1 text-xs text-fg-subtle">{t('connections.advanced.google.apis')}</p>
      </Step>
      <Step n={3}>
        {t('connections.advanced.google.step3')}{' '}
        <ConsoleLink href="https://console.cloud.google.com/apis/credentials/consent">
          {t('connections.advanced.google.consentScreen')}
        </ConsoleLink>
      </Step>
      <Step n={4}>
        {t('connections.advanced.google.step4')}{' '}
        <ConsoleLink href="https://console.cloud.google.com/apis/credentials">
          {t('connections.advanced.google.credentials')}
        </ConsoleLink>
        <CopyBox label={t('connections.advanced.redirect')} value={conn.redirect_uri} />
      </Step>
      <Step n={5}>{t('connections.advanced.google.step5')}</Step>
    </Steps>
  );
}

function MicrosoftInstructions({ conn }: { conn: ConnectionStatus }) {
  const { t } = useI18n();
  const publicUrl = conn.redirect_uri.replace('/api/v1/connections/microsoft/callback', '');
  const command = `./scripts/setup_microsoft_app.ps1 -PublicUrl ${publicUrl}`;
  const permissions = conn.required_scopes.filter((s) => !['openid', 'email', 'profile'].includes(s));

  return (
    <div className="space-y-4">
      <Shortcut title={t('connections.advanced.ms.scriptTitle')} hint={t('connections.advanced.ms.scriptHint')}>
        <CopyBox label={t('connections.advanced.ms.command')} value={command} />
      </Shortcut>

      <h4 className="text-sm font-semibold text-fg">{t('connections.advanced.orByHand')}</h4>

      <Steps>
        <Step n={1}>
          {t('connections.advanced.ms.step1')}{' '}
          <ConsoleLink href="https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade">
            {t('connections.advanced.ms.appRegistrations')}
          </ConsoleLink>
        </Step>
        <Step n={2}>
          {t('connections.advanced.ms.step2')}
          <CopyBox label={t('connections.advanced.redirect')} value={conn.redirect_uri} />
        </Step>
        <Step n={3}>
          {t('connections.advanced.ms.step3')}
          <p className="mt-1 break-words font-mono text-xs text-fg">{permissions.join(' · ')}</p>
        </Step>
        <Step n={4}>{t('connections.advanced.ms.step4')}</Step>
      </Steps>
    </div>
  );
}

function GitHubInstructions({ conn, onStarted }: { conn: ConnectionStatus; onStarted: () => void }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <GitHubAutoSetup onStarted={onStarted} />
      <h4 className="text-sm font-semibold text-fg">{t('connections.advanced.orByHand')}</h4>
      <Steps>
        <Step n={1}>
          {t('connections.advanced.gh.step1')}{' '}
          <ConsoleLink href="https://github.com/settings/apps/new">
            {t('connections.advanced.gh.newApp')}
          </ConsoleLink>
        </Step>
        <Step n={2}>
          {t('connections.advanced.gh.step2')}
          <CopyBox label={t('connections.advanced.gh.callbackUrl')} value={conn.redirect_uri} />
        </Step>
        <Step n={3}>{t('connections.advanced.gh.step3')}</Step>
      </Steps>
    </div>
  );
}

/* ── Setup view ───────────────────────────────────────────── */

interface ProviderSetupProps {
  conn: ConnectionStatus;
  /** Called after the app's details change, so the page can re-read the connections. */
  onChanged: () => Promise<unknown>;
}

/**
 * The advanced path: signing in through an app the user registers with the
 * service themselves. Shown inside a service's card, behind a disclosure.
 */
export function ProviderSetup({ conn, onChanged }: ProviderSetupProps) {
  const { t } = useI18n();
  const service = conn.label;
  // GitHub can register itself, so its form for existing details starts closed.
  const [showForm, setShowForm] = useState(conn.provider !== 'github');
  const notifyChanged = useCallback(() => void onChanged(), [onChanged]);

  // Only details saved in NOVA can be forgotten from here; ones in the .env
  // file are the user's to remove.
  const canStop = conn.credentials_source === 'database';
  const { toast } = useToast();
  const [confirmingStop, setConfirmingStop] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  const stopUsingOwnApp = async () => {
    setStopping(true);
    setStopError(null);
    try {
      const { connections_dropped } = await clearProviderCredentials(conn.provider);
      await onChanged();
      toast(
        t(connections_dropped > 0 ? 'connections.advanced.stop.doneDropped' : 'connections.advanced.stop.done', { service }),
        'success',
      );
    } catch (err) {
      setStopError(explainError(err, t, 'connections.error.stop'));
    } finally {
      setStopping(false);
      setConfirmingStop(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl bg-muted p-4">
      <p className="text-sm text-fg-muted">{t('connections.advanced.intro', { service })}</p>

      {usesOwnApp(conn) && (
        <Notice
          tone="accent"
          icon={<Check className="h-4 w-4 text-accent-text" />}
          action={
            canStop && (
              <Button variant="secondary" size="sm" onClick={() => setConfirmingStop(true)} disabled={stopping}>
                {t('connections.advanced.stop')}
              </Button>
            )
          }
        >
          {t(
            conn.credentials_source === 'environment'
              ? 'connections.advanced.usingEnv'
              : 'connections.advanced.usingSaved',
            { service },
          )}
        </Notice>
      )}
      {stopError && <Notice tone="danger">{stopError}</Notice>}

      {conn.provider === 'google' && <GoogleInstructions conn={conn} />}
      {conn.provider === 'microsoft' && <MicrosoftInstructions conn={conn} />}
      {conn.provider === 'github' && <GitHubInstructions conn={conn} onStarted={notifyChanged} />}

      <div className="border-t border-line pt-4">
        {showForm ? (
          <CredentialsForm conn={conn} onSaved={onChanged} />
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setShowForm(true)}>
            {t('connections.advanced.manualEntry')}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmingStop}
        onClose={() => setConfirmingStop(false)}
        onConfirm={stopUsingOwnApp}
        title={t('connections.advanced.stop.title', { service })}
        confirmLabel={t('connections.advanced.stop')}
        danger
        busy={stopping}
      >
        <p>{t('connections.advanced.stop.body', { service })}</p>
        <p>{t('connections.advanced.stop.note', { service })}</p>
      </ConfirmDialog>
    </div>
  );
}
