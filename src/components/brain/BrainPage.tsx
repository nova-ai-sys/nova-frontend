import { Page } from '@/components/layout/Page';
import { Placeholder } from '@/components/ui/Placeholder';
import { useI18n } from '@/lib/i18n';

/**
 * The brain: NOVA's memory as a graph of linked Markdown notes.
 *
 * Route: `/brain` (and `/brain?note=<path>` to open a note). Everything for
 * this area lives in this folder; its strings in `lib/locales/brain.ts`.
 * The API client is ready in `lib/api` (`getBrainGraph`, `listNotes`,
 * `getNote`, `saveNote`, `renameNote`, `deleteNote`, `searchBrain`,
 * `getBrainStatus`, `reindexBrain`).
 */
export function BrainPage() {
  const { t } = useI18n();
  return (
    <Page title={t('brain.title')} description={t('brain.subtitle')} width="wide">
      <Placeholder />
    </Page>
  );
}
