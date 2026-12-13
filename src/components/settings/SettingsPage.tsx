import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { Card, Page } from '@/components/layout/Page';
import { Tabs } from '@/components/ui/Tabs';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { SegmentedControl } from '@/components/ui/Tabs';
import { SystemMonitor } from '@/components/system/SystemMonitor';
import { useI18n, type Lang } from '@/lib/i18n';
import { SettingsPanel } from './SettingsPanel';

type SettingsTab = 'general' | 'models' | 'system';
const TABS: SettingsTab[] = ['general', 'models', 'system'];

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-medium text-fg">{title}</p>
        {hint && <p className="mt-0.5 text-sm text-fg-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** Settings: appearance and language, the model NOVA uses, and the system monitor. */
export function SettingsPage() {
  const { t, lang, setLang } = useI18n();
  const navigate = useNavigate();
  const { tab: tabParam } = useParams<{ tab?: string }>();
  const tab = TABS.includes(tabParam as SettingsTab) ? (tabParam as SettingsTab) : 'general';

  return (
    <Page
      title={t('set.title')}
      description={t('set.subtitle')}
      width={tab === 'system' ? 'wide' : 'narrow'}
      toolbar={
        <Tabs<SettingsTab>
          label={t('set.title')}
          value={tab}
          onChange={(next) => navigate(next === 'general' ? '/settings' : `/settings/${next}`)}
          options={TABS.map((value) => ({ value, label: t(`set.tab.${value}`) }))}
        />
      }
    >
      {tab === 'general' && (
        <div className="space-y-4">
          <Card className="divide-y divide-line">
            <Row title={t('set.appearance')} hint={t('theme.hint')}>
              <ThemeSwitch />
            </Row>
            <Row title={t('set.languageLabel')} hint={t('set.languageHint')}>
              <SegmentedControl<Lang>
                label={t('set.languageLabel')}
                value={lang}
                onChange={setLang}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'es', label: 'Español' },
                ]}
              />
            </Row>
          </Card>
          <Card className="divide-y divide-line">
            <Row title={t('set.about')} hint={t('set.version', { version: __APP_VERSION__ })}>
              <Link
                to="/docs"
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-muted"
              >
                <BookOpen className="h-4 w-4" aria-hidden /> {t('set.docsLink')}
              </Link>
            </Row>
          </Card>
        </div>
      )}

      {tab === 'models' && (
        <>
          <p className="mb-4 text-sm text-fg-muted">{t('set.modelsHint')}</p>
          <Card className="p-5">
            <SettingsPanel />
          </Card>
        </>
      )}

      {tab === 'system' && (
        <>
          <p className="mb-4 text-sm text-fg-muted">{t('set.systemHint')}</p>
          <SystemMonitor />
        </>
      )}
    </Page>
  );
}
