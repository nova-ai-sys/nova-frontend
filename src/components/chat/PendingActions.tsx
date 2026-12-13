import { useCallback, useEffect, useState } from 'react';
import { Check, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cancelAction, confirmAction, errorMessage, listPendingActions } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { PendingAction } from '@/lib/types';
import { AutomationCard } from './AutomationCard';
import { ConnectCard } from './ConnectCard';
import { automationProposal, cardKind, cardText, connectRequest } from './cards';

interface PendingActionsProps {
  sessionId: string;
  /** Refetch whenever a run finishes: that is when new actions appear. */
  isLoading: boolean;
  /** The API notes the outcome in the conversation; reload it to show that. */
  onResolved?: () => void;
}

/** `google_send_email` → `Send email` */
function humanise(tool: string): string {
  const words = tool.split('_').slice(1).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

/**
 * Actions the agent asked to take on a connected service (send an email,
 * create an event…). Nothing has happened until the user presses Confirm,
 * and what runs is exactly the call shown here. Actions from automations
 * have no chat of their own, so they show in every chat until answered.
 */
export function PendingActions({ sessionId, isLoading, onResolved }: PendingActionsProps) {
  const { t, lang } = useI18n();
  const [actions, setActions] = useState<PendingAction[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const all = await listPendingActions();
      setActions(all.filter((a) => a.session_id === sessionId || a.session_id === null));
    } catch {
      // The API being down is reported elsewhere; an empty list is honest here.
      setActions([]);
    }
  }, [sessionId]);

  useEffect(() => {
    if (!isLoading) void refresh();
  }, [isLoading, refresh]);

  /** Answer a card; says whether the API went along with it. */
  const resolve = async (
    action: PendingAction,
    verb: 'confirm' | 'cancel',
    failureText?: string,
  ): Promise<boolean> => {
    setBusy(action.id);
    setError(null);
    try {
      const done = verb === 'confirm' ? await confirmAction(action.id) : await cancelAction(action.id);
      if (done.status === 'failed') setError(failureText ?? done.result ?? t('actions.failed'));
      onResolved?.();
      return done.status !== 'failed';
    } catch (err) {
      setError(errorMessage(err, t('actions.failed')));
      return false;
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  /** The cards that put a question to the user, drawn as what they are. */
  const renderQuestion = (action: PendingAction) => {
    const kind = cardKind(action);
    const connect = kind === 'connect' ? connectRequest(action) : null;
    if (connect) {
      return (
        <ConnectCard
          key={action.id}
          request={connect}
          disabled={busy !== null && busy !== action.id}
          onConnected={() => resolve(action, 'confirm', cardText(lang, 'chatcard.connect.notYet', { service: connect.label }))}
          onDismiss={() => void resolve(action, 'cancel')}
        />
      );
    }
    const proposal = kind === 'automation' ? automationProposal(action) : null;
    if (proposal) {
      return (
        <AutomationCard
          key={action.id}
          proposal={proposal}
          working={busy === action.id}
          disabled={busy !== null && busy !== action.id}
          onCreate={() => void resolve(action, 'confirm', cardText(lang, 'chatcard.failed'))}
          onCancel={() => void resolve(action, 'cancel')}
        />
      );
    }
    return null;
  };

  if (actions.length === 0 && !error) return null;

  return (
    <div className="space-y-3">
      {actions.map((action) => renderQuestion(action) ?? (
        <div
          key={action.id}
          className="rounded-xl border border-warning-line bg-warning-soft px-4 py-3"
          role="group"
          aria-label={t('actions.title')}
        >
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-warning-text">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{humanise(action.tool)}</span>
            {action.origin === 'automation' && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] uppercase text-fg-muted">
                {t('actions.fromAutomation')}
              </span>
            )}
          </div>
          <p className="mb-2 text-xs text-fg-muted">{t('actions.explain')}</p>
          <dl className="mb-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
            {Object.entries(action.args).map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-fg-subtle">{key}</dt>
                <dd className="whitespace-pre-wrap break-words text-fg">{formatValue(value)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy !== null} onClick={() => resolve(action, 'confirm')}>
              <Check className="mr-1 h-3.5 w-3.5" />
              {t('actions.confirm')}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => resolve(action, 'cancel')}>
              <X className="mr-1 h-3.5 w-3.5" />
              {t('actions.cancel')}
            </Button>
          </div>
        </div>
      ))}
      {error && <p className="text-xs text-danger-text">{error}</p>}
    </div>
  );
}
