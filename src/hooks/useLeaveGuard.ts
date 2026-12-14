import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom';

/**
 * One guard for screens with unsaved text. While it is on, every way of
 * leaving asks first:
 * - links and `navigate()`, by standing in front of the router's navigator;
 * - the browser's back and forward buttons, by undoing the move and asking;
 * - closing or reloading the tab, with the browser's own "leave site?".
 *
 * The app uses the plain `BrowserRouter` (and `MemoryRouter` when installed),
 * neither of which has a blocker of its own, so this does the work itself and
 * the router in `main.tsx` stays as it is.
 */

/** Where a move is going. `null` when that is not known (a step through a history kept in memory). */
export interface LeaveTarget {
  pathname: string;
  search: string;
}

/** The methods of the router's navigator that move to another screen. */
export interface GuardedNavigator {
  push: (...args: never[]) => unknown;
  replace: (...args: never[]) => unknown;
  go?: (delta: number) => unknown;
}

/** The little of `window` the guard needs; a parameter so it can be tested without a browser. */
export interface GuardWindow {
  addEventListener: Window['addEventListener'];
  removeEventListener: Window['removeEventListener'];
  history: { readonly state: unknown; go: (delta: number) => void };
  location: { readonly pathname: string; readonly search: string };
}

export interface LeaveGuardOptions {
  /** Called instead of moving, with the function that carries the move out. */
  onAttempt: (proceed: () => void, to: LeaveTarget | null) => void;
  /** Moves this returns `false` for go through unasked. Default: every move asks. */
  shouldBlock?: (to: LeaveTarget | null) => boolean;
}

export interface InstalledGuard {
  /** Take the guard away and put everything back. */
  release: () => void;
  /** Run `move` with the guard out of the way (a move the screen makes itself). */
  allow: <T>(move: () => T) => T;
}

function targetOf(to: unknown): LeaveTarget | null {
  if (typeof to === 'string') {
    try {
      const url = new URL(to, 'http://nova.invalid');
      return { pathname: url.pathname, search: url.search };
    } catch {
      return null;
    }
  }
  if (to && typeof to === 'object') {
    const path = to as { pathname?: unknown; search?: unknown };
    return {
      pathname: typeof path.pathname === 'string' ? path.pathname : '',
      search: typeof path.search === 'string' ? path.search : '',
    };
  }
  return null;
}

/** The position in the session history that the router writes into each entry. */
function historyIndex(win: GuardWindow): number | null {
  const idx = (win.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : null;
}

/**
 * Put the guard in front of `navigator` and, given a `win`, in front of the
 * browser's back/forward buttons and of closing the tab.
 */
export function installLeaveGuard(
  navigator: GuardedNavigator,
  win: GuardWindow | undefined,
  { onAttempt, shouldBlock = () => true }: LeaveGuardOptions,
): InstalledGuard {
  const { push, replace, go } = navigator;
  let open = false;
  /** The next history move is one the user has agreed to: let the router see it. */
  let pass = false;
  let passTimer: ReturnType<typeof setTimeout> | null = null;
  /** The next history move is our own undoing of one that was held back. */
  let afterUndo: (() => void) | null = null;
  let index = win ? historyIndex(win) : null;
  const sync = () => {
    if (win) index = historyIndex(win);
  };

  const letNextPopThrough = () => {
    pass = true;
    // A step that leads nowhere (or a history kept in memory) never answers.
    if (passTimer !== null) clearTimeout(passTimer);
    passTimer = setTimeout(() => {
      pass = false;
      passTimer = null;
    }, 1500);
  };

  const intercept =
    (original: (...args: never[]) => unknown) =>
    (...args: never[]) => {
      const run = () => {
        original.apply(navigator, args);
        sync();
      };
      const to = targetOf((args as unknown[])[0]);
      if (open || !shouldBlock(to)) run();
      else onAttempt(run, to);
    };
  navigator.push = intercept(push);
  navigator.replace = intercept(replace);
  if (go) {
    navigator.go = (delta: number) => {
      const run = () => {
        letNextPopThrough();
        go.call(navigator, delta);
      };
      if (open || !shouldBlock(null)) run();
      else onAttempt(run, null);
    };
  }

  // Back and forward: by the time the browser says so, the address has already
  // changed. Keep the news from the router, step back to where we were, and
  // only then ask; saying yes repeats the move, this time for the router too.
  const onPop = (event: Event) => {
    if (!win) return;
    const now = historyIndex(win);
    if (afterUndo) {
      const ask = afterUndo;
      afterUndo = null;
      event.stopImmediatePropagation();
      index = now;
      ask();
      return;
    }
    if (pass) {
      pass = false;
      index = now;
      return;
    }
    const delta = now !== null && index !== null ? now - index : 0;
    const to: LeaveTarget = { pathname: win.location.pathname, search: win.location.search };
    // An entry the router did not write cannot be counted back from: let it be.
    if (delta === 0 || open || !shouldBlock(to)) {
      index = now;
      return;
    }
    event.stopImmediatePropagation();
    afterUndo = () =>
      onAttempt(() => {
        letNextPopThrough();
        win.history.go(delta);
      }, to);
    win.history.go(-delta);
  };

  const beforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Older browsers ask only when this is set.
    event.returnValue = '';
  };

  // Capturing, so this hears about a history move before the router does.
  win?.addEventListener('popstate', onPop, true);
  win?.addEventListener('beforeunload', beforeUnload);

  return {
    release() {
      navigator.push = push;
      navigator.replace = replace;
      if (go) navigator.go = go;
      win?.removeEventListener('popstate', onPop, true);
      win?.removeEventListener('beforeunload', beforeUnload);
      if (passTimer !== null) clearTimeout(passTimer);
    },
    allow(move) {
      const before = open;
      open = true;
      try {
        return move();
      } finally {
        open = before;
        sync();
      }
    },
  };
}

/**
 * The browser's window with `popstate` listeners routed through one listener
 * that is added when this module loads, which is before the router mounts and
 * adds its own. Listeners on `window` are called in the order they were added,
 * so a guard added later (when a screen first has unsaved text) heard of a
 * back/forward move only after the router had already left the screen.
 */
export function earlyPopWindow(win: Window): GuardWindow {
  const handlers = new Set<EventListenerOrEventListenerObject>();
  win.addEventListener(
    'popstate',
    (event) => {
      for (const handler of [...handlers]) {
        if (typeof handler === 'function') handler(event);
        else handler.handleEvent(event);
      }
    },
    true,
  );
  return {
    addEventListener: ((type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'popstate') handlers.add(fn);
      else win.addEventListener(type, fn, options);
    }) as Window['addEventListener'],
    removeEventListener: ((type: string, fn: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
      if (type === 'popstate') handlers.delete(fn);
      else win.removeEventListener(type, fn, options);
    }) as Window['removeEventListener'],
    history: win.history,
    location: win.location,
  };
}

const guardWindow = typeof window === 'undefined' ? undefined : earlyPopWindow(window);

export interface LeaveGuard {
  /** A move is being held back, waiting for the user's answer. */
  blocked: boolean;
  /** Carry out the move that was held back. */
  proceed: () => void;
  /** Stay on the screen. */
  stay: () => void;
  /** Run a move the screen makes itself (after a rename, a delete…) without asking. */
  allow: <T>(move: () => T) => T;
}

/**
 * While `when` is true, hold back leaving the screen. Show a confirmation
 * while `blocked`; `proceed` leaves, `stay` does not. `shouldBlock` lets moves
 * that lose nothing (another filter on the same screen) through.
 */
export function useLeaveGuard(when: boolean, shouldBlock?: (to: LeaveTarget | null) => boolean): LeaveGuard {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const [blocked, setBlocked] = useState(false);
  /** The move being held back while `blocked`. */
  const held = useRef<(() => void) | null>(null);
  const installed = useRef<InstalledGuard | null>(null);
  const filter = useRef(shouldBlock);
  useEffect(() => {
    filter.current = shouldBlock;
  });

  useEffect(() => {
    if (!when) return;
    const guard = installLeaveGuard(
      navigator as unknown as GuardedNavigator,
      guardWindow,
      {
        shouldBlock: (to) => filter.current?.(to) ?? true,
        onAttempt: (proceed) => {
          held.current = proceed;
          setBlocked(true);
        },
      },
    );
    installed.current = guard;
    return () => {
      guard.release();
      installed.current = null;
      // Nothing left to lose: a question still on screen has answered itself.
      held.current = null;
      setBlocked(false);
    };
  }, [when, navigator]);

  const proceed = useCallback(() => {
    const move = held.current;
    held.current = null;
    setBlocked(false);
    move?.();
  }, []);
  const stay = useCallback(() => {
    held.current = null;
    setBlocked(false);
  }, []);
  const allow = useCallback(<T>(move: () => T): T => (installed.current ? installed.current.allow(move) : move()), []);

  return { blocked, proceed, stay, allow };
}
