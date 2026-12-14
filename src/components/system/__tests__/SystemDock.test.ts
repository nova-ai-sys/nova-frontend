import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findAll, render, resetHooks, settle, type AnyElement } from '@/components/projects/__tests__/hookHarness';
import { DOCK_PANEL_ID, SystemDock } from '../SystemDock';
import { macSample } from './fixtures';

vi.mock('react', async (original) =>
  (await import('@/components/projects/__tests__/hookHarness')).mockReact(await original<typeof import('react')>()),
);
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ lang: 'en', t: (key: string) => key }) }));

const motionPrefs = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', () => ({
  AnimatePresence: 'AnimatePresence',
  motion: { section: 'motion.section' },
  useReducedMotion: () => motionPrefs.reduced,
}));

const getSystemMetrics = vi.fn();
vi.mock('@/lib/api', () => ({ getSystemMetrics: (signal?: AbortSignal) => getSystemMetrics(signal) }));

type Listener = (event: unknown) => void;

/** Just enough of a document: listeners, tab visibility and what is on top. */
function fakeDocument() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    activeElement: null as unknown,
    visibilityState: 'visible' as 'visible' | 'hidden',
    onTop: null as unknown,
    querySelector() {
      return this.onTop;
    },
    addEventListener(type: string, fn: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn);
    },
    count: (type: string) => listeners.get(type)?.size ?? 0,
    fire(type: string, event: unknown = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
  };
}

const has = (attribute: string) => (element: AnyElement) => attribute in (element.props ?? {});
const isPanel = (element: AnyElement) => element.props?.id === DOCK_PANEL_ID;

describe('SystemDock', () => {
  let doc: ReturnType<typeof fakeDocument>;
  let hideTab = false;
  const show = () => render(() => SystemDock({ hideTab }) as ReactElement);
  const tab = (tree: AnyElement) => findAll(tree, has('data-dock-toggle'))[0];
  /** Press the tab, then look again. */
  const press = () => {
    tab(show()).props.onClick();
    return show();
  };

  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
    vi.useFakeTimers();
    hideTab = false;
    motionPrefs.reduced = false;
    doc = fakeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      innerHeight: 900,
      innerWidth: 1440,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    });
    getSystemMetrics.mockImplementation(async () => macSample({ timestamp: Date.now() / 1000 }));
  });

  afterEach(() => {
    if (tab(show())?.props['aria-expanded']) press();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts lowered: a tab that says what it controls, no card, nothing listening', () => {
    const tree = show();
    const button = tab(tree).props;
    expect(button['aria-expanded']).toBe(false);
    expect(button['aria-controls']).toBe(DOCK_PANEL_ID);
    expect(button['aria-label']).toBe('sysq.show');
    expect(findAll(tree, (el) => (el.type as { displayName?: string }).displayName === 'ChevronUp')).toHaveLength(1);
    expect(findAll(tree, isPanel)).toHaveLength(0);
    expect(doc.count('keydown')).toBe(0);
  });

  it('raises the card with the same tab, and lowers it with it again', () => {
    const raised = press();
    expect(tab(raised).props['aria-expanded']).toBe(true);
    expect(tab(raised).props['aria-label']).toBe('sysq.hide');
    expect(findAll(raised, (el) => (el.type as { displayName?: string }).displayName === 'ChevronDown')).toHaveLength(1);
    const [panel] = findAll(raised, isPanel);
    expect(panel.props['aria-labelledby']).toBe('system-dock-title');
    // About half the window on a desktop.
    expect(panel.props.animate.height).toBeGreaterThanOrEqual(900 * 0.4);
    expect(panel.props.animate.height).toBeLessThanOrEqual(900 * 0.6);
    expect(findAll(raised, (el) => el.props?.to === '/settings/system')).toHaveLength(1);
    expect(findAll(raised, has('data-dock-handle'))).toHaveLength(1);

    const lowered = press();
    expect(tab(lowered).props['aria-expanded']).toBe(false);
    expect(findAll(lowered, isPanel)).toHaveLength(0);
  });

  it('is taller on a phone', () => {
    (window as unknown as { innerWidth: number }).innerWidth = 390;
    const [panel] = findAll(press(), isPanel);
    expect(panel.props.animate.height).toBe(540);
  });

  it('lowers on Escape, but leaves the key to a dialog or a menu on top', () => {
    press();
    expect(doc.count('keydown')).toBe(1);

    doc.fire('keydown', { key: 'a' });
    expect(findAll(show(), isPanel)).toHaveLength(1);

    doc.onTop = {};
    doc.fire('keydown', { key: 'Escape' });
    expect(findAll(show(), isPanel)).toHaveLength(1);

    doc.onTop = null;
    doc.fire('keydown', { key: 'Escape', defaultPrevented: true });
    expect(findAll(show(), isPanel)).toHaveLength(1);

    doc.fire('keydown', { key: 'Escape' });
    const lowered = show();
    expect(findAll(lowered, isPanel)).toHaveLength(0);
    expect(tab(lowered).props['aria-expanded']).toBe(false);
    show();
    expect(doc.count('keydown')).toBe(0);
  });

  it('polls only while the card is up', async () => {
    show();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getSystemMetrics).not.toHaveBeenCalled();

    press();
    await settle();
    expect(getSystemMetrics).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(getSystemMetrics).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(getSystemMetrics).toHaveBeenCalledTimes(3);

    press();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getSystemMetrics).toHaveBeenCalledTimes(3);
  });

  it('stops polling while the browser tab is hidden and picks up again after', async () => {
    press();
    await settle();
    expect(getSystemMetrics).toHaveBeenCalledTimes(1);

    doc.visibilityState = 'hidden';
    doc.fire('visibilitychange');
    show();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getSystemMetrics).toHaveBeenCalledTimes(1);

    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    show();
    await settle();
    expect(getSystemMetrics).toHaveBeenCalledTimes(2);
  });

  it('hands its readings to the quick view', async () => {
    press();
    await settle();
    const [view] = findAll(show(), (el) => 'samples' in (el.props ?? {}));
    expect(view.props.latest.hostname).toBe('studio.local');
    expect(view.props.latest.gpu_backend).toBe('ioreg');
    expect(view.props.loading).toBe(false);
    expect(view.props.unreachable).toBe(false);
  });

  it('says the host is unreachable instead of failing when the request does', async () => {
    getSystemMetrics.mockRejectedValue(new Error('API error 502'));
    press();
    await settle();
    const [view] = findAll(show(), (el) => 'samples' in (el.props ?? {}));
    expect(view.props.unreachable).toBe(true);
  });

  it('resizes from the keyboard and is put away by a long pull down', () => {
    const raised = press();
    const before = findAll(raised, isPanel)[0].props.animate.height;
    findAll(raised, has('data-dock-handle'))[0].props.onKeyDown({ key: 'ArrowUp', preventDefault: vi.fn() });
    expect(findAll(show(), isPanel)[0].props.animate.height).toBe(before + 32);

    const target = { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() };
    const at = (clientY: number) => ({ clientY, pointerId: 1, currentTarget: target, preventDefault: vi.fn() });
    findAll(show(), has('data-dock-handle'))[0].props.onPointerDown(at(400));
    const dragging = findAll(show(), has('data-dock-handle'))[0].props;
    dragging.onPointerMove(at(900));
    dragging.onPointerUp(at(900));
    expect(findAll(show(), isPanel)).toHaveLength(0);
  });

  it('does not animate for someone who asked for less motion', () => {
    motionPrefs.reduced = true;
    const [panel] = findAll(press(), isPanel);
    expect(panel.props.transition).toEqual({ duration: 0 });
  });

  it('puts the tab away while a phone keyboard is up, unless the card is raised', () => {
    hideTab = true;
    expect(show()).toBeNull();
    hideTab = false;
    press();
    hideTab = true;
    expect(findAll(show(), isPanel)).toHaveLength(1);
  });
});
