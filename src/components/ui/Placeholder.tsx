import { Hammer } from 'lucide-react';
import { EmptyState } from './Feedback';
import { useI18n } from '@/lib/i18n';

/** Stands in for a screen that has its route and its frame but not its body yet. */
export function Placeholder({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <EmptyState icon={<Hammer className="h-5 w-5" />} title={t('common.placeholderTitle')} className={className}>
      {t('common.placeholderBody')}
    </EmptyState>
  );
}
