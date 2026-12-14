import { Link } from 'react-router-dom';
import { CalendarClock, Plug } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useI18n } from '@/lib/i18n';
import type { AutomationTemplate } from '@/lib/types';
import { missingServices, type ServiceInfo } from './client';
import { describeSchedule, localTimeZone } from './schedule';

interface TemplateGalleryProps {
  templates: AutomationTemplate[];
  services: ServiceInfo;
  onUse: (template: AutomationTemplate) => void;
}

/** Ready-made automations to start from. Choosing one opens the form filled in; nothing is created yet. */
export function TemplateGallery({ templates, services, onUse }: TemplateGalleryProps) {
  const { t } = useI18n();
  const zone = localTimeZone();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {templates.map((template) => {
        const missing = missingServices(template, services);
        return (
          <li key={template.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-[15px] font-semibold text-fg">{template.name}</h3>
            <p className="line-clamp-3 text-sm text-fg-muted">{template.prompt}</p>
            <p className="flex items-center gap-1.5 text-sm text-fg">
              <CalendarClock className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
              {template.schedule ? describeSchedule(template.schedule, t, zone) : template.human}
            </p>
            {missing.length > 0 && (
              <p className="flex items-start gap-1.5 rounded-lg border border-warning-line bg-warning-soft px-2.5 py-2 text-[13px] text-warning-text">
                <Plug className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  {t('automations.templates.needs', { service: missing.join(', ') })}{' '}
                  <Link to="/connections" className="font-medium underline underline-offset-2">
                    {t('automations.templates.connect')}
                  </Link>
                </span>
              </p>
            )}
            <div className="mt-auto pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onUse(template)}
                aria-label={t('automations.templates.useNamed', { name: template.name })}
              >
                {t('automations.templates.use')}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
