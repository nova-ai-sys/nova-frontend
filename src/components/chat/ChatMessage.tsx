import { composeMessage, parseMessage } from '@/lib/attachments';
import { AttachmentList } from './AttachmentCard';
import { NO_PASSWORD_MANAGER } from '@/components/ui/Field';
import { useState, useRef, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Pencil, Check, X, Clock } from 'lucide-react';
import { NovaSparkle } from '@/components/ui/NovaSparkle';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { ToolBadge } from './ToolBadge';
import { ReasoningBlock } from './ReasoningBlock';
import { TokenCounter } from './TokenCounter';
import { AgentFlow, MESSAGE_COLUMN_CLASS, type TaskStateInfo } from './AgentFlowLive';
import type { AgentPlanTask, TokenUsage } from '@/lib/types';
import { useI18n } from '@/lib/i18n';
import { formatDecimal, modelTitle } from '@/lib/modelRouting';

/** Editing a long message grows the textarea up to this many lines; past that
 *  it scrolls instead of pushing the rest of the conversation down the page. */
const MAX_EDIT_LINES = 10;

interface ChatMessageProps {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: { name: string; result: string }[];
  token_usage: TokenUsage | null;
  elapsed_seconds?: number;
  /** The model that answered, shown under the reply; the reason is its title. */
  model?: string;
  route_reason?: string;
  /** What the model reasoned first: folded above the reply, never inside it. */
  reasoning?: string;
  reasoning_seconds?: number;
  isNew?: boolean;
  onEdit?: (id: string, newContent: string) => void;
  plan?: AgentPlanTask[];
  taskStates?: Record<string, TaskStateInfo>;
}

export function ChatMessage({
  id,
  role,
  content,
  tools_used,
  token_usage,
  elapsed_seconds,
  model,
  route_reason,
  reasoning,
  reasoning_seconds,
  isNew = false,
  onEdit,
  plan,
  taskStates,
}: ChatMessageProps) {
  const isUser = role === 'user';
  const { t, lang } = useI18n();
  // A user message may carry files: show them as cards, and its words alone.
  const parsed = useMemo(
    () => (isUser ? parseMessage(content) : { text: content, attachments: [] }),
    [isUser, content],
  );
  const text = parsed.text;
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(text);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  // Width the bubble had when the edit started, so swapping the text for a
  // textarea does not resize the bubble under the user's cursor.
  const [lockedWidth, setLockedWidth] = useState<number | null>(null);

  /** Grow the textarea to fit its content, but never past MAX_EDIT_LINES. */
  const autoSize = (el: HTMLTextAreaElement) => {
    const styles = getComputedStyle(el);
    const lineHeight = parseFloat(styles.lineHeight) || 20;
    // Tailwind's preflight makes every element border-box, so the height we
    // set must cover padding + border on top of the text itself.
    const borders =
      parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
    const padding =
      parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const maxHeight = lineHeight * MAX_EDIT_LINES + padding + borders;

    el.style.height = 'auto';
    const needed = el.scrollHeight + borders; // scrollHeight already includes padding
    el.style.height = `${Math.min(needed, maxHeight)}px`;
    el.style.overflowY = needed > maxHeight ? 'auto' : 'hidden';
  };

  useEffect(() => {
    if (editing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      autoSize(el);
    }
  }, [editing]);

  const handleStartEdit = () => {
    setLockedWidth(bubbleRef.current?.getBoundingClientRect().width ?? null);
    setEditing(true);
  };

  const handleConfirmEdit = () => {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === text) {
      setEditing(false);
      setLockedWidth(null);
      setEditValue(text);
      return;
    }
    setEditing(false);
    setLockedWidth(null);
    // Editing changes the words; the files stay attached.
    onEdit?.(id, composeMessage(trimmed, parsed.attachments));
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setLockedWidth(null);
    setEditValue(text);
  };

  // The orchestrator breakdown is its own block above the reply, not part of
  // the bubble: it is a different kind of content from the answer NOVA wrote,
  // and it needs more width than a message bubble to show a plan with several
  // agents without clipping.
  const showFlow = !isUser && !!plan && plan.length > 0;

  return (
    <motion.div
      className="flex flex-col gap-2"
      initial={isNew ? { opacity: 0, y: 12 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {/* Orchestrator breakdown for this reply — hover a step for detail */}
      {showFlow && <AgentFlow plan={plan} taskStates={taskStates ?? {}} />}

      <div className={`flex gap-3 ${MESSAGE_COLUMN_CLASS} ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
        {/* Avatar – assistant only */}
        {!isUser && (
          <div className="flex h-7 w-7 shrink-0 items-center justify-center text-accent-text" aria-hidden>
            <NovaSparkle className="h-5 w-5" />
          </div>
        )}

        {/* Bubble */}
        <div
          ref={bubbleRef}
          style={editing && lockedWidth ? { width: lockedWidth } : undefined}
          // 75% of a phone's width leaves a bubble barely wider than a few
          // words, so the message takes nearly the whole column there and the
          // side it hangs off still says who wrote it.
          className={`group relative min-w-0 space-y-2 ${
            isUser ? 'max-w-[88%] rounded-3xl bg-muted px-4 py-2.5 text-fg md:max-w-[75%]' : 'flex-1 pt-0.5'
          }`}
        >
          {/* Tool badges */}
          {tools_used.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-1">
              {tools_used.map((tool, i) => (
                <ToolBadge key={`${tool.name}-${i}`} name={tool.name} result={tool.result} />
              ))}
            </div>
          )}

          {!isUser && reasoning && <ReasoningBlock reasoning={reasoning} seconds={reasoning_seconds} />}

          {/* Files attached to the message */}
          {parsed.attachments.length > 0 && (
            <AttachmentList files={parsed.attachments} className={text || editing ? 'pb-1 pt-1' : 'py-1'} />
          )}

          {/* Message text / edit mode */}
          {editing ? (
            <div className="space-y-2">
              <textarea
                {...NO_PASSWORD_MANAGER}
                ref={textareaRef}
                value={editValue}
                onChange={(e) => {
                  setEditValue(e.target.value);
                  autoSize(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleConfirmEdit();
                  }
                  if (e.key === 'Escape') handleCancelEdit();
                }}
                aria-label={t('chat.editMessage')}
                className="scrollbar-thin block w-full resize-none overflow-y-hidden break-words rounded-lg border border-line bg-surface px-2 py-1 text-[15px] leading-relaxed text-fg"
                rows={1}
              />
              <div className="flex justify-end gap-1.5">
                <button
                  onClick={handleCancelEdit}
                  aria-label={t('chat.editCancel')}
                  title={t('chat.editCancel')}
                  className="cursor-pointer rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-muted-strong hover:text-fg"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={handleConfirmEdit}
                  aria-label={t('chat.editConfirm')}
                  title={t('chat.editConfirm')}
                  className="cursor-pointer rounded-lg bg-accent p-1.5 text-accent-fg transition-colors hover:bg-accent-hover"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : isUser ? (
              text ? (
                <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                  {text}
                </div>
              ) : null
            ) : (
              <MarkdownRenderer
                content={content}
                className="text-fg"
              />
            )}

          {/* Edit button for user messages */}
          {isUser && !editing && onEdit && (
            <button
              onClick={handleStartEdit}
              className="absolute -left-9 top-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-fg-muted opacity-0 transition-opacity hover:bg-muted hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
              title={t('chat.editMessage')}
              aria-label={t('chat.editMessage')}
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}

          {/* Token counter & response time for assistant */}
          {!isUser && (token_usage || elapsed_seconds != null || model) && (
            <div className="flex items-center gap-3">
              {token_usage && (
                <TokenCounter
                  /* The backend reports prompt_/completion_tokens (OpenAI
                     naming); older payloads used input_/output_tokens. */
                  inputTokens={token_usage.input_tokens ?? (token_usage.prompt_tokens as number | undefined)}
                  outputTokens={token_usage.output_tokens ?? (token_usage.completion_tokens as number | undefined)}
                  totalTokens={token_usage.total_tokens}
                />
              )}
              {(model || elapsed_seconds != null) && (
                <span
                  className="flex items-center gap-1 text-[11px] text-fg-subtle"
                  title={model ? modelTitle(t, model, route_reason) : undefined}
                >
                  <Clock className="h-2.5 w-2.5" />
                  {model}
                  {model && elapsed_seconds != null && <span aria-hidden>·</span>}
                  {elapsed_seconds != null && `${formatDecimal(elapsed_seconds, lang)} s`}
                </span>
              )}
            </div>
          )}
        </div>
        </div>
    </motion.div>
  );
}
