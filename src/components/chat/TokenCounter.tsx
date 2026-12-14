import { Zap } from 'lucide-react';
import { formatTokens } from '@/lib/utils';

interface TokenCounterProps {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export function TokenCounter({ inputTokens, outputTokens, totalTokens }: TokenCounterProps) {
  if (!totalTokens && !inputTokens && !outputTokens) return null;

  return (
    <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
      <Zap className="h-3 w-3 text-accent-text" />
      {inputTokens != null && (
        <span>
          <span className="text-fg-muted">{formatTokens(inputTokens)}</span> in
        </span>
      )}
      {outputTokens != null && (
        <span>
          <span className="text-fg-muted">{formatTokens(outputTokens)}</span> out
        </span>
      )}
      {totalTokens != null && (
        <span className="font-medium text-accent-text">
          Σ {formatTokens(totalTokens)}
        </span>
      )}
    </div>
  );
}
