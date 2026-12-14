import { ChevronRight } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { formatDecimal } from '@/lib/modelRouting';
import { reasoningSummary } from '@/lib/reasoning';

interface ReasoningBlockProps {
  reasoning: string;
  /** The model is still writing: the summary says so, and the text grows inside. */
  streaming?: boolean;
  seconds?: number | null;
}

/**
 * What the model reasoned before answering, folded away above the reply.
 *
 * Plain text on purpose, not Markdown: it is the model thinking aloud, not
 * something written for the user, and it must never read as the answer.
 */
export function ReasoningBlock({ reasoning, streaming = false, seconds }: ReasoningBlockProps) {
  const { t, lang } = useI18n();
  const summary = reasoningSummary(t, (s) => formatDecimal(s, lang), { streaming, seconds });
  return (
    <details className="group/reasoning text-xs text-fg-subtle" data-reasoning>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded py-0.5 hover:text-fg-muted [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="h-3 w-3 transition-transform group-open/reasoning:rotate-90" />
        <span className={streaming ? 'animate-pulse' : undefined}>{summary}</span>
      </summary>
      <div className="scrollbar-thin mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-line pl-3 leading-relaxed text-fg-muted">
        {reasoning}
      </div>
    </details>
  );
}
