import { Page } from '@/components/layout/Page';
import { useI18n } from '@/lib/i18n';
import { ConnectionsPanel } from './ConnectionsPanel';

/**
 * Connections. Route: `/connections`. Strings for new work in
 * `lib/locales/connections.ts` (the existing `conn.*` keys are in
 * `lib/translations.ts`).
 *
 * For now this frames the existing panel — a Connect button per service and
 * the own-credentials wizard. One-click sign-in (`ConnectionStatus.sign_in`,
 * `startGitHubDeviceFlow`, `getGitHubDeviceStatus` in `lib/api`) replaces it.
 */
export function ConnectionsPage() {
  const { t } = useI18n();
  return (
    <Page title={t('connections.title')} description={t('connections.subtitle')} width="narrow">
      <ConnectionsPanel />
    </Page>
  );
}
