/**
 * The maths of NOVA's pan-and-zoom canvas (`components/ui/PanZoom.tsx`).
 *
 * A view is where the content sits inside its viewport: `x`/`y` is the
 * position of the content's top-left corner, in viewport pixels, and `zoom`
 * is its scale (1 = natural size). The canvas applies it as one transform,
 * `translate(x, y) scale(zoom)` from the top-left corner, so a content point
 * `c` is drawn at `x + c · zoom`.
 *
 * Everything here is a pure function of plain numbers, so it is tested
 * without a browser.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** Space kept free around a fitted diagram, per side, in viewport pixels. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 8;
/** One press of a zoom button or key. */
export const ZOOM_STEP = 1.25;
/** One double-click or double-tap. */
export const DOUBLE_TAP_ZOOM = 2;
/** One press of an arrow key, in viewport pixels. */
export const PAN_STEP = 64;

/** How much of the content must stay inside the viewport: a share of it… */
const KEEP_SHARE = 0.15;
/** …or this many pixels, whichever is more. */
const KEEP_PX = 80;

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampZoom(zoom: number): number {
  return clamp(zoom, ZOOM_MIN, ZOOM_MAX);
}

/** The zoom as the toolbar shows it. */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}

/**
 * Change the zoom so that whatever is under `point` (viewport pixels) is
 * still under it afterwards — the difference between zooming "into the
 * cursor" and zooming into a corner and having to go and find the thing.
 */
export function zoomAbout(view: View, point: Point, zoom: number): View {
  const next = clampZoom(zoom);
  const ratio = next / view.zoom;
  return {
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
    zoom: next,
  };
}

/** The range one axis of the view may take so that enough content stays visible. */
function panRange(scaled: number, viewport: number): [number, number] {
  const keep = Math.min(scaled, viewport, Math.max(scaled * KEEP_SHARE, KEEP_PX));
  return [keep - scaled, viewport - keep];
}

/**
 * Stop the content from being dragged out of sight: at least 15% of it (or
 * 80 px, or all of it when it is smaller than that) stays inside the viewport
 * on each axis. Inside that range the view is left alone.
 */
export function clampPan(view: View, viewport: Size, content: Size): View {
  if (!viewport.w || !viewport.h || !content.w || !content.h) return view;
  const [minX, maxX] = panRange(content.w * view.zoom, viewport.w);
  const [minY, maxY] = panRange(content.h * view.zoom, viewport.h);
  return { x: clamp(view.x, minX, maxX), y: clamp(view.y, minY, maxY), zoom: view.zoom };
}

export interface FitOptions {
  insets?: Insets;
  /** Never enlarge beyond this when fitting: a three-box diagram blown up to
   *  fill a wall reads worse than the same diagram at its natural size. */
  maxZoom?: number;
}

/** The whole content in view, as large as the options allow, and centred. */
export function fitView(viewport: Size, content: Size, options: FitOptions = {}): View {
  const insets = options.insets ?? NO_INSETS;
  if (!viewport.w || !viewport.h || !content.w || !content.h) return { x: insets.left, y: insets.top, zoom: 1 };
  const room = {
    w: Math.max(1, viewport.w - insets.left - insets.right),
    h: Math.max(1, viewport.h - insets.top - insets.bottom),
  };
  const zoom = clamp(
    Math.min(room.w / content.w, room.h / content.h),
    ZOOM_MIN,
    Math.min(ZOOM_MAX, options.maxZoom ?? ZOOM_MAX),
  );
  return {
    x: insets.left + (room.w - content.w * zoom) / 2,
    y: insets.top + (room.h - content.h * zoom) / 2,
    zoom,
  };
}

/**
 * How tall an inline canvas should be: tall enough for the content fitted to
 * the canvas's width, within `min` and `max`. It depends on the width alone,
 * never on the canvas's own height, so the layout settles in one pass.
 */
export function heightToFit(
  viewportWidth: number,
  content: Size,
  options: FitOptions & { min: number; max: number },
): number {
  const insets = options.insets ?? NO_INSETS;
  if (!viewportWidth || !content.w || !content.h) return options.min;
  const room = Math.max(1, viewportWidth - insets.left - insets.right);
  const zoom = clamp(room / content.w, ZOOM_MIN, Math.min(ZOOM_MAX, options.maxZoom ?? ZOOM_MAX));
  return clamp(Math.ceil(content.h * zoom + insets.top + insets.bottom), options.min, options.max);
}

/**
 * Two fingers on the canvas. The zoom follows the distance between them, and
 * the content point that was half-way between the fingers when they landed
 * stays half-way between them — so a pinch also drags.
 */
export function pinchView(start: View, startA: Point, startB: Point, a: Point, b: Point): View {
  const startSpan = Math.hypot(startA.x - startB.x, startA.y - startB.y);
  const span = Math.hypot(a.x - b.x, a.y - b.y);
  const zoom = clampZoom(startSpan > 0 ? (start.zoom * span) / startSpan : start.zoom);
  const ratio = zoom / start.zoom;
  const startMid = { x: (startA.x + startB.x) / 2, y: (startA.y + startB.y) / 2 };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return {
    x: mid.x - (startMid.x - start.x) * ratio,
    y: mid.y - (startMid.y - start.y) * ratio,
    zoom,
  };
}

/* ── Wheel ────────────────────────────────────────────────── */

/** The parts of a WheelEvent the canvas looks at. */
export interface WheelInput {
  deltaX: number;
  deltaY: number;
  /** 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  /** The legacy `wheelDeltaY`, where the browser still reports it. */
  wheelDeltaY?: number;
}

/**
 * `modifier`: the canvas sits in a page people are reading, so a plain wheel
 * belongs to the page. `free`: the canvas is the whole screen, so it takes
 * every wheel event.
 */
export type WheelMode = 'modifier' | 'free';

/**
 * A two-finger scroll on a trackpad, as opposed to a notch of a mouse wheel.
 * Browsers do not say which it was, but they give it away: a wheel reports
 * whole lines (Firefox) or a legacy `wheelDelta` of 120 per notch, while a
 * trackpad reports pixels on both axes with a legacy delta of exactly three
 * times the modern one.
 */
function isTrackpadScroll(e: WheelInput): boolean {
  if (e.deltaMode !== 0) return false;
  if (e.deltaX !== 0) return true;
  // No legacy delta to compare with: small pixel deltas are a trackpad's.
  if (!e.wheelDeltaY) return Math.abs(e.deltaY) < 50;
  return Math.abs(e.wheelDeltaY) === Math.abs(e.deltaY) * 3;
}

/**
 * What a wheel event means to the canvas. A pinch on a trackpad arrives as a
 * wheel event with `ctrlKey` set, which is also what ⌘/Ctrl + wheel looks
 * like — both zoom, everywhere.
 */
export function wheelIntent(e: WheelInput, mode: WheelMode): 'zoom' | 'pan' | 'ignore' {
  if (e.ctrlKey || e.metaKey) return 'zoom';
  if (mode === 'modifier') return 'ignore';
  return isTrackpadScroll(e) ? 'pan' : 'zoom';
}

/** The factor one wheel event multiplies the zoom by. Scrolling up zooms in. */
export function wheelZoomFactor(e: WheelInput): number {
  if (e.deltaY === 0) return 1;
  // A pinch reports small, continuous deltas: follow them closely.
  if (e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50) {
    return Math.exp(-clamp(e.deltaY, -30, 30) * 0.01);
  }
  // A wheel reports notches, in units that differ per browser and system
  // (100 px, 3 lines, 4 px with acceleration…). Count each event as between a
  // quarter and a whole notch.
  const pixels = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
  const notches = clamp(Math.abs(pixels) / 100, 0.25, 1);
  return Math.exp(-Math.sign(e.deltaY) * notches * Math.log(1.2));
}

/* ── Keyboard ─────────────────────────────────────────────── */

export type KeyAction =
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'zoom'; factor: number }
  | { type: 'fit' }
  | { type: 'actual' };

/**
 * What a key does on a focused canvas. The arrows move the reader's window
 * over the diagram — right shows what is further right — as a map does.
 */
export function keyAction(key: string): KeyAction | null {
  switch (key) {
    case 'ArrowLeft':
      return { type: 'pan', dx: PAN_STEP, dy: 0 };
    case 'ArrowRight':
      return { type: 'pan', dx: -PAN_STEP, dy: 0 };
    case 'ArrowUp':
      return { type: 'pan', dx: 0, dy: PAN_STEP };
    case 'ArrowDown':
      return { type: 'pan', dx: 0, dy: -PAN_STEP };
    case '+':
    case '=':
      return { type: 'zoom', factor: ZOOM_STEP };
    case '-':
    case '_':
      return { type: 'zoom', factor: 1 / ZOOM_STEP };
    case '0':
      return { type: 'fit' };
    case '1':
      return { type: 'actual' };
    default:
      return null;
  }
}

/** The view after an action from the keyboard or the toolbar. Zoom is about the centre. */
export function applyAction(
  view: View,
  action: KeyAction,
  viewport: Size,
  content: Size,
  fit: FitOptions = {},
): View {
  const centre = { x: viewport.w / 2, y: viewport.h / 2 };
  switch (action.type) {
    case 'pan':
      return clampPan({ ...view, x: view.x + action.dx, y: view.y + action.dy }, viewport, content);
    case 'zoom':
      return clampPan(zoomAbout(view, centre, view.zoom * action.factor), viewport, content);
    case 'actual':
      return clampPan(zoomAbout(view, centre, 1), viewport, content);
    case 'fit':
      return fitView(viewport, content, fit);
  }
}

/* ── Taps ─────────────────────────────────────────────────── */

export interface Tap {
  /** Milliseconds, from any monotonic clock. */
  time: number;
  point: Point;
}

/** Two taps close enough in time and place to be one double-tap. */
export function isDoubleTap(first: Tap | null, second: Tap): boolean {
  if (!first) return false;
  const gap = second.time - first.time;
  const distance = Math.hypot(second.point.x - first.point.x, second.point.y - first.point.y);
  return gap >= 0 && gap <= 350 && distance <= 30;
}

/**
 * A pointer that travels less than this between going down and coming up was
 * a tap (or a click on whatever is under it), not a drag.
 */
export const TAP_SLOP = 4;

/** Whether a pointer that went down at `from` and is now at `to` is dragging. */
export function isDrag(from: Point, to: Point, slop = TAP_SLOP): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= slop;
}

/* ── Content that changes size ────────────────────────────── */

/**
 * The point of the content that stays where it is when the content changes
 * size under a view the reader has chosen. `top-left` suits content that grows
 * to the right and downwards; `top` suits content laid out around its vertical
 * axis (a tree under its root), which grows to both sides at once.
 */
export type ContentAnchor = 'top-left' | 'top';

/** The same view after the content went from `previous` to `next`, with the anchor held still. */
export function keepAnchor(view: View, previous: Size, next: Size, anchor: ContentAnchor): View {
  if (anchor === 'top-left') return view;
  return { ...view, x: view.x - ((next.w - previous.w) / 2) * view.zoom };
}

/* ── Background ───────────────────────────────────────────── */

/**
 * The spacing of the dotted background at a zoom. The dots travel and scale
 * with the content, which is what makes movement visible on an empty stretch
 * of canvas; the spacing wraps by powers of two so the dots never crowd into
 * a grey wash nor thin out to nothing.
 */
export function gridStep(zoom: number, base = 22): number {
  let step = base * zoom;
  while (step < base * 0.75) step *= 2;
  while (step >= base * 1.5) step /= 2;
  return step;
}
