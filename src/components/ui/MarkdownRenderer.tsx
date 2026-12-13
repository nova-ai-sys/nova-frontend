import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';
import { extractText } from '@/lib/markdown';
import { useI18n } from '@/lib/i18n';
import { wikilinkTarget, wikilinksToMarkdown } from '@/lib/wikilinks';
import 'highlight.js/styles/vs2015.min.css';

/* ── Copy button ──────────────────────────────────────────── */

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const { t } = useI18n();

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [text]);

  return (
    <button
      onClick={handleCopy}
      className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-code-muted transition-colors hover:bg-code-line hover:text-code-fg"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5" aria-hidden /> {t('chat.copied')}
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden /> {t('chat.copy')}
        </>
      )}
    </button>
  );
}

/* ── Inline code ──────────────────────────────────────────── */

export function InlineCode({ children }: { children?: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.86em] text-fg">
      {children}
    </code>
  );
}

/* ── Main renderer ────────────────────────────────────────── */

interface MarkdownRendererProps {
  content: string;
  className?: string;
  /**
   * Called with the target of a `[[wikilink]]` when one is clicked. Passing it
   * is what turns wikilink rendering on; without it `[[…]]` stays plain text.
   */
  onLinkClick?: (target: string) => void;
}

export function MarkdownRenderer({ content, className = '', onLinkClick }: MarkdownRendererProps) {
  const source = onLinkClick ? wikilinksToMarkdown(content) : content;

  // The link handler is read through a ref and the components are built once:
  // new component functions on every render would remount each link, and a
  // link replaced between mouse-down and mouse-up never gets its click.
  const linkClick = useRef(onLinkClick);
  useEffect(() => {
    linkClick.current = onLinkClick;
  });
  const wikilinks = Boolean(onLinkClick);
  const components = useMemo<Components>(
    () => ({
      // Fenced code blocks: wrap <pre> with header + copy button
      pre({ children }) {
        const codeEl = children as React.ReactElement<{
          className?: string;
          children?: ReactNode;
        }>;
        const codeClass = codeEl?.props?.className ?? '';
        const match = /language-(\w+)/.exec(codeClass);
        const lang = match?.[1] ?? '';
        const plainText = extractText(codeEl?.props?.children).replace(/\n$/, '');

        return (
          <div className="group/code my-3 overflow-hidden rounded-xl border border-code-line bg-code text-code-fg">
            <div className="flex items-center justify-between border-b border-code-line bg-code-raised px-4 py-1.5">
              <span className="font-mono text-xs text-code-muted">
                {lang || 'code'}
              </span>
              <CopyButton text={plainText} />
            </div>
            <pre className="code-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed !bg-transparent !m-0">
              {children}
            </pre>
          </div>
        );
      },

      // Inline code (no language class → styled pill)
      code({ className: codeClass, children }) {
        if (/language-/.test(codeClass || '')) {
          return <code className={codeClass}>{children}</code>;
        }
        return <InlineCode>{children}</InlineCode>;
      },

      // Headings
      h1: ({ children }) => (
        <h1 className="mb-3 mt-5 text-xl font-bold">{children}</h1>
      ),
      h2: ({ children }) => (
        <h2 className="mb-2 mt-4 text-lg font-semibold">{children}</h2>
      ),
      h3: ({ children }) => (
        <h3 className="mb-2 mt-3 text-base font-semibold">{children}</h3>
      ),

      // Paragraph
      p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,

      // Lists
      ul: ({ children }) => (
        <ul className="mb-2 list-disc space-y-1 pl-5">{children}</ul>
      ),
      ol: ({ children }) => (
        <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>
      ),
      li: ({ children }) => <li className="leading-relaxed">{children}</li>,

      // Horizontal rule
      hr: () => (
        <hr className="my-4 border-line" />
      ),

      blockquote: ({ children }) => (
        <blockquote className="my-3 border-l-2 border-line-strong pl-4 text-fg-muted">
          {children}
        </blockquote>
      ),

      a: ({ href, children }) => {
        const target = wikilinks ? wikilinkTarget(href) : null;
        if (target !== null) {
          return (
            <a
              href={href}
              data-wikilink={target}
              onClick={(e) => {
                e.preventDefault();
                linkClick.current?.(target);
              }}
              className="rounded bg-accent-soft px-1 py-0.5 font-medium text-accent-text no-underline hover:underline [overflow-wrap:anywhere]"
            >
              {children}
            </a>
          );
        }
        return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent-text underline decoration-accent-line underline-offset-2 hover:text-accent-text [overflow-wrap:anywhere]"
        >
          {children}
        </a>
        );
      },

      // Bold & italic
      strong: ({ children }) => (
        <strong className="font-semibold">{children}</strong>
      ),
      em: ({ children }) => <em>{children}</em>,

      table: ({ children }) => (
        <div className="my-3 overflow-x-auto rounded-xl border border-line">
          <table className="min-w-full divide-y divide-line text-sm">
            {children}
          </table>
        </div>
      ),
      thead: ({ children }) => (
        <thead className="bg-muted">{children}</thead>
      ),
      th: ({ children }) => (
        <th className="px-3 py-2 text-left text-xs font-semibold text-fg-muted">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="px-3 py-2 text-fg">
          {children}
        </td>
      ),
    }),
    [wikilinks],
  );

  return (
    <div className={`markdown-body min-w-0 break-words text-[15px] leading-relaxed [overflow-wrap:anywhere] ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={components}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
