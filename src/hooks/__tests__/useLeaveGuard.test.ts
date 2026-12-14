import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { earlyPopWindow, installLeaveGuard, type GuardWindow, type LeaveTarget } from '../useLeaveGuard';

const makeNavigator = () => {
  const calls: unknown[][] = [];
  const navigator = {
    push(...args: unknown[]) {
      calls.push(['push', this === navigator, ...args]);
    },
    replace(...args: unknown[]) {
      calls.push(['replace', this === navigator, ...args]);
    },
    go(delta: number) {
      calls.push(['go', this === navigator, delta]);
    },
  };
  return { navigator, calls };
};

/**
 * A browser's session history, as far as the guard can tell: entries the
 * router numbered, `history.go` that answers later with a `popstate`, and the
 * router itself as a second, non-capturing listener.
 */
function makeWindow(paths: string[], at: number) {
  const listeners: { type: string; fn: (event: Event) => void; capture: boolean }[] = [];
  let position = at;
  const routerSaw: string[] = [];
  const beforeUnload: { fn: (event: Event) => void }[] = [];

  const dispatchPop = () => {
    let stopped = false;
    const event = { stopImmediatePropagation: () => (stopped = true) } as unknown as Event;
    const ordered = [...listeners.filter((l) => l.capture), ...listeners.filter((l) => !l.capture)];
    for (const listener of ordered) {
      if (listener.type !== 'popstate' || stopped) continue;
      listener.fn(event);
    }
  };

  const win = {
    addEventListener(type: string, fn: (event: Event) => void, capture?: boolean) {
      if (type === 'beforeunload') beforeUnload.push({ fn });
      listeners.push({ type, fn, capture: capture === true });
    },
    removeEventListener(type: string, fn: (event: Event) => void) {
      const index = listeners.findIndex((l) => l.type === type && l.fn === fn);
      if (index >= 0) listeners.splice(index, 1);
    },
    history: {
      get state() {
        return { idx: position };
      },
      go(delta: number) {
        setTimeout(() => {
          position += delta;
          dispatchPop();
        }, 0);
      },
    },
    location: {
      get pathname() {
        return paths[position].split('?')[0];
      },
      get search() {
        const query = paths[position].split('?')[1];
        return query ? `?${query}` : '';
      },
    },
  };
  // The router listens first and without capture, as `BrowserRouter` does.
  win.addEventListener('popstate', () => routerSaw.push(paths[position]));

  return {
    win: win as unknown as GuardWindow,
    routerSaw,
    listeners,
    /** The user presses back (-1) or forward (+1). */
    press: (delta: number) => win.history.go(delta),
    path: () => paths[position],
  };
}

describe('installLeaveGuard: links and navigate()', () => {
  it('holds a navigation back until it is allowed', () => {
    const { navigator, calls } = makeNavigator();
    let proceed: (() => void) | null = null;
    let target: LeaveTarget | null = null;
    installLeaveGuard(navigator, undefined, {
      onAttempt: (go, to) => {
        proceed = go;
        target = to;
      },
    });

    navigator.push({ pathname: '/brain', search: '?note=a.md' }, { from: 'link' });
    expect(calls).toEqual([]);
    expect(target).toEqual({ pathname: '/brain', search: '?note=a.md' });

    proceed!();
    expect(calls).toEqual([['push', true, { pathname: '/brain', search: '?note=a.md' }, { from: 'link' }]]);
  });

  it('guards replace as well, even when called without its object', () => {
    const { navigator, calls } = makeNavigator();
    const onAttempt = vi.fn<(go: () => void, to: LeaveTarget | null) => void>((go) => go());
    installLeaveGuard(navigator, undefined, { onAttempt });
    const { replace } = navigator;
    replace('/review?x=1');
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(onAttempt.mock.calls[0][1]).toEqual({ pathname: '/review', search: '?x=1' });
    expect(calls).toEqual([['replace', true, '/review?x=1']]);
  });

  it('lets through the moves that lose nothing', () => {
    const { navigator, calls } = makeNavigator();
    const onAttempt = vi.fn();
    installLeaveGuard(navigator, undefined, {
      onAttempt,
      shouldBlock: (to) => to?.pathname !== '/brain',
    });
    navigator.push({ pathname: '/brain', search: '?project=x' });
    navigator.push({ pathname: '/chat', search: '' });
    expect(calls).toHaveLength(1);
    expect(onAttempt).toHaveBeenCalledTimes(1);
  });

  it('lets the screen make a move of its own', () => {
    const { navigator, calls } = makeNavigator();
    const onAttempt = vi.fn();
    const guard = installLeaveGuard(navigator, undefined, { onAttempt });
    guard.allow(() => navigator.replace('/brain?note=renamed.md'));
    expect(onAttempt).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    // Only for that move.
    navigator.push('/chat');
    expect(onAttempt).toHaveBeenCalledTimes(1);
  });

  it('asks before a step back made through the router', () => {
    const { navigator, calls } = makeNavigator();
    let proceed: (() => void) | null = null;
    const guard = installLeaveGuard(navigator, undefined, { onAttempt: (go) => (proceed = go) });
    navigator.go(-1);
    expect(calls).toEqual([]);
    proceed!();
    expect(calls).toEqual([['go', true, -1]]);
    guard.release();
  });

  it('puts the navigator back when released', () => {
    const { navigator, calls } = makeNavigator();
    const { push, replace, go } = navigator;
    const onAttempt = vi.fn();
    installLeaveGuard(navigator, undefined, { onAttempt }).release();
    expect(navigator.push).toBe(push);
    expect(navigator.replace).toBe(replace);
    expect(navigator.go).toBe(go);
    navigator.push('/chat');
    expect(onAttempt).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });
});

describe('installLeaveGuard: the browser', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const PATHS = ['/chat', '/personalisation', '/brain'];

  it('undoes a press of the back button, hides it from the router and asks', async () => {
    const { navigator } = makeNavigator();
    const browser = makeWindow(PATHS, 1);
    const onAttempt = vi.fn();
    installLeaveGuard(navigator, browser.win, { onAttempt });

    browser.press(-1);
    await vi.runAllTimersAsync();

    expect(browser.path()).toBe('/personalisation');
    expect(browser.routerSaw).toEqual([]);
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(onAttempt.mock.calls[0][1]).toEqual({ pathname: '/chat', search: '' });
  });

  it('goes back for real, and tells the router, once the user agrees', async () => {
    const { navigator } = makeNavigator();
    const browser = makeWindow(PATHS, 1);
    let proceed: (() => void) | null = null;
    installLeaveGuard(navigator, browser.win, { onAttempt: (go) => (proceed = go) });

    browser.press(-1);
    await vi.runAllTimersAsync();
    proceed!();
    await vi.runAllTimersAsync();

    expect(browser.path()).toBe('/chat');
    expect(browser.routerSaw).toEqual(['/chat']);
  });

  it('guards the forward button the same way, and asks again the next time', async () => {
    const { navigator } = makeNavigator();
    const browser = makeWindow(PATHS, 1);
    const onAttempt = vi.fn();
    installLeaveGuard(navigator, browser.win, { onAttempt });

    browser.press(1);
    await vi.runAllTimersAsync();
    browser.press(-1);
    await vi.runAllTimersAsync();

    expect(browser.path()).toBe('/personalisation');
    expect(browser.routerSaw).toEqual([]);
    expect(onAttempt).toHaveBeenCalledTimes(2);
  });

  it('leaves alone a history move that loses nothing', async () => {
    const { navigator } = makeNavigator();
    const browser = makeWindow(['/brain?note=a.md', '/brain?note=a.md&project=x', '/chat'], 1);
    const onAttempt = vi.fn();
    installLeaveGuard(navigator, browser.win, {
      onAttempt,
      shouldBlock: (to) => to?.pathname !== '/brain',
    });

    browser.press(-1);
    await vi.runAllTimersAsync();

    expect(onAttempt).not.toHaveBeenCalled();
    expect(browser.routerSaw).toEqual(['/brain?note=a.md']);
  });

  it('asks the browser to confirm closing or reloading the tab, and stops when released', () => {
    const { navigator } = makeNavigator();
    const browser = makeWindow(PATHS, 1);
    const guard = installLeaveGuard(navigator, browser.win, { onAttempt: vi.fn() });

    const unload = browser.listeners.find((l) => l.type === 'beforeunload');
    const event = { preventDefault: vi.fn(), returnValue: undefined as unknown };
    unload!.fn(event as unknown as Event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.returnValue).toBe('');

    guard.release();
    // Only the router's own listener is left.
    expect(browser.listeners.map((l) => l.type)).toEqual(['popstate']);
  });
});

describe('earlyPopWindow', () => {
  /** A window that calls `popstate` listeners in the order they were added, as browsers do. */
  function orderedWindow() {
    const listeners: ((event: Event) => void)[] = [];
    return {
      win: {
        addEventListener: (_type: string, fn: (event: Event) => void) => void listeners.push(fn),
        removeEventListener: () => undefined,
        history: { state: null, go: () => undefined },
        location: { pathname: '/', search: '' },
      } as unknown as Window,
      pop() {
        let stopped = false;
        const event = { stopImmediatePropagation: () => (stopped = true) } as unknown as Event;
        for (const fn of [...listeners]) if (!stopped) fn(event);
      },
    };
  }

  it('lets a guard added after the router hear a history move before it', () => {
    const { win, pop } = orderedWindow();
    const early = earlyPopWindow(win);
    const heard: string[] = [];
    win.addEventListener('popstate', () => heard.push('router'));

    const guard = (event: Event) => {
      heard.push('guard');
      event.stopImmediatePropagation();
    };
    early.addEventListener('popstate', guard, true);
    pop();
    expect(heard).toEqual(['guard']);

    early.removeEventListener('popstate', guard, true);
    pop();
    expect(heard).toEqual(['guard', 'router']);
  });
});
