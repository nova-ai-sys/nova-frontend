import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigationType, type Location } from 'react-router-dom';
import { ROUTE_FADE_OUT_MS, shouldFadeRoute } from '@/lib/routeTransition';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReduced(onChange: () => void): () => void {
  const query = window.matchMedia?.(REDUCE_QUERY);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

/** The user asked the system for less motion. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia?.(REDUCE_QUERY).matches ?? false,
    () => false,
  );
}

export interface RouteTransition {
  /** The location the routes render: lags the address bar while the old screen fades out. */
  shown: Location;
  /** The old screen is fading out. */
  fading: boolean;
  /** Goes up by one each time a new screen should fade in. */
  enter: number;
}

interface State {
  shown: Location;
  pending: Location | null;
  enter: number;
}

/**
 * Hold the old screen on for a short fade-out before showing the new one.
 *
 * Only moves `shouldFadeRoute` picks wait; everything else (a query string, a
 * settings tab, a new chat getting its address) goes straight through. The
 * fade-out ends on a timer, so a screen that throws or never paints cannot
 * keep the next one waiting or leave the area blank.
 */
export function useRouteTransition(): RouteTransition {
  const location = useLocation();
  const kind = useNavigationType();
  const reduced = usePrefersReducedMotion();
  const [state, setState] = useState<State>({ shown: location, pending: null, enter: 0 });

  // Following the router during render, so a move that does not fade shows in
  // the same commit, with nothing stale painted in between.
  if (location.key !== state.shown.key && location.key !== state.pending?.key) {
    if (reduced || !shouldFadeRoute(state.shown.pathname, location.pathname, kind)) {
      // Back on the screen that was fading out: bring it back in.
      setState({ shown: location, pending: null, enter: state.pending ? state.enter + 1 : state.enter });
    } else {
      setState({ ...state, pending: location });
    }
  }

  const fading = state.pending !== null;
  useEffect(() => {
    if (!fading) return;
    const timer = setTimeout(() => {
      setState((s) => (s.pending ? { shown: s.pending, pending: null, enter: s.enter + 1 } : s));
    }, ROUTE_FADE_OUT_MS);
    return () => clearTimeout(timer);
  }, [fading]);

  return { shown: state.shown, fading, enter: state.enter };
}

export interface RouteTransitionContextValue {
  fading: boolean;
  enter: number;
  /** Where the router really is, for the parts that must not lag (the sidebar). */
  live: Location | null;
}

export const RouteTransitionContext = createContext<RouteTransitionContextValue>({
  fading: false,
  enter: 0,
  live: null,
});

export function useRouteTransitionState(): RouteTransitionContextValue {
  return useContext(RouteTransitionContext);
}
