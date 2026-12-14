import { useSyncExternalStore } from 'react';
import { getThemeState, setThemeChoice, subscribeTheme } from '@/lib/theme';

/** The theme the user chose and the one it resolves to right now. */
export function useTheme() {
  const state = useSyncExternalStore(subscribeTheme, getThemeState, getThemeState);
  return { choice: state.choice, resolved: state.resolved, setChoice: setThemeChoice };
}
