import { useState, useEffect, useRef, useCallback, type DragEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Upload, RotateCcw, DatabaseZap, ChevronDown, FolderKanban } from 'lucide-react';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { WelcomeScreen } from './WelcomeScreen';
import { NovaSparkle } from '@/components/ui/NovaSparkle';
import { AgentBlob } from '@/components/ui/AgentBlob';
import { blobStateForReply } from '@/lib/blobs/tasks';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { ToolBadge } from './ToolBadge';
import { ReasoningBlock } from './ReasoningBlock';
import { PendingActions } from './PendingActions';
import { outcomeText } from './cards';
import { AgentFlow, MESSAGE_COLUMN_CLASS, type TaskStateInfo } from './AgentFlowLive';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { useIsMobile } from '@/hooks/useIsMobile';
import { isSupported, readFile, type FileReadResult } from '@/lib/fileUtils';
import type { AgentPlanTask, OutcomeNote, ToolInfo } from '@/lib/types';
import { projectColour, type WorkspaceProject } from '@/lib/projects';
import { Spinner } from '@/components/ui/Spinner';

/** Three dots that take turns rising: the plain "NOVA is thinking" signal.
 * Wordless on purpose — rotating phrases ("Almost there…") promised progress
 * nobody had measured. Screen readers get one steady label instead. */
function ThinkingDots({ label }: { label: string }) {
  return (
    <span role="status" aria-label={label} className="thinking-dots inline-flex h-6 items-center gap-1.5">
      <span aria-hidden />
      <span aria-hidden />
      <span aria-hidden />
    </span>
  );
}

/** The "back to the latest message" control, minus whatever surface it sits on. */
function JumpButton({ size, label, onClick, className = '' }: {
  size: number;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{ width: size, height: size }}
      className={`flex cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:text-fg ${className}`}
    >
      <ChevronDown className="h-5 w-5 md:h-4 md:w-4" />
    </button>
  );
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: { name: string; result: string }[];
  token_usage: Record<string, unknown> | null;
  elapsed_seconds?: number;
  plan?: AgentPlanTask[];
  taskStates?: Record<string, TaskStateInfo>;
  note?: OutcomeNote;
  model?: string;
  route_reason?: string;
  reasoning?: string;
  reasoning_seconds?: number;
}

interface ChatAreaProps {
  messages: Message[];
  isLoading: boolean;
  isLoadingHistory?: boolean;
  historyUnavailable?: boolean;
  error: string | null;
  streamingContent: string;
  /** The reasoning streamed so far this turn, shown folded above the reply. */
  streamingReasoning?: string;
  streamingTools: ToolInfo[];
  statusMessage: string | null;
  plan?: AgentPlanTask[];
  taskStates?: Record<string, TaskStateInfo>;
  onSend: (message: string, files?: FileReadResult[]) => void;
  onStop?: () => void;
  onRetry: () => void;
  onEditMessage: (id: string, newContent: string) => void;
  sessionId: string;
  onActionResolved?: () => void;
  /** The project this conversation is filed under, if any. */
  project?: WorkspaceProject | null;
  /** A new chat's composer starts with this text (e.g. a result from the inbox). */
  draftText?: string;
}

export function ChatArea({
  messages,
  isLoading,
  isLoadingHistory = false,
  historyUnavailable = false,
  error,
  streamingContent,
  streamingReasoning = '',
  streamingTools,
  plan = [],
  taskStates = {},
  onSend,
  onStop,
  onRetry,
  onEditMessage,
  sessionId,
  onActionResolved,
  project,
  draftText,
}: ChatAreaProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<FileReadResult[]>([]);
  const dragCounter = useRef(0);
  const { toast } = useToast();
  const { t, lang } = useI18n();
  const [showJumpToEnd, setShowJumpToEnd] = useState(false);
  const isMobile = useIsMobile();
  const jumpButtonSize = isMobile ? 48 : 36;

  // The backend's own status text ("Processing", "Loading model...") is an
  // internal signal, not copy — this always drives the bubble's text itself,
  // so a slow model reads as "still working" rather than stuck on a raw
  // backend string forever. While orchestrating, the flow diagram above
  // already shows per-agent progress, so this line only needs to cover the
  // synthesis step after every agent has settled.
  const orchestrating = plan.length > 0;
  const allTasksSettled = orchestrating && plan.every((t) => {
    const s = taskStates[t.id]?.state;
    return s === 'completed' || s === 'failed';
  });
  const thinking = isLoading && !orchestrating && !streamingContent && !streamingReasoning;
  const fallbackWaitingText = orchestrating && allTasksSettled ? t('chat.combining') : null;

  /* Reading back through a long answer means scrolling up, and with a reply
     still streaming there is no obvious way back down. The button only exists
     once there is somewhere to go: within a screen of the end it would just be
     clutter over the conversation. */
  // Whether new content should keep the view at the end. Only scrolling *up*
  // unpins it -- our own smooth scrolls only ever go down -- so a reader who
  // scrolled up stays put while tokens stream in, and the jump-to-end button
  // (or reaching the end again) re-pins it.
  const pinnedToEnd = useRef(true);
  const lastScrollTop = useRef(0);

  const syncJumpToEnd = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const away = el.scrollHeight - el.scrollTop - el.clientHeight > 160;
    if (!away) pinnedToEnd.current = true;
    else if (el.scrollTop < lastScrollTop.current - 2) pinnedToEnd.current = false;
    lastScrollTop.current = el.scrollTop;
    setShowJumpToEnd(away);
  }, []);

  const lastMessageCount = useRef(messages.length);

  useEffect(() => {
    const userSent =
      messages.length > lastMessageCount.current && messages[messages.length - 1]?.role === 'user';
    lastMessageCount.current = messages.length;
    if (pinnedToEnd.current || userSent) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    // Growing the conversation moves the end away without the user scrolling,
    // so the button cannot be left to scroll events alone — re-check once the
    // smooth scroll has landed, which is where the view actually ends up.
    const settled = setTimeout(syncJumpToEnd, 400);
    return () => clearTimeout(settled);
  }, [messages, isLoading, streamingContent, syncJumpToEnd]);

  const jumpToEnd = useCallback(() => {
    pinnedToEnd.current = true;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const handleDragEnter = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current++;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) {
      setIsDragOver(false);
    }
  }, []);

  const handleDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(async (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragOver(false);

    const files = e.dataTransfer.files;
    if (!files.length) return;

    const newFiles: FileReadResult[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(files)) {
      if (!isSupported(file.name)) {
        rejected.push(file.name);
        continue;
      }
      try {
        const result = await readFile(file);
        newFiles.push(result);
      } catch {
        rejected.push(file.name);
      }
    }

    if (rejected.length > 0) {
      toast(
        rejected.length === 1
          ? t('chat.unsupportedFile', { name: rejected[0] })
          : t('chat.unsupportedFiles', { n: rejected.length }),
        'warning',
      );
    }

    if (newFiles.length) {
      setDroppedFiles(newFiles);
    }
  }, [toast, t]);

  const handleDroppedFilesConsumed = useCallback(() => {
    setDroppedFiles([]);
  }, []);

  const isEmpty = messages.length === 0;

  return (
    <div
      className="relative flex h-full flex-col"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Drag overlay */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-surface/90 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div
              className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-dashed border-accent-text bg-accent-soft"
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Upload className="h-8 w-8 text-accent-text" aria-hidden />
            </motion.div>
            <div className="text-center">
              <p className="text-base font-semibold text-fg">
                {t('chat.dropFiles')}
              </p>
              <p className="mt-1 text-sm text-fg-muted">
                {t('chat.dropSub')}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoadingHistory && !isLoading ? (
        /* Loading history animation — skipped while an answer is streaming,
           so returning to a working chat shows the answer, not a spinner. */
        <div className="flex h-full flex-col items-center justify-center">
          <motion.div
            className="flex flex-col items-center gap-4"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2 }}
          >
            <Spinner className="h-6 w-6" label={t('chat.loadingHistory')} />
          </motion.div>
        </div>
      ) : historyUnavailable && isEmpty && !isLoading ? (
        /* Session data unavailable */
        <div className="flex h-full flex-col items-center justify-center px-4 pb-6 max-md:px-3 max-md:pb-1.5">
          <motion.div
            className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-muted px-8 py-8"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <DatabaseZap className="h-7 w-7 text-fg-muted" aria-hidden />
            <div className="text-center">
              <p className="text-sm font-medium text-fg">
                {t('chat.sessionUnavailable')}
              </p>
              <p className="mt-1.5 max-w-xs text-sm text-fg-muted">
                {t('chat.sessionUnavailableDesc')}
              </p>
            </div>
          </motion.div>
          <div className="mt-8 w-full max-w-3xl">
            <ChatInput
              onSend={onSend}
              isLoading={isLoading}
              onStop={onStop}
              externalFiles={droppedFiles}
              onExternalFilesConsumed={handleDroppedFilesConsumed}
            />
          </div>
        </div>
      ) : isEmpty && !isLoading ? (
        /* An empty chat: a greeting and the composer, centred. On a phone the
           composer drops to the bottom edge, where the thumb already is. */
        <div className="welcome-backdrop flex h-full flex-col items-center px-4 pb-6 max-md:px-3 max-md:pb-2 md:justify-center">
          <div className="flex flex-1 flex-col items-center justify-center gap-4 md:mb-8 md:flex-none">
            {project && (
              <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-fg-muted">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: projectColour(project.color) }} />
                {t('chat.inProject', { name: project.name })}
              </p>
            )}
            <WelcomeScreen sessionId={sessionId} />
          </div>

          <div className="w-full max-w-3xl md:mb-[12vh]">
            <ChatInput
              key={sessionId}
              initialValue={draftText}
              onSend={onSend}
              isLoading={isLoading}
              onStop={onStop}
              externalFiles={droppedFiles}
              onExternalFilesConsumed={handleDroppedFilesConsumed}
            />
            <p className="mt-3 hidden text-center text-xs text-fg-subtle md:block">{t('greet.hint')}</p>
          </div>
        </div>
      ) : (
        /* Chat layout: messages scrollable + input at bottom */
        <>
          {/* The phone's bottom padding is what the floating composer stands
              in — without it the last message would end up underneath it. */}
          <div
            ref={scrollerRef}
            onScroll={syncJumpToEnd}
            className="chat-scroller flex-1 overflow-y-auto px-4 py-6 scrollbar-thin max-md:pb-28"
          >
            {/* Wider than the message measure on purpose: bubbles cap
                themselves at `MESSAGE_COLUMN_CLASS`, and the extra room is
                what the agent flow diagram expands into. */}
            <div className="mx-auto max-w-5xl space-y-6">
              {project && (
                <div className={MESSAGE_COLUMN_CLASS}>
                  <p className="inline-flex items-center gap-2 text-xs font-medium text-fg-subtle">
                    <FolderKanban className="h-3.5 w-3.5" aria-hidden />
                    {project.name}
                  </p>
                </div>
              )}
              <AnimatePresence mode="popLayout">
                {messages.map((msg, idx) => (
                  // One malformed message (e.g. non-string content that slipped
                  // past validation) must show as a broken bubble, not take the
                  // whole conversation down — there is no recovering a render
                  // crash without a boundary, and the default is to unmount
                  // everything.
                  <ErrorBoundary key={msg.id} label="chat-message">
                    <ChatMessage
                      id={msg.id}
                      role={msg.role}
                      content={msg.note ? outcomeText(lang, msg.note) : msg.content}
                      tools_used={msg.tools_used}
                      token_usage={msg.token_usage}
                      elapsed_seconds={msg.elapsed_seconds}
                      model={msg.model}
                      route_reason={msg.route_reason}
                      reasoning={msg.reasoning}
                      reasoning_seconds={msg.reasoning_seconds}
                      isNew={idx >= messages.length - 2}
                      onEdit={msg.role === 'user' && !isLoading ? onEditMessage : undefined}
                      plan={msg.plan}
                      taskStates={msg.taskStates}
                    />
                  </ErrorBoundary>
                ))}
              </AnimatePresence>

              <div className={MESSAGE_COLUMN_CLASS}>
                <PendingActions
                  sessionId={sessionId}
                  isLoading={isLoading}
                  onResolved={onActionResolved}
                />
              </div>

              {isLoading && (
                <div className="flex flex-col gap-2">
                  {/* The live diagram sits outside the reply bubble and uses
                      the full column width — inside a message-width box a plan
                      with several agents gets clipped. */}
                  {orchestrating && <AgentFlow plan={plan} taskStates={taskStates} />}

                  {(streamingContent || streamingReasoning || streamingTools.length > 0 || fallbackWaitingText || thinking) && (
                    <div className={`flex gap-3 ${MESSAGE_COLUMN_CLASS}`}>
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center text-accent-text">
                        {/* Until the first word arrives NOVA itself is there,
                            thinking, or at work while a tool runs; the dots
                            beside it carry the status for screen readers. */}
                        {streamingContent ? (
                          <NovaSparkle className="h-5 w-5" thinking />
                        ) : (
                          <AgentBlob agent="nova" state={blobStateForReply(streamingTools)} size={44} className="-m-2" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-2 pt-0.5" aria-live="polite" aria-busy="true">
                        {streamingTools.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pb-1">
                            {streamingTools.map((tool, i) => (
                              <ToolBadge key={`${tool.name}-${i}`} name={tool.name} result={tool.result} />
                            ))}
                          </div>
                        )}

                        {streamingReasoning && (
                          <ReasoningBlock reasoning={streamingReasoning} streaming={!streamingContent} />
                        )}

                        {streamingContent ? (
                          <div className="text-fg">
                            <MarkdownRenderer content={streamingContent} />
                            <span aria-hidden className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-accent" />
                          </div>
                        ) : fallbackWaitingText ? (
                          <div className="flex items-center gap-2.5">
                            <ThinkingDots label={fallbackWaitingText} />
                            <span aria-hidden className="text-sm text-fg-muted">{fallbackWaitingText}</span>
                          </div>
                        ) : thinking ? (
                          <ThinkingDots label={t('chat.thinking')} />
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {error && !isLoading && (
                <motion.div
                  role="alert"
                  className="mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <span className="min-w-0 flex-1 break-words text-sm text-danger-text">{error}</span>
                  <button
                    onClick={onRetry}
                    className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-danger-line bg-surface px-3 py-1.5 text-sm font-medium text-danger-text transition-colors hover:border-danger-text"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t('chat.retry')}
                  </button>
                </motion.div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Lifted out of the flow on a phone so the conversation runs on
              underneath the composer rather than stopping above it.
              No safe-area padding: the composer goes right down to the bottom
              edge, and the clearance the home bar needs is inside the bar —
              the scroller's own bottom padding above it, and the composer's
              rounded body, which keeps the controls off the hardware. */}
          <div className="relative mx-auto w-full max-w-3xl px-4 pb-4 max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:px-3 max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
            {/* Anchored to the composer rather than to the scroll area, so it
                rides above the input in both layouts — the phone's floating
                one and the desktop's in-flow row. */}
            <AnimatePresence>
              {showJumpToEnd && (
                <motion.div
                  className="absolute -top-[68px] left-1/2 z-10 -translate-x-1/2 md:-top-12"
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.9 }}
                  transition={{ duration: 0.15 }}
                >
                  {/* The thumb target is larger on a phone (see
                      `jumpButtonSize`); the surface is the same dark pill on
                      both. */}
                  <JumpButton
                    size={jumpButtonSize}
                    label={t('chat.jumpToEnd')}
                    onClick={jumpToEnd}
                    className="border border-line bg-raised shadow-raised hover:bg-muted"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <ChatInput
              onSend={onSend}
              isLoading={isLoading}
              onStop={onStop}
              externalFiles={droppedFiles}
              onExternalFilesConsumed={handleDroppedFilesConsumed}
            />
          </div>
        </>
      )}
    </div>
  );
}
