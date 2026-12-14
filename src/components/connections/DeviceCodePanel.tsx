import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import { formatCountdown } from './signIn';

interface DeviceCodePanelProps {
  /** The service's name, as shown to the user ("GitHub"). */
  service: string;
  userCode: string;
  verificationUri: string;
  secondsLeft: number;
  onRestart: () => void;
  onCancel: () => void;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** The code to type at the service, with what to do with it and how long it lasts. */
export function DeviceCodePanel({ service, userCode, verificationUri, secondsLeft, onRestart, onCancel }: DeviceCodePanelProps) {
  const { t } = useI18n();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  const copy = useCallback(async () => {
    let next: CopyState = 'copied';
    try {
      await navigator.clipboard.writeText(userCode);
    } catch {
      next = 'failed';
    }
    setCopyState(next);
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopyState('idle'), 2500);
  }, [userCode]);

  return (
    <div className="rounded-xl border border-line bg-muted p-4">
      <h3 className="text-sm font-semibold text-fg">{t('connections.code.title', { service })}</h3>
      <p className="mt-1 text-sm text-fg-muted">{t('connections.code.steps', { service })}</p>

      <div className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <p
          role="group"
          aria-label={t('connections.code.label')}
          className="flex-1 select-all break-all rounded-xl border border-line bg-surface px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.2em] text-fg sm:text-3xl"
        >
          {userCode}
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" onClick={copy} className="w-full">
            {copyState === 'copied' ? (
              <Check className="h-4 w-4 text-accent-text" aria-hidden />
            ) : (
              <Copy className="h-4 w-4" aria-hidden />
            )}
            {copyState === 'copied' ? t('connections.code.copied') : t('connections.code.copy')}
          </Button>
          <a
            href={verificationUri}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 w-full cursor-pointer select-none items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
          >
            {t('connections.code.open', { service })}
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">({t('connections.signIn.newTab')})</span>
          </a>
        </div>
      </div>

      {/* Announced once when it changes; the countdown below is not, or a
          screen reader would read out every second. */}
      <p role="status" className="mt-2 min-h-5 text-xs text-fg-muted">
        {copyState === 'failed' ? t('connections.code.copyFailed') : ''}
      </p>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 text-sm text-fg-muted">
          <p className="flex items-center gap-2">
            <Spinner className="h-4 w-4 shrink-0" />
            <span role="status">{t('connections.code.waiting', { service })}</span>
          </p>
          <p className="mt-1 tabular-nums">
            {t('connections.code.timeLeft', { time: formatCountdown(secondsLeft) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onRestart}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            {t('connections.code.restart')}
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    </div>
  );
}
