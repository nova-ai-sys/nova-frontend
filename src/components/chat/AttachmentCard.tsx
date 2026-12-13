import { useState } from 'react';
import { Braces, FileCode, FileSpreadsheet, FileText, FileType, Globe, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { useI18n } from '@/lib/i18n';
import {
  extensionOf,
  formatLabel,
  formatSize,
  kindOf,
  type Attachment,
  type AttachmentKind,
} from '@/lib/attachments';
import { cn } from '@/lib/utils';

const ICONS: Record<AttachmentKind, typeof FileText> = {
  pdf: FileType,
  sheet: FileSpreadsheet,
  code: FileCode,
  data: Braces,
  web: Globe,
  text: FileText,
};

/** Soft tint per kind, from the app's own category colours. */
const TINTS: Record<AttachmentKind, string> = {
  pdf: 'var(--cat-red)',
  sheet: 'var(--cat-green)',
  code: 'var(--cat-violet)',
  data: 'var(--cat-amber)',
  web: 'var(--cat-blue)',
  text: 'var(--fg-muted)',
};

interface AttachmentCardProps {
  file: Attachment;
  /** Shows a remove button (the composer, before sending). */
  onRemove?: () => void;
}

/**
 * A file attached to a message: a square card with its icon, name and format.
 * Opening it shows the copy NOVA has — the text it read from the file.
 */
export function AttachmentCard({ file, onRemove }: AttachmentCardProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const kind = kindOf(file.name);
  const Icon = ICONS[kind];
  const label = formatLabel(file.name);
  const lines = file.content ? file.content.split('\n').length : 0;
  const detail = [
    label,
    file.size !== undefined ? formatSize(file.size) : null,
    t('chatcard.attach.lines', { n: lines }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className="group/att relative list-none">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('chatcard.attach.open', { name: file.name })}
        title={file.name}
        className="flex h-28 w-28 cursor-pointer flex-col justify-between rounded-xl border border-line bg-surface p-2.5 text-left transition-colors hover:border-line-strong hover:bg-muted"
      >
        <span className="flex items-start justify-between gap-1">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted"
            style={{ color: TINTS[kind] }}
          >
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <span className="rounded-md border border-line px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-fg-muted">
            {label}
          </span>
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 break-all text-xs font-medium leading-snug text-fg">{file.name}</span>
          {file.size !== undefined && (
            <span className="mt-0.5 block text-[11px] text-fg-subtle">{formatSize(file.size)}</span>
          )}
        </span>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('chat.removeFile', { name: file.name })}
          title={t('chat.removeFile', { name: file.name })}
          className={cn(
            'absolute -right-1.5 -top-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-fg-muted shadow-card',
            'hover:bg-muted hover:text-fg',
          )}
        >
          <X className="h-3 w-3" aria-hidden />
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={file.name}
        description={detail}
        maxWidthClassName="max-w-3xl"
      >
        {file.content.trim() ? (
          <div className="scrollbar-thin max-h-[65vh] overflow-auto rounded-xl border border-line bg-muted/50 p-4">
            {extensionOf(file.name) === 'md' ? (
              <MarkdownRenderer content={file.content} />
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-fg">
                {file.content}
              </pre>
            )}
          </div>
        ) : (
          <p className="text-sm text-fg-muted">{t('chatcard.attach.empty')}</p>
        )}
        {kind === 'pdf' && <p className="mt-3 text-xs text-fg-subtle">{t('chatcard.attach.pdfNote')}</p>}
      </Modal>
    </li>
  );
}

/** The attachments of one message or of the composer, as a row of cards. */
export function AttachmentList({
  files,
  onRemove,
  className,
}: {
  files: Attachment[];
  onRemove?: (index: number) => void;
  className?: string;
}) {
  const { t } = useI18n();
  if (files.length === 0) return null;
  return (
    <ul aria-label={t('chatcard.attach.list')} className={cn('flex flex-wrap gap-2', className)}>
      {files.map((file, index) => (
        <AttachmentCard
          key={`${file.name}-${index}`}
          file={file}
          onRemove={onRemove ? () => onRemove(index) : undefined}
        />
      ))}
    </ul>
  );
}
