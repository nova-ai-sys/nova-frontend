import { Page } from '@/components/layout/Page';
import { useI18n } from '@/lib/i18n';
import { SchedulerPanel } from './SchedulerPanel';

/**
 * Automations. Route: `/automations`. Strings for new work in
 * `lib/locales/automations.ts` (the existing `sched.*` keys are in
 * `lib/translations.ts`).
 *
 * For now this frames the existing scheduler panel. The schedule picker,
 * "describe it" (`parseAutomation`), templates (`getAutomationTemplates`) and
 * the run history replace it; `Schedule` in `lib/types` is the shape to edit.
 */
export function AutomationsPage() {
  const { t } = useI18n();
  return (
    <Page title={t('automations.title')} description={t('automations.subtitle')} width="narrow">
      <SchedulerPanel />
    </Page>
  );
}
