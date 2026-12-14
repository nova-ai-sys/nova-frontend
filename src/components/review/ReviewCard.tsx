import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check } from 'lucide-react';
import { Card } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Badge } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { useI18n } from '@/lib/i18n';
import type { Review } from '@/lib/types';
import { noteHref } from './reviewsStore';

interface ReviewCardProps {
  review: Review;
  /** A request for this review is in flight. */
  busy?: 'resolve' | 'dismiss';
  onResolve: (comment: string) => void;
  onDismiss: () => void;
}

function formatDate(iso: string | null, lang: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium' }).format(date);
}

/** One conflict: what does not add up, the notes that disagree, and the user's word on it. */
export function ReviewCard({ review, busy, onResolve, onDismiss }: ReviewCardProps) {
  const { t, lang } = useI18n();
  const [comment, setComment] = useState('');
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const open = review.status === 'open';
  const found = formatDate(review.created_at, lang);
  const closed = formatDate(review.resolved_at, lang);

  return (
    <Card className="p-4 md:p-5">
      <article aria-label={review.summary}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
          <Badge tone={open ? 'warning' : review.status === 'resolved' ? 'accent' : 'neutral'}>
            {t(`review.status.${review.status}`)}
          </Badge>
          {found && <span>{t('review.foundOn', { date: found })}</span>}
          {!open && closed && (
            <span>{t(review.status === 'resolved' ? 'review.answeredOn' : 'review.dismissedOn', { date: closed })}</span>
          )}
        </div>

        <h2 className="mt-3 text-base font-semibold text-fg [overflow-wrap:anywhere]">{review.summary}</h2>

        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {review.sources.map((source, index) => (
            <li key={`${source.path}-${index}`} className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-muted p-3.5">
              <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                {t(index === 0 ? 'review.oneNoteSays' : 'review.anotherNoteSays')}
              </p>
              <blockquote className="flex-1 whitespace-pre-wrap text-sm leading-relaxed text-fg [overflow-wrap:anywhere]">
                {source.excerpt}
              </blockquote>
              <Link
                to={noteHref(source.path)}
                className="inline-flex items-center gap-1 self-start rounded text-sm font-medium text-accent-text hover:underline [overflow-wrap:anywhere]"
              >
                <span className="sr-only">{t('review.openNote')}: </span>
                {source.title || source.path}
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>

        {open ? (
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (comment.trim() && !busy) onResolve(comment);
            }}
          >
            <Field label={t('review.question')} hint={t('review.rulingHint')}>
              {(ids) => (
                <Textarea
                  {...ids}
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') e.currentTarget.form?.requestSubmit();
                  }}
                  placeholder={t('review.answerPlaceholder')}
                  disabled={!!busy}
                />
              )}
            </Field>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={!comment.trim() || !!busy}>
                <Check className="h-4 w-4" aria-hidden />
                {busy === 'resolve' ? t('common.saving') : t('review.saveAnswer')}
              </Button>
              <Button variant="ghost" disabled={!!busy} onClick={() => setConfirmDismiss(true)}>
                {t('review.notAConflict')}
              </Button>
            </div>
          </form>
        ) : review.status === 'resolved' ? (
          <div className="mt-4 rounded-xl border border-accent-line bg-accent-soft p-3.5">
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">
              {t(review.resolved_by === 'nova' ? 'review.novaAnswer' : 'review.yourAnswer')}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-fg [overflow-wrap:anywhere]">{review.comment}</p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-fg-muted">
            {t(review.resolved_by === 'nova' ? 'review.dismissedByNova' : 'review.dismissedNote')}
          </p>
        )}
      </article>

      {confirmDismiss && (
        <ConfirmDialog
          open
          onClose={() => setConfirmDismiss(false)}
          onConfirm={() => {
            setConfirmDismiss(false);
            onDismiss();
          }}
          title={t('review.dismissTitle')}
          confirmLabel={t('review.notAConflict')}
        >
          <p>{t('review.dismissBody')}</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
