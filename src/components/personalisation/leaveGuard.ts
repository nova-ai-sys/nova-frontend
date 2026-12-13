import { useContext, useEffect, useRef } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom';

/** The two methods of the router's navigator that move to another screen. */
export interface GuardedNavigator {
  push: (...args: never[]) => unknown;
  replace: (...args: never[]) => unknown;
}

/**
 * Put `onAttempt` in front of every navigation: instead of moving, it receives
 * a function that carries the move out. Returns the function that removes the
 * guard again.
 */
export function guardNavigator(navigator: GuardedNavigator, onAttempt: (proceed: () => void) => void): () => void {
  const { push, replace } = navigator;
  const intercept =
    (original: (...args: never[]) => unknown) =>
    (...args: never[]) => {
      onAttempt(() => {
        original.apply(navigator, args);
      });
    };
  navigator.push = intercept(push);
  navigator.replace = intercept(replace);
  return () => {
    navigator.push = push;
    navigator.replace = replace;
  };
}

/**
 * While `when` is true, hold back leaving the screen: links and `navigate()`
 * go to `onAttempt` first, and closing or reloading the tab asks the browser's
 * own "leave site?" question.
 *
 * The app uses the plain `BrowserRouter`, which has no blocker of its own, so
 * this wraps the router's navigator for as long as there is something to lose.
 * The browser's back button is not covered.
 */
export function useLeaveGuard(when: boolean, onAttempt: (proceed: () => void) => void): void {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const handler = useRef(onAttempt);
  useEffect(() => {
    handler.current = onAttempt;
  });

  useEffect(() => {
    if (!when) return;
    const release = guardNavigator(navigator as unknown as GuardedNavigator, (proceed) => handler.current(proceed));
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers ask only when this is set.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      release();
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [when, navigator]);
}
