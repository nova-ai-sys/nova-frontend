import { CalendarClock, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import { cardText, type AutomationProposal } from './cards';

interface AutomationCardProps {
  proposal: AutomationProposal;
  onCreate: () => void;
  onCancel: () => void;
  /** This card's own answer is on its way. */
  working?: boolean;
  /** Another card is being answered. */
  disabled?: boolean;
}

/**
 * "Create this automation?": what NOVA understood from the conversation --
 * what to do and when -- for the user to confirm before anything exists.
 */
export function AutomationCard({ proposal, onCreate, onCancel, working, disabled }: AutomationCardProps) {
  const { lang } = useI18n();
  const text = (key: string) => cardText(lang, key);
  const busy = disabled || working;

  return (
    <section className="rounded-xl border border-line bg-surface px-4 py-3.5" aria-label={text('chatcard.automation.title')}>
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-muted text-accent-text">
          <CalendarClock className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">{text('chatcard.automation.title')}</h3>
          <p className="mt-0.5 text-sm text-fg-muted">{text('chatcard.automation.explain')}</p>
        </div>
      </div>

      <p className="mb-2 break-words text-sm font-medium text-fg">{proposal.name}</p>
      <dl className="mb-3.5 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-fg-muted">{text('chatcard.automation.what')}</dt>
        <dd className="whitespace-pre-wrap break-words text-fg">{proposal.prompt}</dd>
        {proposal.human && (
          <>
            <dt className="text-fg-muted">{text('chatcard.automation.when')}</dt>
            <dd className="break-words text-fg">{proposal.human}</dd>
          </>
        )}
        {proposal.timezone && (
          <>
            <dt className="text-fg-muted">{text('chatcard.automation.timezone')}</dt>
            <dd className="break-words text-fg-muted">{proposal.timezone}</dd>
          </>
        )}
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onCreate}>
          {working ? <Spinner className="mr-2 h-4 w-4" /> : <Check className="mr-1.5 h-4 w-4" aria-hidden />}
          {text(working ? 'chatcard.automation.creating' : 'chatcard.automation.create')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          <X className="mr-1.5 h-4 w-4" aria-hidden />
          {text('chatcard.automation.cancel')}
        </Button>
      </div>
    </section>
  );
}
