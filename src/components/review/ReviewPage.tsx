import { useEffect, useState, useSyncExternalStore } from 'react';
import { CircleCheck, ListRestart, RefreshCw, SearchCheck } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { ReviewStatus } from '@/lib/types';
import { ReviewCard } from './ReviewCard';
import { ReviewsStore } from './reviewsStore';

/**
 * The review panel: places where two notes in NOVA's memory disagree, each
 * waiting for the user to say what is true.
 *
 * Route: `/review`. Strings in `lib/locales/review.ts`. The state lives in
 * `ReviewsStore`, which also keeps the sidebar badge in step.
 */
export function ReviewPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [store] = useState(() => new ReviewsStore());
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const { filter, phase, reviews, open, busy, scan, recheck } = state;

  useEffect(() => {
    void store.load();
    return () => store.dispose();
  }, [store]);

  const resolve = (id: string, comment: string) => {
    store.resolve(id, comment).then(
      () => toast(t('review.resolved'), 'success'),
      (err) => toast(errorMessage(err, t('review.saveFailed')), 'error'),
    );
  };

  const dismiss = (id: string) => {
    store.dismiss(id).then(
      () => toast(t('review.dismissed'), 'success'),
      (err) => toast(errorMessage(err, t('review.saveFailed')), 'error'),
    );
  };

  const scanning = scan.phase === 'running';
  const rechecking = recheck.phase === 'running';
  const checkNow = (
    <div className="flex flex-wrap items-center gap-2">
      {open > 0 && (
        <Button
          variant="ghost"
          onClick={() => void store.recheck()}
          disabled={rechecking || scanning || phase === 'unavailable'}
          title={t('review.recheckHint')}
        >
          {rechecking ? <Spinner className="h-4 w-4" /> : <ListRestart className="h-4 w-4" aria-hidden />}
          {rechecking ? t('review.rechecking') : t('review.recheck')}
        </Button>
      )}
      <Button variant="secondary" onClick={() => void store.scan()} disabled={scanning || rechecking || phase === 'unavailable'}>
        {scanning ? <Spinner className="h-4 w-4" /> : <SearchCheck className="h-4 w-4" aria-hidden />}
        {scanning ? t('review.checking') : t('review.checkNow')}
      </Button>
    </div>
  );
  const recheckMessage = () => {
    if (recheck.phase === 'running') return t('review.recheckRunning');
    if (recheck.phase === 'failed') return t('review.recheckFailed');
    if (recheck.phase !== 'done') return '';
    const { dismissed, resolved, kept } = recheck.result;
    if (dismissed + resolved === 0) return t('review.recheckNothing');
    return t('review.recheckDone', { dismissed, resolved, kept });
  };

  return (
    <Page
      title={t('review.title')}
      description={t('review.subtitle')}
      width="default"
      actions={checkNow}
      toolbar={
        <Tabs<ReviewStatus>
          label={t('review.filter')}
          value={filter}
          onChange={(next) => void store.load(next)}
          options={[
            { value: 'open', label: t('review.filter.open'), badge: open },
            { value: 'resolved', label: t('review.filter.resolved') },
            { value: 'dismissed', label: t('review.filter.dismissed') },
          ]}
        />
      }
    >
      {scan.phase !== 'idle' && (
        <Notice
          role="status"
          tone={scan.phase === 'failed' ? 'danger' : scan.phase === 'found' ? 'accent' : 'neutral'}
          icon={scanning ? <Spinner className="h-4 w-4" /> : undefined}
          className="mb-5"
          action={
            !scanning && (
              <Button variant="ghost" size="sm" onClick={() => store.clearScan()}>
                {t('common.dismiss')}
              </Button>
            )
          }
        >
          {scan.phase === 'running' &&
            (scan.found > 0 ? t('review.scanRunningFound', { n: scan.found }) : t('review.scanRunning'))}
          {scan.phase === 'found' && (scan.found === 1 ? t('review.scanFoundOne') : t('review.scanFound', { n: scan.found }))}
          {scan.phase === 'nothing' && t('review.scanNothing')}
          {scan.phase === 'failed' && t('review.scanFailed')}
        </Notice>
      )}

      {recheck.phase !== 'idle' && (
        <Notice
          role="status"
          tone={recheck.phase === 'failed' ? 'danger' : recheck.phase === 'done' ? 'accent' : 'neutral'}
          icon={rechecking ? <Spinner className="h-4 w-4" /> : undefined}
          className="mb-5"
          action={
            !rechecking && (
              <Button variant="ghost" size="sm" onClick={() => store.clearRecheck()}>
                {t('common.dismiss')}
              </Button>
            )
          }
        >
          {recheckMessage()}
        </Notice>
      )}

      {phase === 'loading' ? (
        <div className="flex justify-center py-16">
          <Spinner label={t('common.loading')} />
        </div>
      ) : phase === 'unavailable' ? (
        <EmptyState
          title={t('common.unavailable')}
          action={
            <Button variant="secondary" onClick={() => void store.load()}>
              <RefreshCw className="h-4 w-4" aria-hidden /> {t('common.retry')}
            </Button>
          }
        >
          {t('common.unavailableHint')}
        </EmptyState>
      ) : phase === 'error' ? (
        <Notice
          tone="danger"
          action={
            <Button variant="secondary" size="sm" onClick={() => void store.load()}>
              {t('common.retry')}
            </Button>
          }
        >
          {errorMessage(state.error, t('review.loadFailed'))}
        </Notice>
      ) : reviews.length === 0 ? (
        <EmptyState icon={<CircleCheck className="h-5 w-5" />} title={t(`review.empty.${filter}`)}>
          {t(`review.emptyHint.${filter}`)}
        </EmptyState>
      ) : (
        <>
          {filter === 'open' && <p className="mb-4 max-w-2xl text-sm text-fg-muted">{t('review.intro')}</p>}
          <ul className="space-y-4">
            {reviews.map((review) => (
              <li key={review.id}>
                <ReviewCard
                  review={review}
                  busy={busy[review.id]}
                  onResolve={(comment) => resolve(review.id, comment)}
                  onDismiss={() => dismiss(review.id)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
