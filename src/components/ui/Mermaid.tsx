import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { Modal } from './Modal';
import { PanZoom, PanZoomButton } from './PanZoom';
import { useTheme } from '@/hooks/useTheme';
import { useI18n } from '@/lib/i18n';
import { readToken } from '@/lib/theme';

/**
 * Mermaid diagram, themed to NOVA's green-on-black palette.
 *
 * The library is pulled in with a dynamic `import()` on first render rather
 * than at module scope: mermaid is by far the heaviest dependency in the app
 * (~500 KB gzipped, most of it parsers for diagram types the docs never use),
 * and only the documentation page draws diagrams. Loading it eagerly would put
 * that weight in front of every user who just wants to chat.
 */

/**
 * Mermaid's `base` theme, dressed in the design tokens.
 *
 * Mermaid takes literal colours and cannot resolve CSS custom properties, so
 * the tokens are read as the browser resolved them, at render time — and the
 * diagram is rendered again when the theme flips.
 */
function themeVariables(dark: boolean) {
  const token = (name: string) => readToken(`--${name}`);
  return {
    darkMode: dark,
    background: 'transparent',
    fontFamily: readToken('--font-sans', 'system-ui, sans-serif'),
    fontSize: '13px',

    /* Nodes */
    primaryColor: token('accent-soft'),
    primaryTextColor: token('fg'),
    primaryBorderColor: token('accent-text'),
    secondaryColor: token('muted'),
    secondaryTextColor: token('fg-muted'),
    secondaryBorderColor: token('line-strong'),
    tertiaryColor: token('surface'),
    tertiaryTextColor: token('fg-muted'),
    tertiaryBorderColor: token('line'),
    mainBkg: token('accent-soft'),
    nodeBorder: token('accent-text'),
    nodeTextColor: token('fg'),
    titleColor: token('fg'),
    textColor: token('fg-muted'),

    /* Edges */
    lineColor: token('accent-text'),
    edgeLabelBackground: token('surface'),
    arrowheadColor: token('accent-text'),

    /* Subgraphs */
    clusterBkg: token('muted'),
    clusterBorder: token('accent-line'),

    /* Sequence diagrams */
    actorBkg: token('accent-soft'),
    actorBorder: token('accent-text'),
    actorTextColor: token('fg'),
    actorLineColor: token('accent-line'),
    signalColor: token('accent-text'),
    signalTextColor: token('fg-muted'),
    labelBoxBkgColor: token('accent-soft'),
    labelBoxBorderColor: token('accent-text'),
    labelTextColor: token('fg'),
    loopTextColor: token('fg-muted'),
    noteBkgColor: token('muted'),
    noteBorderColor: token('accent-line'),
    noteTextColor: token('fg-muted'),
    activationBkgColor: token('accent-line'),
    activationBorderColor: token('accent-text'),
    sequenceNumberColor: token('surface'),
  };
}

let mermaidReady: Promise<typeof import('mermaid').default> | null = null;

/** Load mermaid once, shared by every diagram on the page. */
function loadMermaid(): Promise<typeof import('mermaid').default> {
  if (!mermaidReady) mermaidReady = import('mermaid').then(({ default: mermaid }) => mermaid);
  return mermaidReady;
}

/** (Re)configure mermaid for the theme the page is in right now. */
function configure(mermaid: typeof import('mermaid').default, dark: boolean) {
  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    // `strict` keeps mermaid from injecting raw HTML from a label. The
    // diagrams here are authored in this repo, but the setting costs
    // nothing and this component is generic.
    securityLevel: 'strict',
    themeVariables: themeVariables(dark),
    // `useMaxWidth: false` everywhere: it makes mermaid emit an SVG with an
    // explicit pixel width instead of `width: 100%`. This component sizes
    // the diagram itself, by measuring its natural dimensions and scaling
    // to fit — an SVG that stretches to its parent would make that
    // measurement circular and the fit would never settle.
    flowchart: { curve: 'basis', htmlLabels: true, padding: 12, useMaxWidth: false },
    sequence: { mirrorActors: false, useMaxWidth: false },
  });
}

/* ── The rendered diagram ─────────────────────────────────── */

/**
 * The width to lay a diagram out at when its SVG does not carry one. Diagram
 * types that are not configured above come out as `width="100%"` with their
 * natural width in a `max-width` style; on a canvas that sizes itself to its
 * content, 100% of nothing is nothing.
 */
function naturalWidth(svg: string): number | undefined {
  const tag = /<svg[^>]*>/.exec(svg)?.[0] ?? '';
  if (!/width="100%"/.test(tag)) return undefined;
  const width = /max-width:\s*([\d.]+)px/.exec(tag)?.[1];
  return width ? Number(width) : undefined;
}

function Diagram({ svg }: { svg: string }) {
  return (
    <div
      className="[&_svg]:block [&_svg]:h-auto [&_svg]:max-w-none"
      style={{ width: naturalWidth(svg) }}
      // The markup comes from mermaid's own renderer, running in `strict`
      // mode, which keeps raw HTML in a label out of the output.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** Save the diagram as the SVG file it already is. */
function downloadSvg(svg: string, name: string) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.svg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // After the click has been handled, not before.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A file name from a caption: lower case, dashes, nothing a file system minds. */
function fileName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return slug || 'diagram';
}

interface MermaidProps {
  /** The diagram definition, exactly as it would appear in a mermaid fence. */
  chart: string;
  /** Optional caption, shown under the diagram and as the viewer's title. */
  caption?: string;
}

/**
 * A mermaid diagram the reader can actually inspect. In the page it sits
 * fitted to the column on a canvas that can be dragged and zoomed (⌘/Ctrl +
 * wheel or a pinch — a plain wheel keeps scrolling the page); the expand
 * button opens the same diagram in the viewer, a near-fullscreen canvas where
 * the wheel zooms towards the pointer.
 */
export function Mermaid({ chart, caption }: MermaidProps) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement | null>(null);
  const wasExpanded = useRef(false);

  const { t } = useI18n();
  const { resolved } = useTheme();
  const reactId = useId();
  // `useId` produces colons, which are not valid in the CSS selector mermaid
  // builds from this id while rendering.
  const domId = `mermaid-${reactId.replace(/[^a-zA-Z0-9-]/g, '')}`;

  useEffect(() => {
    let cancelled = false;

    loadMermaid()
      .then((mermaid) => {
        configure(mermaid, resolved === 'dark');
        return mermaid.render(domId, chart.trim());
      })
      .then(({ svg: rendered }) => {
        if (!cancelled) setSvg(rendered);
      })
      .catch(() => {
        // A diagram that will not parse must not take the page down with it —
        // the source is still readable, so fall back to showing it verbatim.
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [chart, domId, resolved]);

  // The viewer shows a second copy of the SVG while the first stays in the
  // page. Mermaid scopes its styles and arrowheads by the SVG's id, so the
  // copy gets an id of its own rather than two elements sharing one.
  const viewerSvg = useMemo(() => (svg === null ? null : svg.split(domId).join(`${domId}-viewer`)), [svg, domId]);

  // Closing the viewer puts the focus back on the button that opened it. The
  // Modal restores focus to whatever had it, but a browser that does not focus
  // a button on click (Safari) leaves it nothing to restore.
  useEffect(() => {
    if (wasExpanded.current && !expanded) expandButton.current?.focus();
    wasExpanded.current = expanded;
  }, [expanded]);

  if (failed) {
    return (
      <pre className="my-4 overflow-x-auto rounded-lg border border-line bg-surface/80 p-4 text-sm text-fg-muted code-scroll">
        <code>{chart.trim()}</code>
      </pre>
    );
  }

  const title = caption ?? t('viewer.diagram');

  return (
    <figure className="my-5">
      <div className="overflow-hidden rounded-xl border border-line">
        {svg === null ? (
          <div className="flex h-48 items-center justify-center bg-canvas text-xs text-fg-subtle" role="status">
            {t('viewer.rendering')}
          </div>
        ) : (
          <PanZoom
            label={title}
            wheel="modifier"
            autoHeight={{ min: 200, max: 480 }}
            fitMaxZoom={1}
            className="rounded-[inherit]"
            actions={
              <PanZoomButton ref={expandButton} label={t('viewer.expand')} onClick={() => setExpanded(true)}>
                <Maximize2 className="h-4 w-4" />
              </PanZoomButton>
            }
          >
            <Diagram svg={svg} />
          </PanZoom>
        )}
      </div>

      <Modal
        open={expanded && viewerSvg !== null}
        onClose={() => setExpanded(false)}
        title={title}
        size="viewer"
        description={
          <>
            <span className="pointer-coarse:hidden">{t('viewer.hint')}</span>
            <span className="hidden pointer-coarse:inline">{t('viewer.hintTouch')}</span>
          </>
        }
      >
        {viewerSvg !== null && (
          <PanZoom
            label={title}
            wheel="free"
            fitMaxZoom={2.5}
            autoFocus
            className="h-full"
            actions={
              <>
                <PanZoomButton label={t('viewer.download')} onClick={() => downloadSvg(svg ?? viewerSvg, fileName(title))}>
                  <Download className="h-4 w-4" />
                </PanZoomButton>
                <PanZoomButton label={t('viewer.close')} onClick={() => setExpanded(false)}>
                  <Minimize2 className="h-4 w-4" />
                </PanZoomButton>
              </>
            }
          >
            <Diagram svg={viewerSvg} />
          </PanZoom>
        )}
      </Modal>

      {caption && (
        <figcaption className="mt-2 text-center text-xs text-fg-subtle">{caption}</figcaption>
      )}
    </figure>
  );
}
