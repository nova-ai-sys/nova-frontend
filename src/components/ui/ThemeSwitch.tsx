import { Monitor, Moon, Sun } from 'lucide-react';
import { SegmentedControl } from './Tabs';
import { useTheme } from '@/hooks/useTheme';
import { useI18n } from '@/lib/i18n';
import type { ThemeChoice } from '@/lib/theme';

/** System / light / dark. */
export function ThemeSwitch({ iconsOnly, className }: { iconsOnly?: boolean; className?: string }) {
  const { choice, setChoice } = useTheme();
  const { t } = useI18n();
  return (
    <SegmentedControl<ThemeChoice>
      label={t('theme.label')}
      value={choice}
      onChange={setChoice}
      iconsOnly={iconsOnly}
      className={className}
      options={[
        { value: 'system', label: t('theme.system'), icon: <Monitor className="h-3.5 w-3.5" aria-hidden /> },
        { value: 'light', label: t('theme.light'), icon: <Sun className="h-3.5 w-3.5" aria-hidden /> },
        { value: 'dark', label: t('theme.dark'), icon: <Moon className="h-3.5 w-3.5" aria-hidden /> },
      ]}
    />
  );
}
