import { BlobEngine, type BlobState, type Sprite } from './engine';
import { spriteUrl, type BlobAgent } from './agents';

/**
 * Runs every blob on the page from one requestAnimationFrame loop.
 *
 * - A blob only moves while its canvas is on screen (an IntersectionObserver,
 *   which also sees a canvas clipped by a scrolling or panning box) and the
 *   tab is visible; with nothing to draw, the loop stops altogether.
 * - Each picture is fetched and decoded once, the first time a blob that
 *   wears it comes into view.
 * - The canvas is backed at the device's pixel ratio (at most 2), times the
 *   zoom of any CSS transform around it, so a blob in a zoomed diagram stays
 *   sharp.
 * - With "reduce motion" on, blobs only blink and breathe, slowly.
 */

/* ── Pictures ─────────────────────────────────────────────── */

const sprites = new Map<string, Promise<Sprite>>();

function loadImage(url: string): Promise<Sprite> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

/** The picture in greys, lifted a little so the stand-in reads as neutral. */
function greyscale(sprite: Sprite): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sprite;
  ctx.drawImage(sprite.source, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const grey = Math.min(255, luma * 0.8 + 40);
    px[i] = px[i + 1] = px[i + 2] = grey;
  }
  ctx.putImageData(data, 0, 0);
  return { source: canvas, width: canvas.width, height: canvas.height };
}

export function loadSprite(agent: BlobAgent): Promise<Sprite> {
  const url = spriteUrl(agent);
  const key = agent.desaturate ? `${url}#grey` : url;
  let sprite = sprites.get(key);
  if (!sprite) {
    sprite = agent.desaturate ? loadSprite({ ...agent, desaturate: false }).then(greyscale) : loadImage(url);
    // A failed load may be retried by the next blob that needs it.
    sprite.catch(() => sprites.delete(key));
    sprites.set(key, sprite);
  }
  return sprite;
}

/* ── Sizing ───────────────────────────────────────────────── */

/** Largest side of a canvas's backing store, whatever the zoom. */
const MAX_BACKING = 1200;
/** Frames between two checks of the zoom around a canvas. */
const ZOOM_CHECK_FRAMES = 12;

/**
 * Backing-store size for a canvas `cssW`×`cssH` CSS pixels, drawn at
 * `zoom` times its size by a transform: the pixel ratio is capped at 2, the
 * zoom is taken into account between ¼ and 3, and no side exceeds
 * `MAX_BACKING`.
 */
export function backingSize(cssW: number, cssH: number, dpr: number, zoom: number): { width: number; height: number } {
  const ratio = Math.min(2, Math.max(1, dpr || 1)) * Math.min(3, Math.max(0.25, zoom || 1));
  const cap = Math.min(1, MAX_BACKING / Math.max(1, cssW * ratio, cssH * ratio));
  return {
    width: Math.max(1, Math.round(cssW * ratio * cap)),
    height: Math.max(1, Math.round(cssH * ratio * cap)),
  };
}

/* ── The loop ─────────────────────────────────────────────── */

const runners = new Set<BlobRunner>();
let raf = 0;
let last = 0;
let reduced = false;
let io: IntersectionObserver | null = null;
let ro: ResizeObserver | null = null;
let listening = false;

function anyToDraw(): boolean {
  if (document.hidden) return false;
  for (const runner of runners) if (runner.drawable) return true;
  return false;
}

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const active = [...runners].filter((runner) => runner.drawable);
  // Every read of the layout first, then every write: no forced reflows.
  for (const runner of active) runner.measure();
  for (const runner of active) runner.tick(dt);
  raf = anyToDraw() ? requestAnimationFrame(frame) : 0;
}

function schedule(): void {
  if (typeof window === 'undefined') return;
  const want = anyToDraw();
  if (want && !raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  } else if (!want && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

function listen(): void {
  if (listening) return;
  listening = true;
  document.addEventListener('visibilitychange', schedule);
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (media) {
    reduced = media.matches;
    media.addEventListener?.('change', (e) => {
      reduced = e.matches;
      for (const runner of runners) runner.engine.calm = reduced;
    });
  }
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) byCanvas.get(entry.target)?.setVisible(entry.isIntersecting);
        schedule();
      },
      // A little ahead of the edge, so a blob is already moving as it arrives.
      { rootMargin: '64px' },
    );
  }
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const runner = byCanvas.get(entry.target);
        if (runner) runner.setCssSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
  }
}

const byCanvas = new WeakMap<Element, BlobRunner>();

/** Whether the loop is running right now; for tests and diagnostics. */
export function loopRunning(): boolean {
  return raf !== 0;
}

/** What a blob shows first. A passing "happy" is a reaction to something that
 *  just happened, so a blob that appears already happy-for-a-moment (a
 *  finished task in a reloaded chat) starts at rest instead. */
export function initialBlobState(state: BlobState, happyFor?: number): BlobState {
  return state === 'happy' && happyFor ? 'idle' : state;
}

/** One blob on one canvas, driven by the shared loop. */
export class BlobRunner {
  readonly engine: BlobEngine;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly agent: BlobAgent;
  private sprite: Sprite | null = null;
  private requested = false;
  private visible = false;
  private cssW = 0;
  private cssH = 0;
  private zoom = 1;
  private zoomCheckIn = 0;
  private sizeDirty = true;
  private wanted: BlobState;

  constructor(canvas: HTMLCanvasElement, agent: BlobAgent, state: BlobState, happyFor?: number) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.agent = agent;
    this.engine = new BlobEngine(agent);
    this.wanted = state;
    const first = initialBlobState(state, happyFor);
    if (first !== 'idle') this.engine.setState(first, first === 'happy' ? happyFor : undefined);
    this.cssW = canvas.clientWidth;
    this.cssH = canvas.clientHeight;
  }

  get drawable(): boolean {
    return this.visible && this.sprite !== null && this.ctx !== null;
  }

  start(): void {
    listen();
    this.engine.calm = reduced;
    runners.add(this);
    byCanvas.set(this.canvas, this);
    if (io) io.observe(this.canvas);
    else this.setVisible(true);
    ro?.observe(this.canvas);
  }

  stop(): void {
    runners.delete(this);
    io?.unobserve(this.canvas);
    ro?.unobserve(this.canvas);
    byCanvas.delete(this.canvas);
    schedule();
  }

  setState(state: BlobState, happyFor?: number): void {
    if (state === this.wanted) return;
    this.wanted = state;
    this.engine.setState(state, state === 'happy' ? happyFor : undefined);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible && !this.requested) {
      this.requested = true;
      loadSprite(this.agent).then(
        (sprite) => {
          this.sprite = sprite;
          schedule();
        },
        () => {
          // Leave the canvas empty; the name beside it still says who it is.
          this.requested = false;
        },
      );
    }
  }

  setCssSize(width: number, height: number): void {
    if (width === this.cssW && height === this.cssH) return;
    this.cssW = width;
    this.cssH = height;
    this.sizeDirty = true;
  }

  /** Reads the layout: how much a transform around the canvas scales it. */
  measure(): void {
    if (--this.zoomCheckIn > 0) return;
    this.zoomCheckIn = ZOOM_CHECK_FRAMES;
    if (this.cssW <= 0) return;
    const zoom = this.canvas.getBoundingClientRect().width / this.cssW;
    // Only a real change: a transition passes through every value on its way.
    if (Math.abs(zoom - this.zoom) / Math.max(zoom, this.zoom) > 0.12) {
      this.zoom = zoom;
      this.sizeDirty = true;
    }
  }

  tick(dt: number): void {
    if (!this.ctx || !this.sprite) return;
    if (this.sizeDirty) {
      this.sizeDirty = false;
      const { width, height } = backingSize(this.cssW, this.cssH, window.devicePixelRatio, this.zoom);
      if (this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
      }
    }
    this.engine.update(dt);
    this.engine.draw(this.ctx, this.canvas.width, this.canvas.height, this.sprite);
  }
}
