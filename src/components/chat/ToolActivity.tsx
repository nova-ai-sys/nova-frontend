import { Brain, Calculator, ChevronRight, Clock, Code, FolderOpen, Globe, Hash, Plug, Repeat, Wrench } from 'lucide-react';
import type { ElementType } from 'react';
import { GitHubIcon, GoogleIcon, MicrosoftIcon } from '@/components/ui/BrandIcons';
import { useI18n } from '@/lib/i18n';
import { currentTool, summarizeTools, toolIcon, toolMeaning, toolPhrase, type ToolIcon } from '@/lib/toolActivity';
import type { ToolInfo } from '@/lib/types';
import './toolActivity.css';

const ICONS: Record<ToolIcon, ElementType<{ className?: string }>> = {
  google: GoogleIcon,
  microsoft: MicrosoftIcon,
  github: GitHubIcon,
  globe: Globe,
  brain: Brain,
  folder: FolderOpen,
  calculator: Calculator,
  clock: Clock,
  routine: Repeat,
  plug: Plug,
  code: Code,
  hash: Hash,
  wrench: Wrench,
};

function ServiceIcon({ icon, className = 'h-3 w-3' }: { icon: ToolIcon; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon className={`shrink-0 ${className}`} />;
}

/**
 * What a reply did with its tools, folded like the reasoning above it:
 * "Used Google Calendar and web search", opening onto the steps in plain words.
 */
export function ToolSummary({ tools }: { tools: { name: string }[] }) {
  const { t, lang } = useI18n();
  if (tools.length === 0) return null;
  const summary = summarizeTools(t, lang, tools);
  return (
    <details className="group/tools text-xs text-fg-subtle" data-tool-summary>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded py-0.5 hover:text-fg-muted [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="h-3 w-3 shrink-0 transition-transform group-open/tools:rotate-90" />
        <span className="flex items-center gap-1" aria-hidden>
          {summary.icons.map((icon) => (
            <ServiceIcon key={icon} icon={icon} />
          ))}
        </span>
        <span className="ml-0.5">{summary.line}</span>
      </summary>
      <ul className="mt-1 space-y-1 border-l-2 border-line pl-3 leading-relaxed text-fg-muted" aria-label={t('tool.steps')}>
        {summary.steps.map((step) => (
          <li key={step.text} className="flex items-center gap-1.5">
            <ServiceIcon icon={step.icon} />
            <span>
              {step.text}
              {step.count > 1 && <span className="text-fg-subtle"> · {t('tool.times', { n: step.count })}</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The turn's tools while NOVA is still at it: the step it is on, with a soft
 * shimmer ("Checking your Google Calendar…"); once nothing is running, the
 * same summary the finished reply will show.
 */
export function ToolActivityLive({ tools }: { tools: ToolInfo[] }) {
  const { t } = useI18n();
  const current = currentTool(tools);
  if (!current) return <ToolSummary tools={tools} />;
  return (
    <div className="flex items-center gap-1.5 py-0.5 text-xs" data-tool-live>
      <ServiceIcon icon={toolIcon(toolMeaning(current.name))} />
      <span className="tool-shimmer">{toolPhrase(t, current.name, 'live')}</span>
    </div>
  );
}
