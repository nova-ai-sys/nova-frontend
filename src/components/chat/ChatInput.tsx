import { AttachmentList } from './AttachmentCard';
import { NO_PASSWORD_MANAGER } from '@/components/ui/Field';
import { useState, useRef, useEffect, type FormEvent, type KeyboardEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowUp, AudioLines, Mic, Paperclip, Square } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { useIsMobile } from '@/hooks/useIsMobile';
import { isSupported, readFile, type FileReadResult } from '@/lib/fileUtils';
import { VOICE_ENABLED } from '@/lib/features';
import { cn } from '@/lib/utils';

/**
 * Where voice mode stands. Only `idle` can happen today — see `lib/features` —
 * but the composer already lays out the other two, so shipping voice later
 * does not move anything.
 */
export type VoiceState = 'idle' | 'listening' | 'speaking';

interface ChatInputProps {
  onSend: (message: string, files?: FileReadResult[]) => void;
  isLoading: boolean;
  /** Cancel the in-flight generation. Omit to hide the stop button. */
  onStop?: () => void;
  externalFiles?: FileReadResult[];
  onExternalFilesConsumed?: () => void;
  disabled?: boolean;
  voiceState?: VoiceState;
  /** Start or stop voice mode. Unused until voice ships. */
  onVoiceToggle?: () => void;
  /** Text the composer starts with, for the user to edit before sending. */
  initialValue?: string;
}

const TOOL_BUTTON =
  'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-fg-muted';

/** The strip that replaces the text field while NOVA listens or speaks. */
function VoiceStatus({ state }: { state: Exclude<VoiceState, 'idle'> }) {
  const { t } = useI18n();
  return (
    <div role="status" className="flex min-h-[2.75rem] flex-1 items-center gap-3 px-2 text-sm text-fg-muted">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent-text">
        <AudioLines className="h-4 w-4 animate-pulse" aria-hidden />
      </span>
      {t(state === 'listening' ? 'voice.listening' : 'voice.speaking')}
    </div>
  );
}

export function ChatInput({
  onSend,
  isLoading,
  onStop,
  externalFiles,
  onExternalFilesConsumed,
  disabled = false,
  voiceState = 'idle',
  onVoiceToggle,
  initialValue,
}: ChatInputProps) {
  const [value, setValue] = useState(initialValue ?? '');
  const [files, setFiles] = useState<FileReadResult[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { t } = useI18n();
  const isMobile = useIsMobile();

  useEffect(() => {
    // A phone would answer this by opening the keyboard over the conversation.
    if (isLoading || isMobile) return;
    // Not while the user is in a dialog or typing in another field: an answer
    // finishing must not pull the cursor out of what they are writing.
    const active = document.activeElement;
    const busyElsewhere =
      document.querySelector('[role="dialog"]') !== null ||
      (active instanceof HTMLElement &&
        active !== textareaRef.current &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable));
    if (!busyElsewhere) textareaRef.current?.focus();
  }, [isLoading, isMobile]);

  // Merge in externally dropped files
  useEffect(() => {
    if (externalFiles && externalFiles.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFiles((prev) => {
        const existingNames = new Set(prev.map((f) => f.name));
        const newFiles = externalFiles.filter((f) => !existingNames.has(f.name));
        return [...prev, ...newFiles];
      });
      onExternalFilesConsumed?.();
    }
  }, [externalFiles, onExternalFilesConsumed]);

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  // A prefilled draft opens tall enough to read, with the cursor at its end.
  useEffect(() => {
    const el = textareaRef.current;
    if (!initialValue || !el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollTop = el.scrollHeight;
  }, [initialValue]);

  const handleFiles = async (fileList: FileList) => {
    const newFiles: FileReadResult[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(fileList)) {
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

    if (newFiles.length) setFiles((prev) => [...prev, ...newFiles]);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if ((!value.trim() && files.length === 0) || isLoading || disabled) return;
    onSend(value.trim(), files.length > 0 ? files : undefined);
    setValue('');
    setFiles([]);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    // Enter sends; while an input method is composing, Enter belongs to it.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const hasContent = value.trim() || files.length > 0;
  const inVoice = VOICE_ENABLED && voiceState !== 'idle';

  return (
    <motion.form
      onSubmit={handleSubmit}
      className="rounded-[1.75rem] border border-line bg-surface shadow-raised transition-colors focus-within:border-line-strong"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      {/* Attached files */}
      <AnimatePresence>
        {files.length > 0 && (
          <motion.div
            className="px-4 pt-3"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <AttachmentList files={files} onRemove={removeFile} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* The field. On a phone the composer is one row: the field sits
          between the tools and the send button instead of above them. */}
      <div className={cn('flex gap-1', isMobile ? 'items-end p-1.5' : 'flex-col px-2 pb-2 pt-1')}>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {isMobile && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            aria-label={t('chat.attach')}
            className={TOOL_BUTTON}
          >
            <Paperclip className="h-[18px] w-[18px]" aria-hidden />
          </button>
        )}

        {inVoice ? (
          <VoiceStatus state={voiceState as Exclude<VoiceState, 'idle'>} />
        ) : (
          <textarea
            {...NO_PASSWORD_MANAGER}
            ref={textareaRef}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              adjustHeight();
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('chat.placeholder')}
            aria-label={t('chat.message')}
            rows={isMobile ? 1 : 2}
            disabled={disabled}
            className={cn(
              'focus-plain min-w-0 resize-none bg-transparent text-[15px] leading-relaxed text-fg placeholder:text-fg-subtle focus:outline-none disabled:opacity-50',
              // In the desktop column a flex-1 basis of 0 overrode the height
              // set from the text, so the box never grew past two lines.
              isMobile ? 'flex-1 px-1 py-2' : 'flex-none px-3 pb-1 pt-3',
            )}
          />
        )}

        <div className={cn('flex items-center gap-1', !isMobile && 'justify-between')}>
          {!isMobile && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                aria-label={t('chat.attach')}
                title={t('chat.attach')}
                className={TOOL_BUTTON}
              >
                <Paperclip className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>
          )}

          <div className="flex items-center gap-1">
            {/* The microphone: voice mode's way in. Present and labelled, but
                switched off until voice ships. */}
            <button
              type="button"
              onClick={onVoiceToggle}
              disabled={!VOICE_ENABLED}
              aria-label={t(inVoice ? 'voice.stop' : 'voice.start')}
              title={t(inVoice ? 'voice.stop' : 'voice.start')}
              aria-pressed={VOICE_ENABLED ? inVoice : undefined}
              className={cn(TOOL_BUTTON, inVoice && 'bg-accent-soft text-accent-text')}
            >
              <Mic className="h-[18px] w-[18px]" aria-hidden />
            </button>

            {/* While generating, the send button becomes a stop button. */}
            {isLoading && onStop ? (
              <button
                type="button"
                onClick={onStop}
                title={t('chat.stop')}
                aria-label={t('chat.stop')}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-fg text-surface transition-opacity hover:opacity-85"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!hasContent || isLoading || disabled}
                aria-label={t('chat.send')}
                title={t('chat.send')}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-fg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-muted-strong disabled:text-fg-subtle"
              >
                <ArrowUp className="h-[18px] w-[18px]" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.form>
  );
}
