import { useEffect, useId, useRef } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import type { BrainGraph } from '@/lib/types';
import { GraphView } from './graphView';

interface BrainGraphCanvasProps {
  /** The notes and links to draw (already filtered). */
  graph: BrainGraph;
  /** The note that is open, ringed in the graph. */
  selected: string | null;
  onOpen: (path: string) => void;
}

const PAN_STEP = 48;
const ZOOM_STEP = 1.3;

/**
 * The graph of notes. The drawing and the simulation live in `GraphView`,
 * outside React: this component only hands it the data and the buttons.
 */
export function BrainGraphCanvas({ graph, selected, onOpen }: BrainGraphCanvasProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busyRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<GraphView | null>(null);
  const hintId = useId();

  useEffect(() => {
    if (!canvasRef.current) return;
    const view = new GraphView({ canvas: canvasRef.current, busy: busyRef.current, onOpen: () => {} });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => viewRef.current?.setOnOpen(onOpen), [onOpen]);
  useEffect(() => viewRef.current?.setGraph(graph), [graph]);
  useEffect(() => viewRef.current?.setSelected(selected), [selected]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const view = viewRef.current;
    if (!view || e.target !== e.currentTarget) return;
    if (e.key === 'ArrowLeft') view.panBy(PAN_STEP, 0);
    else if (e.key === 'ArrowRight') view.panBy(-PAN_STEP, 0);
    else if (e.key === 'ArrowUp') view.panBy(0, PAN_STEP);
    else if (e.key === 'ArrowDown') view.panBy(0, -PAN_STEP);
    else if (e.key === '+' || e.key === '=') view.zoomBy(ZOOM_STEP);
    else if (e.key === '-') view.zoomBy(1 / ZOOM_STEP);
    else if (e.key === '0') view.fit();
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={t('brain.graph.label', { n: graph.nodes.length })}
      aria-describedby={hintId}
      onKeyDown={onKeyDown}
      className="relative h-full min-h-0 w-full overflow-hidden rounded-[inherit]"
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className="absolute inset-0 block h-full w-full cursor-grab touch-none select-none"
      />
      <p id={hintId} className="sr-only">
        {t('brain.graph.keyboardHint')}
      </p>

      <div
        ref={busyRef}
        hidden
        className="absolute inset-0 flex items-center justify-center gap-2 bg-surface text-sm text-fg-muted [&[hidden]]:hidden"
      >
        <Spinner className="h-4 w-4" /> {t('brain.graph.arranging')}
      </div>

      <div className="absolute bottom-3 right-3 flex flex-col gap-1 rounded-xl border border-line bg-raised p-1 shadow-card">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => viewRef.current?.zoomBy(ZOOM_STEP)}
          aria-label={t('brain.graph.zoomIn')}
          title={t('brain.graph.zoomIn')}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => viewRef.current?.zoomBy(1 / ZOOM_STEP)}
          aria-label={t('brain.graph.zoomOut')}
          title={t('brain.graph.zoomOut')}
        >
          <Minus className="h-4 w-4" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => viewRef.current?.fit()}
          aria-label={t('brain.graph.fit')}
          title={t('brain.graph.fit')}
        >
          <Maximize className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
