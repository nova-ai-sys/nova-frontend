import { CircleAlert } from 'lucide-react';
import { formatMoment, formatRelative } from '@/components/automations/format';
import { useI18n } from '@/lib/i18n';
import type { InboxItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { plainPreview } from './inbox';

interface InboxListItemProps {
  item: InboxItem;
  selected?: boolean;
  now: Date;
  onOpen: () => void;
}

/** One result in the inbox list: routine, when, how it went, and a first line. */
export function InboxListItem({ item, selected, now, onOpen }: InboxListItemProps) {
  const { t, lang } = useI18n();
  const name = item.task_name.trim() || t('inbox.unnamed');
  const when = item.finished_at ?? item.started_at;
  const failed = item.status === 'error';

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors',
        selected ? 'bg-muted' : 'hover:bg-muted',
      )}
    >
      <span className="mt-1.5 flex h-2 w-2 shrink-0" aria-hidden>
        {!item.read && <span className="h-2 w-2 rounded-full bg-accent" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-sm', item.read ? 'text-fg' : 'font-semibold text-fg')}>
            {name}
          </span>
          <time dateTime={when} title={formatMoment(when, lang)} className="shrink-0 text-xs text-fg-subtle">
            {formatRelative(when, now, lang)}
          </time>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
          {failed && (
            <>
              <CircleAlert className="h-3.5 w-3.5 shrink-0 text-danger-text" aria-hidden />
              <span className="sr-only">{t('inbox.status.error')}: </span>
            </>
          )}
          <span className="line-clamp-2 break-words">{plainPreview(item.text, 160)}</span>
        </span>
        {!item.read && <span className="sr-only">, {t('inbox.unread')}</span>}
      </span>
    </button>
  );
}
