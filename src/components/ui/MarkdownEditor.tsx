import { NO_PASSWORD_MANAGER } from './Field';
import { useId, useState } from 'react';
import { Columns2, Eye, Pencil } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';
import { SegmentedControl } from './Tabs';
import { useI18n } from '@/lib/i18n';
import { useIsMobile } from '@/hooks/useIsMobile';
import { cn } from '@/lib/utils';

export type MarkdownEditorMode = 'write' | 'split' | 'preview';

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the text field, e.g. "Initial prompt". */
  label: string;
  placeholder?: string;
  /** Called with a `[[wikilink]]` target clicked in the preview. Enables wikilinks. */
  onLinkClick?: (target: string) => void;
  /** ⌘/Ctrl+S in the field. */
  onSave?: () => void;
  readOnly?: boolean;
  /** Starting view; `split` falls back to `write` on a phone. Defaults to `split`. */
  defaultMode?: MarkdownEditorMode;
  /** Extra controls at the end of the toolbar (a save button, a status). */
  toolbar?: React.ReactNode;
  /** Sizing of the whole editor; give it a height (`h-96`, `h-full`, `min-h-…`). */
  className?: string;
  /** Shown in the preview when there is nothing to preview. */
  emptyPreview?: string;
}

/**
 * A Markdown field with a live preview: write, preview, or both side by side.
 * The value is plain Markdown — the component is controlled and keeps no copy.
 */
export function MarkdownEditor({
  value,
  onChange,
  label,
  placeholder,
  onLinkClick,
  onSave,
  readOnly,
  defaultMode = 'split',
  toolbar,
  className,
  emptyPreview,
}: MarkdownEditorProps) {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const [chosen, setChosen] = useState<MarkdownEditorMode>(defaultMode);
  // Side by side needs the width; a phone gets one pane at a time.
  const mode = isMobile && chosen === 'split' ? 'write' : chosen;
  const previewId = useId();

  const options = [
    { value: 'write' as const, label: t('editor.write'), icon: <Pencil className="h-4 w-4" aria-hidden /> },
    ...(isMobile ? [] : [{ value: 'split' as const, label: t('editor.split'), icon: <Columns2 className="h-4 w-4" aria-hidden /> }]),
    { value: 'preview' as const, label: t('editor.preview'), icon: <Eye className="h-4 w-4" aria-hidden /> },
  ];

  return (
    <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface', className)}>
      <div className="@container flex shrink-0 items-center justify-between gap-3 border-b border-line bg-muted/40 px-2.5 py-2">
        <SegmentedControl label={t('editor.view')} value={mode} onChange={setChosen} options={options} compact />
        {toolbar && <div className="flex min-w-0 items-center gap-2">{toolbar}</div>}
      </div>

      <div className={cn('grid min-h-0 flex-1', mode === 'split' ? 'grid-cols-2 divide-x divide-line' : 'grid-cols-1')}>
        {mode !== 'preview' && (
          <textarea
            {...NO_PASSWORD_MANAGER}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (onSave && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                onSave();
              }
            }}
            aria-label={label}
            aria-controls={mode === 'split' ? previewId : undefined}
            placeholder={placeholder}
            readOnly={readOnly}
            spellCheck
            className="focus-plain h-full min-h-0 w-full resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed text-fg placeholder:text-fg-subtle focus:bg-muted/40 focus:outline-none"
          />
        )}
        {mode !== 'write' && (
          <div id={previewId} className="h-full min-h-0 overflow-y-auto p-4 scrollbar-thin" aria-label={t('editor.preview')} role="region">
            {value.trim() ? (
              <MarkdownRenderer content={value} onLinkClick={onLinkClick} />
            ) : (
              <p className="text-sm text-fg-subtle">{emptyPreview ?? t('editor.nothingToPreview')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
