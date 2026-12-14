import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, CheckCheck, Inbox, MessageSquarePlus, RefreshCw, Trash2 } from 'lucide-react';
import { Card, Page } from '@/components/layout/Page';
import { formatMoment } from '@/components/automations/format';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { getInboxCount, refreshInboxCount, setInboxCount } from '@/hooks/useInboxCount';
import { INBOX_EVENT } from '@/hooks/useLiveEvents';
import { deleteInboxItem, isUnavailable, listInbox, markAllInboxRead, markInboxRead } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { InboxItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EMPTY_INBOX, continueDraft, inboxReducer } from './inbox';
import { InboxListItem } from './InboxListItem';

const PAGE_SIZE = 30;

type Phase = 'loading' | 'ready' | 'unavailable' | 'error';

/**
 * The inbox: where routine results arrive. Route: `/inbox`, `?item=<run id>`
 * opens one. Strings in `lib/locales/inbox.ts`; the list's logic in `inbox.ts`.
 *
 * Opening a result marks it read. "Continue in a chat" opens a new chat whose
 * composer already holds the result, for the user to add to and send.
 */
export function InboxPage() {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('item');

  const [state, dispatch] = useReducer(inboxReducer, EMPTY_INBOX);
  const [phase, setPhase] = useState<Phase>('loading');
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState<'more' | 'readAll' | 'delete' | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await listInbox({ limit: PAGE_SIZE, lang });
      dispatch({ type: 'loaded', data });
      setInboxCount(data.unread);
      setNow(new Date());
      setPhase('ready');
    } catch (err) {
      setPhase(isUnavailable(err) ? 'unavailable' : 'error');
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  // A result arriving while the page is open appears at the top.
  useEffect(() => {
    const onArrival = () => void load();
    window.addEventListener(INBOX_EVENT, onArrival);
    return () => window.removeEventListener(INBOX_EVENT, onArrival);
  }, [load]);

  const selected = state.items.find((item) => item.id === selectedId) ?? null;

  const markRead = useCallback((item: InboxItem) => {
    if (item.read) return;
    dispatch({ type: 'read', id: item.id });
    setInboxCount(getInboxCount() - 1);
    markInboxRead(item.id).then(
      () => void refreshInboxCount(),
      () => void refreshInboxCount(),
    );
  }, []);

  // Opened from a link (a notification, the address bar): read it too.
  useEffect(() => {
    if (selected && !selected.read) markRead(selected);
  }, [selected, markRead]);

  // On a phone the list gives way to the result: take the reader to its title.
  useEffect(() => {
    if (selectedId) headingRef.current?.focus({ preventScroll: true });
  }, [selectedId]);

  const open = (item: InboxItem) => setSearchParams({ item: item.id });
  const close = () => setSearchParams({});

  const loadMore = async () => {
    setBusy('more');
    try {
      dispatch({ type: 'loaded', data: await listInbox({ limit: PAGE_SIZE, offset: state.items.length, lang }), append: true });
    } catch {
      toast(t('inbox.loadError'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const readAll = async () => {
    setBusy('readAll');
    try {
      await markAllInboxRead();
      dispatch({ type: 'readAll' });
      setInboxCount(0);
      toast(t('inbox.markedAllRead'), 'success');
    } catch {
      toast(t('inbox.actionFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: InboxItem) => {
    setBusy('delete');
    try {
      await deleteInboxItem(item.id);
      dispatch({ type: 'removed', id: item.id });
      close();
      void refreshInboxCount();
      toast(t('inbox.deleted'), 'success');
    } catch {
      toast(t('inbox.deleteFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const continueInChat = (item: InboxItem) => {
    const name = item.task_name.trim() || t('inbox.unnamed');
    const date = formatMoment(item.finished_at ?? item.started_at, lang);
    navigate('/new-chat', { state: { draft: continueDraft(t('inbox.draft', { name, date }), item) } });
  };

  const retry = () => {
    setPhase('loading');
    void load();
  };

  return (
    <Page
      title={t('inbox.title')}
      description={t('inbox.subtitle')}
      width="wide"
      actions={
        phase === 'ready' &&
        state.items.length > 0 && (
          <Button variant="secondary" onClick={() => void readAll()} disabled={state.unread === 0 || busy === 'readAll'}>
            {busy === 'readAll' ? <Spinner className="h-4 w-4" /> : <CheckCheck className="h-4 w-4" aria-hidden />}
            {t('inbox.markAllRead')}
          </Button>
        )
      }
    >
      {phase === 'loading' ? (
        <div className="flex justify-center py-16">
          <Spinner label={t('common.loading')} />
        </div>
      ) : phase === 'unavailable' || phase === 'error' ? (
        <EmptyState
          title={phase === 'unavailable' ? t('common.unavailable') : t('inbox.loadError')}
          action={
            <Button variant="secondary" onClick={retry}>
              <RefreshCw className="h-4 w-4" aria-hidden /> {t('common.retry')}
            </Button>
          }
        >
          {phase === 'unavailable' ? t('common.unavailableHint') : undefined}
        </EmptyState>
      ) : state.items.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title={t('inbox.empty.title')}
          action={
            <Link
              to="/routines"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-muted"
            >
              <CalendarClock className="h-4 w-4" aria-hidden /> {t('inbox.empty.action')}
            </Link>
          }
        >
          {t('inbox.empty.body')}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <Card className={cn('p-1.5', selected && 'max-md:hidden')}>
            <ul aria-label={t('inbox.list')} className="flex flex-col gap-0.5">
              {state.items.map((item) => (
                <li key={item.id}>
                  <InboxListItem item={item} now={now} selected={item.id === selectedId} onOpen={() => open(item)} />
                </li>
              ))}
            </ul>
            {state.items.length < state.total && (
              <div className="p-1.5">
                <Button variant="ghost" size="sm" className="w-full" onClick={() => void loadMore()} disabled={busy === 'more'}>
                  {busy === 'more' && <Spinner className="h-4 w-4" />}
                  {t('inbox.loadMore')}
                </Button>
              </div>
            )}
          </Card>

          {selected ? (
            <Card className="min-w-0 p-5 md:sticky md:top-4">
              <article aria-labelledby="inbox-result-title">
                <Button variant="ghost" size="sm" className="-ml-2 mb-3 md:hidden" onClick={close}>
                  <ArrowLeft className="h-4 w-4" aria-hidden /> {t('inbox.back')}
                </Button>
                <header className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <h2
                    id="inbox-result-title"
                    ref={headingRef}
                    tabIndex={-1}
                    className="focus-plain min-w-0 flex-1 basis-48 break-words text-lg font-semibold text-fg"
                  >
                    {selected.task_name.trim() || t('inbox.unnamed')}
                  </h2>
                  <Badge tone={selected.status === 'error' ? 'danger' : 'accent'}>
                    {t(selected.status === 'error' ? 'inbox.status.error' : 'inbox.status.success')}
                  </Badge>
                </header>
                <p className="mt-1 text-sm text-fg-muted">
                  {t('inbox.ranAt', { when: formatMoment(selected.finished_at ?? selected.started_at, lang) })}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => continueInChat(selected)}>
                    <MessageSquarePlus className="h-4 w-4" aria-hidden /> {t('inbox.continue')}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/routines?task=${encodeURIComponent(selected.task_id)}`)}>
                    <CalendarClock className="h-4 w-4" aria-hidden /> {t('inbox.goToRoutine')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void remove(selected)} disabled={busy === 'delete'}>
                    <Trash2 className="h-4 w-4" aria-hidden /> {t('inbox.delete')}
                  </Button>
                </div>

                <div className="mt-5 border-t border-line pt-5">
                  {selected.status === 'error' ? (
                    <Notice tone="danger" role="status">{selected.text}</Notice>
                  ) : (
                    <MarkdownRenderer content={selected.text} />
                  )}
                </div>
              </article>
            </Card>
          ) : (
            <Card className="hidden p-10 md:block">
              <p className="text-center text-sm text-fg-muted">{t('inbox.pick')}</p>
            </Card>
          )}
        </div>
      )}
    </Page>
  );
}
