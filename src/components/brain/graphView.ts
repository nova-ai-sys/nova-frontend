import {
  createSimulation,
  fitTransform,
  isSettled,
  nodeAt,
  reheat,
  stepFor,
  toWorld,
  zoomAround,
  type Simulation,
  type Transform,
} from '@/lib/brainGraph';
import type { BrainGraph, BrainGraphNode, NoteType } from '@/lib/types';
import { NOTE_TYPES, TYPE_COLOUR_VAR, knownType } from './notes';

/**
 * The brain graph on a canvas.
 *
 * It owns the simulation, the view (pan and zoom) and the pointer handling,
 * and draws straight to the canvas: React never re-renders per node or per
 * frame. Frames are only requested while something moves — the layout
 * settling, a drag, a zoom — and stop as soon as it is still.
 *
 * With "reduce motion" on, the layout is worked out in the background in
 * short slices and drawn once, settled.
 */

interface Colours {
  edge: string;
  highlight: string;
  label: string;
  halo: string;
  ring: string;
  byType: Record<NoteType, string>;
  font: string;
}

interface GraphViewOptions {
  canvas: HTMLCanvasElement;
  /** Shown while a settled layout is being worked out (reduced motion). */
  busy?: HTMLElement | null;
  onOpen: (id: string) => void;
}

const SEED = 7;
/** Movement, in CSS pixels, before a press counts as a drag instead of a click. */
const DRAG_THRESHOLD = 4;
const FRAME_BUDGET_MS = 6;
/** A small graph could settle within one frame; a few steps per frame lets it be seen settling. */
const FRAME_STEPS = 3;
const SLICE_BUDGET_MS = 12;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

type Drag =
  | { kind: 'node'; index: number; moved: boolean; startX: number; startY: number }
  | { kind: 'pan'; moved: boolean; startX: number; startY: number; lastX: number; lastY: number };

export class GraphView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly busy: HTMLElement | null;
  private onOpen: (id: string) => void;

  private sim: Simulation = createSimulation({ nodes: [], edges: [] });
  private nodes: BrainGraphNode[] = [];
  private groups: { type: NoteType; members: number[] }[] = [];
  private mark = new Uint8Array(0);

  private transform: Transform = { x: 0, y: 0, k: 1 };
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** Keep the whole graph in view until the user moves it themselves. */
  private autoFit = true;

  private hovered = -1;
  private selected: string | null = null;
  private drag: Drag | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; x: number; y: number } | null = null;

  private frame = 0;
  private slice: ReturnType<typeof setTimeout> | null = null;
  private settling = false;
  private reduced = false;
  private colours: Colours;

  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly themeObserver: MutationObserver | null = null;
  private readonly motionQuery: MediaQueryList | null = null;

  constructor({ canvas, busy = null, onOpen }: GraphViewOptions) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.busy = busy;
    this.onOpen = onOpen;
    this.colours = this.readColours();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    // Not passive: the wheel zooms the graph instead of scrolling the page.
    canvas.addEventListener('wheel', this.onWheel, { passive: false });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
    if (typeof MutationObserver !== 'undefined') {
      // The theme is a class on <html>; the canvas has to pick its colours up again.
      this.themeObserver = new MutationObserver(() => {
        this.colours = this.readColours();
        this.invalidate();
      });
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    if (typeof window.matchMedia === 'function') {
      this.motionQuery = window.matchMedia(REDUCED_MOTION);
      this.reduced = this.motionQuery.matches;
      this.motionQuery.addEventListener('change', this.onMotionChange);
    }
    this.resize();
  }

  destroy(): void {
    const { canvas } = this;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.slice) clearTimeout(this.slice);
    this.frame = 0;
    this.slice = null;
  }

  /* ── What to show ───────────────────────────────────────── */

  setOnOpen(onOpen: (id: string) => void): void {
    this.onOpen = onOpen;
  }

  setGraph(graph: BrainGraph): void {
    // Notes that were already on screen stay where they were.
    const previous = this.sim;
    let carried = 0;
    this.sim = createSimulation(graph, {
      seed: SEED,
      initial: (id) => {
        const i = previous.index.get(id);
        if (i === undefined) return undefined;
        carried += 1;
        return { x: previous.x[i], y: previous.y[i] };
      },
    });
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    this.nodes = this.sim.ids.map((id) => byId.get(id)!);
    this.mark = new Uint8Array(this.nodes.length);

    const members = new Map<NoteType, number[]>();
    this.nodes.forEach((node, i) => {
      const type = knownType(node.type);
      const list = members.get(type);
      if (list) list.push(i);
      else members.set(type, [i]);
    });
    this.groups = NOTE_TYPES.filter((type) => members.has(type)).map((type) => ({ type, members: members.get(type)! }));

    if (carried === 0) this.autoFit = true; // a different graph altogether
    else this.sim.alpha = 0.3; // mostly the same one: adjust, do not reshuffle
    this.hovered = -1;
    this.drag = null;
    this.start();
  }

  setSelected(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.invalidate();
  }

  /* ── Controls ───────────────────────────────────────────── */

  zoomBy(factor: number): void {
    this.autoFit = false;
    this.transform = zoomAround(this.transform, this.width / 2, this.height / 2, factor);
    this.invalidate();
  }

  panBy(dx: number, dy: number): void {
    this.autoFit = false;
    this.transform = { ...this.transform, x: this.transform.x + dx, y: this.transform.y + dy };
    this.invalidate();
  }

  /** Bring the whole graph back into view. */
  fit(): void {
    this.autoFit = true;
    this.invalidate();
  }

  /* ── Simulation loop ────────────────────────────────────── */

  private start(): void {
    if (this.slice) clearTimeout(this.slice);
    this.slice = null;
    this.settling = false;
    if (this.reduced && !isSettled(this.sim)) {
      this.settling = true;
      if (this.busy) this.busy.hidden = false;
      const run = () => {
        this.slice = null;
        if (stepFor(this.sim, SLICE_BUDGET_MS, now)) {
          this.slice = setTimeout(run, 0);
          return;
        }
        this.settling = false;
        if (this.busy) this.busy.hidden = true;
        this.invalidate();
      };
      this.slice = setTimeout(run, 0);
      return;
    }
    if (this.busy) this.busy.hidden = true;
    this.invalidate();
  }

  private invalidate(): void {
    if (this.frame || typeof requestAnimationFrame === 'undefined') return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = () => {
    this.frame = 0;
    if (this.settling) return; // drawn once, when it is done
    const active = this.reduced ? false : stepFor(this.sim, FRAME_BUDGET_MS, now, FRAME_STEPS);
    if (this.autoFit) this.transform = fitTransform(this.sim, this.width, this.height);
    this.draw();
    if (active) this.invalidate();
  };

  private readonly onMotionChange = (e: MediaQueryListEvent) => {
    this.reduced = e.matches;
    this.start();
  };

  /* ── Size and colours ───────────────────────────────────── */

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    if (!this.autoFit && this.width > 0) {
      // Keep the middle of the view in the middle.
      this.transform = {
        ...this.transform,
        x: this.transform.x + (width - this.width) / 2,
        y: this.transform.y + (height - this.height) / 2,
      };
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.invalidate();
  }

  private readColours(): Colours {
    const style = getComputedStyle(this.canvas);
    const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    const byType = {} as Record<NoteType, string>;
    for (const type of NOTE_TYPES) byType[type] = token(TYPE_COLOUR_VAR[type], 'gray');
    return {
      edge: token('--line-strong', 'gray'),
      highlight: token('--accent-text', 'green'),
      label: token('--fg', 'black'),
      halo: token('--surface', 'white'),
      ring: token('--fg', 'black'),
      byType,
      font: `12px ${style.fontFamily || 'sans-serif'}`,
    };
  }

  /* ── Pointer ────────────────────────────────────────────── */

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hit(x: number, y: number, touch: boolean): number {
    const world = toWorld(this.transform, x, y);
    return nodeAt(this.sim, world.x, world.y, (touch ? 12 : 4) / this.transform.k);
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.canvas.setPointerCapture?.(e.pointerId);

    if (this.pointers.size === 2) {
      // A second finger: this is a pinch, not a drag.
      this.releaseNode();
      this.drag = null;
      this.pinch = this.pinchState();
      return;
    }
    const index = this.hit(p.x, p.y, e.pointerType !== 'mouse');
    this.drag =
      index >= 0
        ? { kind: 'node', index, moved: false, startX: p.x, startY: p.y }
        : { kind: 'pan', moved: false, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y };
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);

    if (this.pinch && this.pointers.size >= 2) {
      const next = this.pinchState();
      if (!next) return;
      this.autoFit = false;
      const zoomed = zoomAround(this.transform, next.x, next.y, next.distance / Math.max(this.pinch.distance, 1));
      this.transform = { ...zoomed, x: zoomed.x + next.x - this.pinch.x, y: zoomed.y + next.y - this.pinch.y };
      this.pinch = next;
      this.invalidate();
      return;
    }

    const drag = this.drag;
    if (!drag) {
      if (e.pointerType === 'mouse') this.setHovered(this.hit(p.x, p.y, false));
      return;
    }
    if (!drag.moved && Math.hypot(p.x - drag.startX, p.y - drag.startY) < DRAG_THRESHOLD) return;
    drag.moved = true;
    this.autoFit = false;

    if (drag.kind === 'node') {
      const world = toWorld(this.transform, p.x, p.y);
      this.sim.pinned = drag.index;
      this.sim.x[drag.index] = world.x;
      this.sim.y[drag.index] = world.y;
      if (!this.reduced) reheat(this.sim);
      this.canvas.style.cursor = 'grabbing';
    } else {
      this.transform = {
        ...this.transform,
        x: this.transform.x + p.x - drag.lastX,
        y: this.transform.y + p.y - drag.lastY,
      };
      drag.lastX = p.x;
      drag.lastY = p.y;
      this.canvas.style.cursor = 'grabbing';
    }
    this.invalidate();
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    this.canvas.releasePointerCapture?.(e.pointerId);
    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null;
      return;
    }
    const drag = this.drag;
    this.drag = null;
    this.releaseNode();
    this.canvas.style.cursor = this.hovered >= 0 ? 'pointer' : 'grab';
    if (drag?.kind === 'node' && !drag.moved && e.type === 'pointerup') {
      const id = this.sim.ids[drag.index];
      if (id !== undefined) this.onOpen(id);
    }
  };

  private readonly onPointerLeave = () => {
    if (!this.drag) this.setHovered(-1);
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    // A trackpad pinch arrives as a wheel with ctrlKey and small deltas.
    const speed = e.ctrlKey ? 0.01 : e.deltaMode === 1 ? 0.05 : 0.0015;
    this.autoFit = false;
    this.transform = zoomAround(this.transform, p.x, p.y, Math.exp(-e.deltaY * speed));
    this.invalidate();
  };

  private pinchState(): { distance: number; x: number; y: number } | null {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return null;
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private releaseNode(): void {
    this.sim.pinned = -1;
  }

  private setHovered(index: number): void {
    if (index === this.hovered) return;
    this.hovered = index;
    this.canvas.style.cursor = index >= 0 ? 'pointer' : 'grab';
    this.invalidate();
  }

  /* ── Drawing ────────────────────────────────────────────── */

  private draw(): void {
    const { ctx, sim, dpr, width, height, colours } = this;
    if (!ctx || width === 0 || height === 0) return;
    const { x: tx, y: ty, k } = this.transform;
    const { x, y, radius, links } = sim;
    const n = x.length;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (n === 0) return;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * tx, dpr * ty);

    // The hovered note and the notes it is linked to stand out; the rest fade.
    const focus = this.hovered < n ? this.hovered : -1;
    const mark = this.mark;
    if (focus >= 0) {
      mark.fill(0);
      mark[focus] = 1;
      for (const j of sim.neighbours[focus]) mark[j] = 1;
    }

    // What is on screen, in world units, with room for the biggest node.
    const left = -tx / k - 20;
    const top = -ty / k - 20;
    const right = (width - tx) / k + 20;
    const bottom = (height - ty) / k + 20;
    const onScreen = (i: number) => x[i] >= left && x[i] <= right && y[i] >= top && y[i] <= bottom;

    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = colours.edge;
    ctx.globalAlpha = focus >= 0 ? 0.12 : 0.45;
    ctx.beginPath();
    for (let l = 0; l < links.length; l += 2) {
      const s = links[l];
      const t = links[l + 1];
      if (!onScreen(s) && !onScreen(t)) continue;
      ctx.moveTo(x[s], y[s]);
      ctx.lineTo(x[t], y[t]);
    }
    ctx.stroke();

    if (focus >= 0) {
      ctx.lineWidth = 1.5 / k;
      ctx.strokeStyle = colours.highlight;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      for (const j of sim.neighbours[focus]) {
        ctx.moveTo(x[focus], y[focus]);
        ctx.lineTo(x[j], y[j]);
      }
      ctx.stroke();
    }

    // One path per colour, not one per node.
    for (const group of this.groups) {
      ctx.fillStyle = colours.byType[group.type];
      for (const pass of focus >= 0 ? [0, 1] : [1]) {
        ctx.globalAlpha = pass === 1 ? 1 : 0.2;
        ctx.beginPath();
        for (const i of group.members) {
          if (focus >= 0 && mark[i] !== pass) continue;
          if (!onScreen(i)) continue;
          ctx.moveTo(x[i] + radius[i], y[i]);
          ctx.arc(x[i], y[i], radius[i], 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    const selected = this.selected === null ? undefined : sim.index.get(this.selected);
    if (selected !== undefined) {
      ctx.lineWidth = 2 / k;
      ctx.strokeStyle = colours.ring;
      ctx.beginPath();
      ctx.arc(x[selected], y[selected], radius[selected] + 3 / k, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Names, in screen space so they keep their size whatever the zoom.
    const labelled: number[] = [];
    if (focus >= 0) {
      labelled.push(focus);
      for (const j of sim.neighbours[focus]) if (labelled.length < 40) labelled.push(j);
    } else {
      const limit = k >= 1.3 ? 140 : 60;
      const minDegree = k >= 1.3 ? 0 : k >= 0.6 ? 4 : 9;
      for (let i = 0; i < n && labelled.length < limit; i++) {
        if (i !== selected && sim.degree[i] >= minDegree && onScreen(i)) labelled.push(i);
      }
    }
    if (selected !== undefined && !labelled.includes(selected)) labelled.push(selected);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = colours.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = colours.halo;
    ctx.fillStyle = colours.label;
    for (const i of labelled) {
      const title = this.nodes[i]?.title ?? '';
      const text = title.length > 30 ? `${title.slice(0, 29)}…` : title;
      const sx = x[i] * k + tx;
      const sy = y[i] * k + ty + radius[i] * k + 4;
      ctx.strokeText(text, sx, sy);
      ctx.fillText(text, sx, sy);
    }
  }
}

function now(): number {
  return performance.now();
}
