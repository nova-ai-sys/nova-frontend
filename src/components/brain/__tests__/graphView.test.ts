import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Simulation, Transform } from '@/lib/brainGraph';
import type { BrainGraph } from '@/lib/types';
import { GraphView } from '../graphView';

/**
 * The graph is drawn on a canvas, outside React, so it is exercised here with
 * a stand-in canvas: events are delivered by hand and the drawing calls are
 * counted. There is no DOM in these tests.
 */

type Handler = (event: Record<string, unknown>) => void;

const graph: BrainGraph = {
  nodes: [
    { id: 'profile.md', title: 'Profile', type: 'profile', project: null },
    { id: 'memories/Tea.md', title: 'Tea', type: 'memory', project: null },
    { id: 'memories/Walks.md', title: 'Walks', type: 'memory', project: null },
  ],
  edges: [
    { source: 'profile.md', target: 'memories/Tea.md' },
    { source: 'profile.md', target: 'memories/Walks.md' },
  ],
};

function fakeCanvas() {
  const handlers = new Map<string, Handler>();
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : (target[key] = vi.fn())),
    set: (target, key: string, value) => {
      target[key] = value;
      return true;
    },
  });
  const canvas = {
    width: 0,
    height: 0,
    style: {} as Record<string, string>,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener: (type: string, handler: Handler) => void handlers.set(type, handler),
    removeEventListener: (type: string) => void handlers.delete(type),
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  };
  const fire = (type: string, event: Record<string, unknown> = {}) =>
    handlers.get(type)?.({ type, pointerId: 1, pointerType: 'mouse', button: 0, preventDefault: vi.fn(), ...event });
  return { canvas: canvas as unknown as HTMLCanvasElement, ctx, fire, handlers };
}

/** The parts of the view the tests look at. */
const inside = (view: GraphView) => view as unknown as { sim: Simulation; transform: Transform };

function screenOf(view: GraphView, id: string) {
  const { sim, transform } = inside(view);
  const i = sim.index.get(id)!;
  return { clientX: sim.x[i] * transform.k + transform.x, clientY: sim.y[i] * transform.k + transform.y };
}

let frames: (() => void)[] = [];
let reducedMotion = false;

/** Run animation frames until the view stops asking for them. */
function runFrames(limit = 2000) {
  let count = 0;
  while (frames.length > 0 && count < limit) {
    frames.shift()!();
    count += 1;
  }
  return count;
}

beforeEach(() => {
  frames = [];
  reducedMotion = false;
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = [];
  });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#123456', fontFamily: 'sans-serif' }));
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: reducedMotion, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(onOpen = vi.fn()) {
  const fake = fakeCanvas();
  const busy = { hidden: true } as HTMLElement;
  const view = new GraphView({ canvas: fake.canvas, busy, onOpen });
  view.setGraph(graph);
  return { ...fake, view, busy, onOpen };
}

describe('GraphView', () => {
  it('animates until the layout settles, then stops asking for frames', () => {
    const { ctx } = mount();
    const count = runFrames();
    expect(count).toBeGreaterThan(1);
    expect(count).toBeLessThan(2000);
    expect(frames).toHaveLength(0);
    expect(ctx.arc).toHaveBeenCalled();
  });

  it('opens a note when it is clicked', () => {
    const { view, fire, onOpen } = mount();
    runFrames();
    const at = screenOf(view, 'memories/Tea.md');
    fire('pointerdown', at);
    fire('pointerup', at);
    expect(onOpen).toHaveBeenCalledWith('memories/Tea.md');
  });

  it('does not open anything when empty space is clicked', () => {
    const { fire, onOpen } = mount();
    runFrames();
    fire('pointerdown', { clientX: 2, clientY: 2 });
    fire('pointerup', { clientX: 2, clientY: 2 });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('moves a dragged note instead of opening it', () => {
    const { view, fire, onOpen } = mount();
    runFrames();
    const at = screenOf(view, 'memories/Tea.md');
    const to = { clientX: at.clientX + 60, clientY: at.clientY + 40 };
    fire('pointerdown', at);
    fire('pointermove', to);
    expect(inside(view).sim.pinned).toBe(inside(view).sim.index.get('memories/Tea.md'));
    expect(screenOf(view, 'memories/Tea.md').clientX).toBeCloseTo(to.clientX, 5);
    fire('pointerup', to);
    expect(onOpen).not.toHaveBeenCalled();
    expect(inside(view).sim.pinned).toBe(-1);
    // The neighbours follow, and it comes to rest again.
    expect(runFrames()).toBeGreaterThan(1);
    expect(frames).toHaveLength(0);
  });

  it('pans when the background is dragged', () => {
    const { view, fire } = mount();
    runFrames();
    const before = { ...inside(view).transform };
    fire('pointerdown', { clientX: 5, clientY: 5 });
    fire('pointermove', { clientX: 55, clientY: 25 });
    fire('pointerup', { clientX: 55, clientY: 25 });
    expect(inside(view).transform).toEqual({ k: before.k, x: before.x + 50, y: before.y + 20 });
  });

  it('zooms with the wheel around the pointer, without scrolling the page', () => {
    const { view, fire } = mount();
    runFrames();
    const before = inside(view).transform.k;
    const preventDefault = vi.fn();
    fire('wheel', { clientX: 400, clientY: 300, deltaY: -200, deltaMode: 0, ctrlKey: false, preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(inside(view).transform.k).toBeGreaterThan(before);
    fire('wheel', { clientX: 400, clientY: 300, deltaY: 600, deltaMode: 0, ctrlKey: false, preventDefault });
    expect(inside(view).transform.k).toBeLessThan(before);
  });

  it('zooms with two fingers', () => {
    const { view, fire } = mount();
    runFrames();
    const before = inside(view).transform.k;
    fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 350, clientY: 20 });
    fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 450, clientY: 20 });
    fire('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 550, clientY: 20 });
    expect(inside(view).transform.k).toBeCloseTo(before * 2, 5);
    fire('pointerup', { pointerId: 2, pointerType: 'touch' });
    fire('pointerup', { pointerId: 1, pointerType: 'touch' });
  });

  it('zooms with the buttons and fits everything back in view', () => {
    const { view } = mount();
    runFrames();
    const fitted = { ...inside(view).transform };
    view.zoomBy(1.3);
    view.panBy(100, 0);
    runFrames();
    expect(inside(view).transform.k).toBeCloseTo(fitted.k * 1.3, 5);
    view.fit();
    runFrames();
    expect(inside(view).transform).toEqual(fitted);
  });

  it('shows a hand over a note and redraws to highlight its neighbours', () => {
    const { view, fire, canvas, ctx } = mount();
    runFrames();
    const draws = vi.mocked(ctx.clearRect as () => void).mock.calls.length;
    fire('pointermove', screenOf(view, 'profile.md'));
    expect(canvas.style.cursor).toBe('pointer');
    expect(runFrames()).toBe(1);
    expect(vi.mocked(ctx.clearRect as () => void).mock.calls.length).toBe(draws + 1);
    fire('pointerleave');
    expect(canvas.style.cursor).toBe('grab');
  });

  it('keeps notes where they are when the graph is filtered', () => {
    const { view } = mount();
    runFrames();
    const before = screenOf(view, 'memories/Tea.md');
    view.setGraph({ nodes: graph.nodes.slice(0, 2), edges: graph.edges.slice(0, 1) });
    const { sim } = inside(view);
    expect(sim.ids).toEqual(['profile.md', 'memories/Tea.md']);
    expect(sim.alpha).toBeLessThan(1);
    const i = sim.index.get('memories/Tea.md')!;
    const { transform } = inside(view);
    expect(sim.x[i] * transform.k + transform.x).toBeCloseTo(before.clientX, 5);
  });

  it('with reduced motion, draws the settled layout once and never animates it', () => {
    reducedMotion = true;
    const { view, busy, ctx } = mount();
    expect(busy.hidden).toBe(false);
    expect(runFrames()).toBeLessThanOrEqual(1);
    expect(ctx.arc).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(busy.hidden).toBe(true);
    expect(inside(view).sim.alpha).toBeLessThan(0.001);
    expect(runFrames()).toBe(1);
    expect(ctx.arc).toHaveBeenCalled();
  });

  it('stops listening and animating when destroyed', () => {
    const { view, handlers } = mount();
    view.destroy();
    expect(handlers.size).toBe(0);
    expect(frames).toHaveLength(0);
  });
});
