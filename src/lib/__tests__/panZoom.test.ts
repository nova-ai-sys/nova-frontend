import { describe, expect, it } from 'vitest';
import {
  DOUBLE_TAP_ZOOM,
  TAP_SLOP,
  PAN_STEP,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  applyAction,
  clampPan,
  clampZoom,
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
  type Point,
  type View,
  type WheelInput,
} from '../panZoom';

/** The content point drawn at a viewport point, under a view. */
const contentAt = (view: View, p: Point): Point => ({ x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom });

const viewport = { w: 800, h: 600 };
const content = { w: 400, h: 300 };
const wheel = (over: Partial<WheelInput>): WheelInput => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  ...over,
});

describe('zoomAbout', () => {
  it('keeps the point under the pointer where it is', () => {
    const view = { x: 37, y: -112, zoom: 0.8 };
    const pointer = { x: 513, y: 207 };
    const before = contentAt(view, pointer);
    for (const zoom of [0.25, 1, 1.7, 6]) {
      const after = contentAt(zoomAbout(view, pointer, zoom), pointer);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    }
  });

  it('still keeps it there when the zoom hits a limit', () => {
    const view = { x: 10, y: 20, zoom: 4 };
    const pointer = { x: 300, y: 300 };
    const next = zoomAbout(view, pointer, 50);
    expect(next.zoom).toBe(ZOOM_MAX);
    expect(contentAt(next, pointer).x).toBeCloseTo(contentAt(view, pointer).x, 9);
    expect(zoomAbout(view, pointer, 0.001).zoom).toBe(ZOOM_MIN);
  });

  it('there and back again is where it started', () => {
    const view = { x: 5, y: 6, zoom: 1 };
    const back = zoomAbout(zoomAbout(view, { x: 99, y: 42 }, 3), { x: 99, y: 42 }, 1);
    expect(back.x).toBeCloseTo(view.x, 9);
    expect(back.y).toBeCloseTo(view.y, 9);
  });
});

describe('clampZoom and zoomPercent', () => {
  it('holds the zoom inside its range', () => {
    expect(clampZoom(0)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it('shows whole per cents', () => {
    expect(zoomPercent(1)).toBe(100);
    expect(zoomPercent(0.3333)).toBe(33);
  });
});

describe('clampPan', () => {
  it('leaves a view alone while enough of the content is in sight', () => {
    const view = { x: 200, y: 150, zoom: 1 };
    expect(clampPan(view, viewport, content)).toEqual(view);
  });

  it('keeps 80 px of an ordinary diagram inside every edge', () => {
    // 400 × 300 at 1×: 15% is 60 and 45, so the 80 px floor applies.
    expect(clampPan({ x: 5000, y: 5000, zoom: 1 }, viewport, content)).toEqual({ x: 720, y: 520, zoom: 1 });
    expect(clampPan({ x: -5000, y: -5000, zoom: 1 }, viewport, content)).toEqual({ x: -320, y: -220, zoom: 1 });
  });

  it('keeps 15% of a large one', () => {
    // 400 × 300 at 4× is 1600 × 1200: 15% is 240 and 180.
    expect(clampPan({ x: 5000, y: 5000, zoom: 4 }, viewport, content)).toEqual({ x: 560, y: 420, zoom: 4 });
    expect(clampPan({ x: -5000, y: -5000, zoom: 4 }, viewport, content)).toEqual({ x: -1360, y: -1020, zoom: 4 });
  });

  it('keeps all of a diagram that is smaller than 80 px', () => {
    const tiny = { w: 100, h: 100 };
    // 20 × 20 on screen: it may touch an edge but not cross it.
    expect(clampPan({ x: 5000, y: -5000, zoom: 0.2 }, viewport, tiny)).toEqual({ x: 780, y: 0, zoom: 0.2 });
  });

  it('never asks for more than the viewport can show', () => {
    const narrow = { w: 60, h: 600 };
    const clamped = clampPan({ x: 900, y: 0, zoom: 1 }, narrow, { w: 1000, h: 100 });
    expect(clamped.x).toBe(0); // 60 px of it across the whole 60 px viewport
  });

  it('does nothing before the sizes are known', () => {
    const view = { x: 9999, y: 9999, zoom: 1 };
    expect(clampPan(view, { w: 0, h: 0 }, content)).toEqual(view);
  });
});

describe('fitView', () => {
  it('fills the limiting axis and centres on the other', () => {
    const view = fitView(viewport, { w: 1600, h: 300 });
    expect(view.zoom).toBe(0.5);
    expect(view.x).toBe(0);
    expect(view.y).toBe((600 - 150) / 2);
  });

  it('centres inside the insets', () => {
    const insets = { top: 20, right: 20, bottom: 60, left: 20 };
    const view = fitView(viewport, content, { insets, maxZoom: 1 });
    expect(view.zoom).toBe(1);
    expect(view.x).toBe(20 + (760 - 400) / 2);
    expect(view.y).toBe(20 + (520 - 300) / 2);
  });

  it('does not enlarge past maxZoom, nor shrink past the minimum', () => {
    expect(fitView(viewport, { w: 10, h: 10 }, { maxZoom: 2.5 }).zoom).toBe(2.5);
    expect(fitView(viewport, { w: 80000, h: 10 }).zoom).toBe(ZOOM_MIN);
  });

  it('a fitted view is already inside the pan limits', () => {
    const view = fitView(viewport, { w: 1234, h: 987 });
    expect(clampPan(view, viewport, { w: 1234, h: 987 })).toEqual(view);
  });
});

describe('heightToFit', () => {
  const insets = { top: 20, right: 20, bottom: 60, left: 20 };

  it('hugs a diagram that fits the width', () => {
    expect(heightToFit(800, content, { min: 200, max: 480, insets, maxZoom: 1 })).toBe(380);
  });

  it('shrinks with a diagram wider than the canvas', () => {
    // 1520 wide into 760: half size, 150 tall, plus 80 of insets.
    expect(heightToFit(800, { w: 1520, h: 300 }, { min: 100, max: 480, insets, maxZoom: 1 })).toBe(230);
  });

  it('stays within its bounds', () => {
    expect(heightToFit(800, { w: 400, h: 2000 }, { min: 200, max: 480, insets, maxZoom: 1 })).toBe(480);
    expect(heightToFit(800, { w: 400, h: 10 }, { min: 200, max: 480, insets, maxZoom: 1 })).toBe(200);
    expect(heightToFit(0, content, { min: 200, max: 480 })).toBe(200);
  });
});

describe('pinchView', () => {
  const start = { x: 50, y: 40, zoom: 1 };
  const a = { x: 200, y: 300 };
  const b = { x: 400, y: 300 };

  it('zooms by the change in distance, about the point between the fingers', () => {
    const next = pinchView(start, a, b, { x: 100, y: 300 }, { x: 500, y: 300 });
    expect(next.zoom).toBe(2);
    const mid = { x: 300, y: 300 };
    expect(contentAt(next, mid)).toEqual(contentAt(start, mid));
  });

  it('drags when both fingers move together', () => {
    const next = pinchView(start, a, b, { x: 230, y: 280 }, { x: 430, y: 280 });
    expect(next).toEqual({ x: 80, y: 20, zoom: 1 });
  });

  it('carries the starting midpoint to wherever the fingers are now', () => {
    const under = contentAt(start, { x: 300, y: 300 });
    const next = pinchView(start, a, b, { x: 300, y: 100 }, { x: 600, y: 500 });
    expect(next.zoom).toBeCloseTo(2.5, 9);
    const now = contentAt(next, { x: 450, y: 300 });
    expect(now.x).toBeCloseTo(under.x, 9);
    expect(now.y).toBeCloseTo(under.y, 9);
  });

  it('respects the zoom range and survives two fingers on one spot', () => {
    expect(pinchView(start, a, b, { x: -5000, y: 0 }, { x: 5000, y: 0 }).zoom).toBe(ZOOM_MAX);
    expect(pinchView(start, a, a, a, b).zoom).toBe(1);
  });
});

describe('the wheel', () => {
  const notch = wheel({ deltaY: 100, wheelDeltaY: -120 });
  const macNotch = wheel({ deltaY: 4.000244140625, wheelDeltaY: -120 });
  const lines = wheel({ deltaY: 3, deltaMode: 1 });
  const twoFingers = wheel({ deltaX: 2, deltaY: 14, wheelDeltaY: -42 });
  const twoFingersStraight = wheel({ deltaY: 14, wheelDeltaY: -42 });
  const pinch = wheel({ deltaY: -3.5, ctrlKey: true, wheelDeltaY: 420 });

  it('inside a page, leaves a plain wheel to the page', () => {
    for (const e of [notch, macNotch, lines, twoFingers, twoFingersStraight]) {
      expect(wheelIntent(e, 'modifier')).toBe('ignore');
    }
  });

  it('zooms on a pinch or ⌘/Ctrl + wheel, wherever it is', () => {
    expect(wheelIntent(pinch, 'modifier')).toBe('zoom');
    expect(wheelIntent(pinch, 'free')).toBe('zoom');
    expect(wheelIntent({ ...notch, metaKey: true }, 'modifier')).toBe('zoom');
  });

  it('in the viewer, a mouse wheel zooms and a two-finger scroll pans', () => {
    expect(wheelIntent(notch, 'free')).toBe('zoom');
    expect(wheelIntent(macNotch, 'free')).toBe('zoom');
    expect(wheelIntent(lines, 'free')).toBe('zoom');
    expect(wheelIntent(twoFingers, 'free')).toBe('pan');
    expect(wheelIntent(twoFingersStraight, 'free')).toBe('pan');
  });

  it('scrolling up zooms in, down zooms out, by the same step', () => {
    const out = wheelZoomFactor(notch);
    const into = wheelZoomFactor({ ...notch, deltaY: -100 });
    expect(out).toBeCloseTo(1 / 1.2, 9);
    expect(into).toBeCloseTo(1.2, 9);
  });

  it('takes steps of a sane size whatever the unit', () => {
    for (const e of [notch, macNotch, lines, wheel({ deltaY: 2400 }), wheel({ deltaY: 1, deltaMode: 2 })]) {
      const factor = wheelZoomFactor(e);
      expect(factor).toBeLessThan(1);
      expect(factor).toBeGreaterThanOrEqual(1 / 1.2 - 1e-9);
    }
    expect(wheelZoomFactor(wheel({ deltaY: 0 }))).toBe(1);
  });

  it('follows a pinch closely', () => {
    expect(wheelZoomFactor(pinch)).toBeCloseTo(Math.exp(0.035), 9);
    // One wild event cannot throw the view across the range.
    expect(wheelZoomFactor(wheel({ deltaY: -49, ctrlKey: true }))).toBeCloseTo(Math.exp(0.3), 9);
  });
});

describe('the keyboard', () => {
  const view = { x: 200, y: 150, zoom: 1 };
  const press = (key: string, from: View = view) => {
    const action = keyAction(key);
    if (!action) throw new Error(`no action for ${key}`);
    return applyAction(from, action, viewport, content, { maxZoom: 1 });
  };

  it('arrows move the window over the diagram', () => {
    expect(press('ArrowRight')).toEqual({ ...view, x: 200 - PAN_STEP });
    expect(press('ArrowLeft')).toEqual({ ...view, x: 200 + PAN_STEP });
    expect(press('ArrowDown')).toEqual({ ...view, y: 150 - PAN_STEP });
    expect(press('ArrowUp')).toEqual({ ...view, y: 150 + PAN_STEP });
  });

  it('arrows stop at the pan limit', () => {
    let current = view;
    for (let i = 0; i < 40; i++) current = press('ArrowLeft', current);
    expect(current.x).toBe(720);
  });

  it('+, = and - zoom by one step about the centre', () => {
    const centre = { x: 400, y: 300 };
    for (const key of ['+', '=']) {
      const next = press(key);
      expect(next.zoom).toBe(ZOOM_STEP);
      expect(contentAt(next, centre)).toEqual(contentAt(view, centre));
    }
    expect(press('-').zoom).toBe(1 / ZOOM_STEP);
    expect(press('-', press('+')).zoom).toBeCloseTo(1, 9);
  });

  it('0 fits and 1 goes to actual size', () => {
    const far = { x: -300, y: 400, zoom: 3 };
    expect(press('0', far)).toEqual(fitView(viewport, content, { maxZoom: 1 }));
    const actual = press('1', far);
    expect(actual.zoom).toBe(1);
    expect(contentAt(actual, { x: 400, y: 300 }).x).toBeCloseTo(contentAt(far, { x: 400, y: 300 }).x, 9);
  });

  it('leaves every other key alone', () => {
    for (const key of ['a', 'Enter', ' ', 'Escape', 'Tab', '2']) expect(keyAction(key)).toBeNull();
  });
});

describe('isDoubleTap', () => {
  const first = { time: 1000, point: { x: 100, y: 100 } };

  it('is two taps close in time and place', () => {
    expect(isDoubleTap(first, { time: 1200, point: { x: 108, y: 95 } })).toBe(true);
  });

  it('is not a slow second tap, a distant one, or a first one', () => {
    expect(isDoubleTap(first, { time: 1500, point: first.point })).toBe(false);
    expect(isDoubleTap(first, { time: 1100, point: { x: 180, y: 100 } })).toBe(false);
    expect(isDoubleTap(null, first)).toBe(false);
  });

  it('doubles the zoom', () => {
    expect(DOUBLE_TAP_ZOOM).toBe(2);
  });
});

describe('gridStep', () => {
  it('scales with the zoom but stays in a readable band', () => {
    expect(gridStep(1)).toBe(22);
    for (const zoom of [ZOOM_MIN, 0.37, 0.9, 1.4, 3, ZOOM_MAX]) {
      const step = gridStep(zoom);
      expect(step).toBeGreaterThanOrEqual(22 * 0.75);
      expect(step).toBeLessThan(22 * 1.5);
      // Always the true spacing times a power of two, so the dots stay on the grid.
      expect(Math.log2(step / (22 * zoom)) % 1).toBeCloseTo(0, 9);
    }
  });
});

describe('isDrag', () => {
  const from = { x: 100, y: 100 };

  it('a press that stays within the slop is still a click', () => {
    expect(isDrag(from, from)).toBe(false);
    expect(isDrag(from, { x: 103, y: 100 })).toBe(false);
    expect(isDrag(from, { x: 102, y: 102 })).toBe(false);
  });

  it('becomes a drag once it has travelled the slop, in any direction', () => {
    expect(TAP_SLOP).toBe(4);
    expect(isDrag(from, { x: 104, y: 100 })).toBe(true);
    expect(isDrag(from, { x: 100, y: 96 })).toBe(true);
    expect(isDrag(from, { x: 97, y: 103 })).toBe(true);
  });

  it('takes another slop when asked', () => {
    expect(isDrag(from, { x: 108, y: 100 }, 10)).toBe(false);
    expect(isDrag(from, { x: 110, y: 100 }, 10)).toBe(true);
  });
});

describe('keepAnchor', () => {
  const view = { x: 40, y: 30, zoom: 2 };
  const before = { w: 300, h: 200 };
  const wider = { w: 400, h: 260 };

  it('leaves the view alone when the content grows from its top-left corner', () => {
    expect(keepAnchor(view, before, wider, 'top-left')).toEqual(view);
  });

  it('keeps the middle of the top edge where it was when the content grows to both sides', () => {
    const next = keepAnchor(view, before, wider, 'top');
    // Where the middle of the top edge is drawn: x + (w / 2) · zoom.
    expect(next.x + (wider.w / 2) * next.zoom).toBe(view.x + (before.w / 2) * view.zoom);
    expect(next.y).toBe(view.y);
    expect(next.zoom).toBe(view.zoom);
  });

  it('does the same when the content shrinks, and nothing when only the height changes', () => {
    const back = keepAnchor(keepAnchor(view, before, wider, 'top'), wider, before, 'top');
    expect(back).toEqual(view);
    expect(keepAnchor(view, before, { w: 300, h: 900 }, 'top')).toEqual(view);
  });
});
