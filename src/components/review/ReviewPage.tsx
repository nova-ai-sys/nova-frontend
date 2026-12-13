import { Page } from '@/components/layout/Page';
import { Placeholder } from '@/components/ui/Placeholder';
import { useI18n } from '@/lib/i18n';

/**
 * The review panel: inconsistencies an agent found, each waiting for a comment.
 *
 * Route: `/review`. Strings in `lib/locales/review.ts`. The API client is ready
 * in `lib/api` (`listReviews`, `resolveReview`, `dismissReview`, `scanReviews`).
 * After resolving or dismissing, call `refreshReviewCount()` from
 * `hooks/useReviewCount` so the sidebar badge follows.
 */
export function ReviewPage() {
  const { t } = useI18n();
  return (
    <Page title={t('review.title')} description={t('review.subtitle')}>
      <Placeholder />
    </Page>
  );
}
