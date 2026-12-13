import { Page } from '@/components/layout/Page';
import { Placeholder } from '@/components/ui/Placeholder';
import { useI18n } from '@/lib/i18n';

/**
 * Personalisation: the initial prompt (`instructions.md`) and the profile
 * (`profile.md`), two brain notes edited as Markdown.
 *
 * Route: `/personalisation`. Strings in `lib/locales/perso.ts`. Read and write
 * through `getNote` / `saveNote` in `lib/api`, echoing `mtime` back; a 409
 * (`ApiError.status`) means the file changed on disk. `ui/MarkdownEditor` is
 * the editor.
 */
export function PersonalisationPage() {
  const { t } = useI18n();
  return (
    <Page title={t('perso.title')} description={t('perso.subtitle')}>
      <Placeholder />
    </Page>
  );
}
