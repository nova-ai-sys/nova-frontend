import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import {
  DOUBLE_TAP_ZOOM,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  applyAction,
  clampPan,
  fitView,
  gridStep,
  heightToFit,
  isDoubleTap,
  isDrag,
  keepAnchor,
  keyAction,
  pinchView,
  wheelIntent,
  wheelZoomFactor,
  zoomAbout,
  zoomPercent,
  type ContentAnchor,
  type Insets,
  type KeyAction,
  type Point,
  type Size,
  type Tap,
  type View,
  type WheelMode,
} from '@/lib/panZoom';
import { cn } from '@/lib/utils';

/**
 * NOVA's pan-and-zoom canvas: whatever is put inside can be dragged in any
 * direction and zoomed towards the pointer, with the mouse, a trackpad, touch,
 * a pen or the keyboard.
 *
 * The view is one `{ x, y, zoom }` applied to the content as a single CSS
 * transform. Nothing scrolls, so nothing is limited to an overflow box, and
 * vector content is drawn again by the browser at every zoom — it stays sharp.
 * The arithmetic lives in `lib/panZoom.ts`; this file is the events and the
 * controls.
 */

/** The fitted content keeps clear of the edges and of the toolbar underneath it. */
const FIT_INSETS: Insets = { top: 20, right: 20, bottom: 60, left: 20 };
/** What a press on the canvas may land on and still be that thing's own click,
 *  rather than half of a double-tap. */
const INTERACTIVE = 'button, a[href], input, select, textarea, [role="button"]';

interface Sizes {
  viewport: Size;
  content: Size;
}

type Gesture =
  | { kind: 'drag'; from: Point; view: View; moved: boolean }
  | { kind: 'pinch'; a: number; b: number; fromA: Point; fromB: Point; view: View };

/** Safari's own trackpad-pinch event, which it sends instead of a ctrl-wheel. */
interface SafariGestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

interface PanZoomProps {
  children: ReactNode;
  /** What is on the canvas, for assistive technology. */
  label: string;
  /**
   * `modifier`: a plain wheel is left to the page, and only ⌘/Ctrl + wheel or
   * a pinch zooms — for a canvas inside something people scroll. `free`: the
   * wheel zooms and a two-finger scroll pans — for a canvas that is the screen.
   */
  wheel: WheelMode;
  /** Size the canvas's height to the content fitted to its width, within these
   *  bounds. Without it the canvas fills its parent. */
  autoHeight?: { min: number; max: number };
  /** The most "Fit" will enlarge the content. */
  fitMaxZoom?: number;
  /**
   * What stays in place when the content changes size after the reader has
   * moved the view: its top-left corner (the default) or the middle of its top
   * edge, for content that grows to both sides. Until they have moved it, the
   * view is simply fitted again.
   */
  anchor?: ContentAnchor;
  /** Extra buttons at the end of the toolbar (`PanZoomButton`s). */
  actions?: ReactNode;
  /** Take the focus when a `Modal` opens around this canvas. */
  autoFocus?: boolean;
  className?: string;
}

export function PanZoom({
  children,
  label,
  wheel,
  autoHeight,
  fitMaxZoom = ZOOM_MAX,
  anchor = 'top-left',
  actions,
  autoFocus = false,
  className,
}: PanZoomProps) {
  const { t } = useI18n();
  const instructionsId = useId();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const [sizes, setSizes] = useState<Sizes | null>(null);
  /** `smooth` is whether this view should be eased into (a button, a key) or
   *  shown at once (a drag, a wheel, a resize). Null until first measured. */
  const [state, setState] = useState<{ view: View; smooth: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Whether the reader has moved or zoomed the view themselves. Until they
   *  have, the view follows the canvas's size; afterwards it is theirs. */
  const [byHand, setByHand] = useState(false);

  // The same values for the event handlers, which must not wait for a render
  // between two events of one gesture.
  const sizesRef = useRef<Sizes | null>(null);
  const viewRef = useRef<View | null>(null);
  const byHandRef = useRef(false);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<Tap | null>(null);
  /** Set once a press has turned into a drag, so the click the browser sends
   *  when the button comes up is not taken for a click on what was under it. */
  const swallowClick = useRef(false);
  const fitRef = useRef({ insets: FIT_INSETS, maxZoom: fitMaxZoom });
  const anchorRef = useRef(anchor);
  useEffect(() => {
    fitRef.current = { insets: FIT_INSETS, maxZoom: fitMaxZoom };
    anchorRef.current = anchor;
  }, [fitMaxZoom, anchor]);

  /** Show a view. `hand` says the reader chose it, which ends automatic fitting. */
  const show = useCallback((next: View, options: { smooth?: boolean; hand?: boolean } = {}) => {
    const measured = sizesRef.current;
    if (!measured) return;
    const view = clampPan(next, measured.viewport, measured.content);
    viewRef.current = view;
    if (options.hand !== undefined && options.hand !== byHandRef.current) {
      byHandRef.current = options.hand;
      setByHand(options.hand);
    }
    setState({ view, smooth: options.smooth ?? false });
  }, []);

  /** A toolbar button or a key. */
  const act = useCallback(
    (action: KeyAction) => {
      const measured = sizesRef.current;
      const view = viewRef.current;
      if (!measured || !view) return;
      show(applyAction(view, action, measured.viewport, measured.content, fitRef.current), {
        smooth: true,
        hand: action.type !== 'fit',
      });
    },
    [show],
  );

  // Measure the canvas and the content at its natural size (a transform does
  // not change `offsetWidth`), and again whenever either changes. The view is
  // fitted on every change until the reader has taken hold of it; from then on
  // it is only kept within reach.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const measure = () => {
      const next: Sizes = {
        viewport: { w: viewport.clientWidth, h: viewport.clientHeight },
        content: { w: content.offsetWidth, h: content.offsetHeight },
      };
      if (!next.viewport.w || !next.viewport.h || !next.content.w || !next.content.h) return;
      const previous = sizesRef.current;
      if (
        previous &&
        previous.viewport.w === next.viewport.w &&
        previous.viewport.h === next.viewport.h &&
        previous.content.w === next.content.w &&
        previous.content.h === next.content.h
      ) {
        return;
      }
      sizesRef.current = next;
      setSizes(next);
      const current = viewRef.current;
      if (byHandRef.current && current) {
        // The reader's view: it does not move, whatever the content does.
        show(previous ? keepAnchor(current, previous.content, next.content, anchorRef.current) : current);
      } else {
        show(fitView(next.viewport, next.content, fitRef.current));
      }
    };

    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [show]);

  // The wheel. Registered by hand because React listens passively, and a
  // passive listener cannot stop the page from scrolling under a zoom.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const pointIn = (e: { clientX: number; clientY: number }): Point => {
      const box = viewport.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };

    const onWheel = (e: WheelEvent) => {
      const view = viewRef.current;
      if (!view) return;
      const input = { ...wheelFields(e), wheelDeltaY: (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY };
      const intent = wheelIntent(input, wheel);
      if (intent === 'ignore') return;
      e.preventDefault();
      if (intent === 'zoom') {
        show(zoomAbout(view, pointIn(e), view.zoom * wheelZoomFactor(input)), { hand: true });
      } else {
        show({ ...view, x: view.x - e.deltaX, y: view.y - e.deltaY }, { hand: true });
      }
    };

    // Safari on a Mac reports a trackpad pinch through its own gesture events.
    let gestureZoom = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureZoom = viewRef.current?.zoom ?? 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const view = viewRef.current;
      const pinch = e as SafariGestureEvent;
      if (!view || typeof pinch.scale !== 'number') return;
      show(zoomAbout(view, pointIn(pinch), gestureZoom * pinch.scale), { hand: true });
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('gesturestart', onGestureStart);
    viewport.addEventListener('gesturechange', onGestureChange);
    return () => {
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('gesturestart', onGestureStart);
      viewport.removeEventListener('gesturechange', onGestureChange);
    };
  }, [wheel, show]);

  /* ── Pointers: one drags, two pinch ─────────────────────── */

  const pointOf = (e: ReactPointerEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  /** Start again from the pointers that are down now, so a finger added or
   *  lifted mid-gesture never makes the view jump. */
  const rebase = (moved: boolean) => {
    const view = viewRef.current;
    const down = [...pointers.current.entries()];
    if (!view || down.length === 0) {
      gesture.current = null;
    } else if (down.length === 1) {
      gesture.current = { kind: 'drag', from: down[0][1], view, moved };
    } else {
      const [[a, fromA], [b, fromB]] = down;
      gesture.current = { kind: 'pinch', a, b, fromA, fromB, view };
    }
  };

  /**
   * Take the pointer for the canvas, so a drag carries on outside it. Not done
   * on the way down: a captured pointer's click goes to the canvas, and a
   * button or a link inside the content would never hear its own.
   */
  const capture = (target: HTMLDivElement, pointerId: number) => {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      /* the pointer is already gone: the move and up handlers cope */
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swallowClick.current = false;
    pointers.current.set(e.pointerId, pointOf(e));
    const pinching = pointers.current.size > 1;
    if (pinching) {
      swallowClick.current = true;
      for (const id of pointers.current.keys()) capture(e.currentTarget, id);
    }
    rebase(pinching);
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const point = pointOf(e);
    pointers.current.set(e.pointerId, point);
    const current = gesture.current;
    if (!current) return;

    if (current.kind === 'drag') {
      const dx = point.x - current.from.x;
      const dy = point.y - current.from.y;
      if (!current.moved) {
        if (!isDrag(current.from, point)) return;
        current.moved = true;
        swallowClick.current = true;
        capture(e.currentTarget, e.pointerId);
      }
      show({ ...current.view, x: current.view.x + dx, y: current.view.y + dy }, { hand: true });
      return;
    }

    const a = pointers.current.get(current.a);
    const b = pointers.current.get(current.b);
    if (a && b) show(pinchView(current.view, current.fromA, current.fromB, a, b), { hand: true });
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointers.current.has(e.pointerId)) return;
    const current = gesture.current;
    const point = pointOf(e);
    pointers.current.delete(e.pointerId);

    // A press that went nowhere is a tap; two of them in a row zoom in on the
    // spot (out with Shift). Done here rather than on `dblclick` so a finger
    // and a pen get it too.
    const onControl = e.target instanceof Element && e.target.closest(INTERACTIVE) !== null;
    if (!cancelled && !onControl && current?.kind === 'drag' && !current.moved) {
      const tap: Tap = { time: e.timeStamp, point };
      const view = viewRef.current;
      if (view && isDoubleTap(lastTap.current, tap)) {
        lastTap.current = null;
        const factor = e.shiftKey ? 1 / DOUBLE_TAP_ZOOM : DOUBLE_TAP_ZOOM;
        show(zoomAbout(view, point, view.zoom * factor), { smooth: true, hand: true });
      } else {
        lastTap.current = tap;
      }
    }

    rebase(true);
    if (pointers.current.size === 0) {
      setDragging(false);
      // The click that ends a drag is sent before any timer runs; one that
      // never comes (released outside the window) must not cost the next.
      window.setTimeout(() => {
        swallowClick.current = false;
      }, 0);
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // ⌘+ and friends belong to the browser.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const action = keyAction(e.key);
    if (!action) return;
    e.preventDefault();
    act(action);
  };

  const view = state?.view ?? null;
  const zoom = view?.zoom ?? 1;
  const step = gridStep(zoom);
  const height =
    autoHeight === undefined
      ? undefined
      : sizes
        ? heightToFit(sizes.viewport.w, sizes.content, { ...autoHeight, insets: FIT_INSETS, maxZoom: fitMaxZoom })
        : autoHeight.min;

  return (
    <div className={cn('relative isolate overflow-hidden bg-canvas', className)} style={{ height }}>
      <div
        ref={viewportRef}
        role="application"
        aria-roledescription={t('viewer.role')}
        aria-label={label}
        aria-describedby={instructionsId}
        tabIndex={0}
        data-autofocus={autoFocus ? '' : undefined}
        data-panzoom=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
        // Only reaches the canvas for a pointer it has not captured: a press
        // that wandered off before it became a drag. It is over.
        onPointerLeave={(e) => endPointer(e, true)}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={onKeyDown}
        className={cn(
          'peer focus-plain absolute inset-0 select-none outline-none',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
        style={{
          // Inside a page, a finger moving up or down still scrolls the page
          // until the reader has zoomed the diagram; then the canvas is theirs
          // in every direction, and "Fit" hands the page back.
          touchAction: wheel === 'modifier' && !byHand ? 'pan-y' : 'none',
          backgroundImage:
            'radial-gradient(circle, color-mix(in srgb, var(--line-strong) 34%, transparent) 1px, transparent 1.4px)',
          backgroundSize: `${step}px ${step}px`,
          backgroundPosition: view ? `${view.x}px ${view.y}px` : undefined,
        }}
      >
        <div
          ref={contentRef}
          data-panzoom-content=""
          className="absolute left-0 top-0 w-max origin-top-left"
          style={{
            transform: view ? `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` : undefined,
            transition: state?.smooth ? 'transform 160ms ease-out' : 'none',
            // Not shown until it has been measured and fitted, so it never
            // flashes at the wrong size in a corner.
            visibility: view ? 'visible' : 'hidden',
          }}
        >
          {children}
        </div>
      </div>

      {/* The focus ring, drawn inside the frame: an outline around the canvas
          itself would be clipped by the card that holds it. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 ring-2 ring-inset ring-accent-text peer-focus-visible:opacity-100"
      />

      <p id={instructionsId} className="sr-only">
        {t('viewer.instructions')}
      </p>

      <div
        role="toolbar"
        aria-label={t('viewer.toolbar')}
        className="absolute bottom-2.5 right-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-0.5 rounded-xl border border-line bg-raised/95 p-1 shadow-raised backdrop-blur-sm"
      >
        <PanZoomButton
          label={t('viewer.zoomOut')}
          disabled={zoom <= ZOOM_MIN}
          onClick={() => act({ type: 'zoom', factor: 1 / ZOOM_STEP })}
        >
          <Minus className="h-4 w-4" />
        </PanZoomButton>
        <button
          type="button"
          onClick={() => act({ type: 'actual' })}
          title={t('viewer.resetZoom', { percent: zoomPercent(zoom) })}
          aria-label={t('viewer.resetZoom', { percent: zoomPercent(zoom) })}
          className="h-8 min-w-13 cursor-pointer rounded-lg px-1.5 text-xs font-medium tabular-nums text-fg-muted transition-colors hover:bg-muted hover:text-fg"
        >
          {zoomPercent(zoom)}%
        </button>
        <PanZoomButton
          label={t('viewer.zoomIn')}
          disabled={zoom >= ZOOM_MAX}
          onClick={() => act({ type: 'zoom', factor: ZOOM_STEP })}
        >
          <Plus className="h-4 w-4" />
        </PanZoomButton>
        <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line" />
        <PanZoomButton label={t('viewer.fit')} onClick={() => act({ type: 'fit' })}>
          <Scan className="h-4 w-4" />
        </PanZoomButton>
        {actions}
      </div>
    </div>
  );
}

/** The fields of a wheel event the maths reads — spreading an Event copies nothing. */
function wheelFields(e: WheelEvent) {
  return {
    deltaX: e.deltaX,
    deltaY: e.deltaY,
    deltaMode: e.deltaMode,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
  };
}

interface PanZoomButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> {
  /** The button's name: its tooltip and what a screen reader says. */
  label: string;
}

/** An icon button for the canvas's toolbar. */
export const PanZoomButton = forwardRef<HTMLButtonElement, PanZoomButtonProps>(
  ({ label, className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      title={label}
      aria-label={label}
      className={cn(
        'flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-muted hover:text-fg',
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...props}
    />
  ),
);

PanZoomButton.displayName = 'PanZoomButton';
