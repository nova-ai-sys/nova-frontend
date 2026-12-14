/**
 * Light and dark themes.
 *
 * The user picks `system`, `light` or `dark`. `system` follows the operating
 * system and keeps following it; an explicit choice is remembered. The resolved
 * theme is a `dark` class on <html> — index.css hangs every colour token off it.
 *
 * index.html carries a tiny inline copy of `resolveTheme` + `applyTheme` that
 * runs before the first paint; keep the storage key and the class name in step
 * with it.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'nova-theme';
export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Anything that is not a known choice — a missing or corrupted value — is `system`. */
export function parseThemeChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light';
  return choice;
}

/** The choice after this one, for a control that cycles through the three. */
export function nextThemeChoice(choice: ThemeChoice): ThemeChoice {
  return THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length];
}

/* ── Browser side ─────────────────────────────────────────── */

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(DARK_QUERY).matches;
}

export function readStoredTheme(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  // The browser chrome around an installed app takes the canvas colour.
  const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim();
  if (canvas) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas);
  }
}

/* A tiny external store, so every component reading the theme agrees and the
   canvas-drawn views (the brain graph, the charts) can re-read their colours
   when it flips. */

interface ThemeState {
  choice: ThemeChoice;
  resolved: ResolvedTheme;
}

let state: ThemeState | null = null;
const listeners = new Set<() => void>();

function compute(choice: ThemeChoice): ThemeState {
  return { choice, resolved: resolveTheme(choice, systemPrefersDark()) };
}

function publish(next: ThemeState) {
  state = next;
  applyTheme(next.resolved);
  listeners.forEach((notify) => notify());
}

export function getThemeState(): ThemeState {
  if (!state) state = compute(readStoredTheme());
  return state;
}

export function subscribeTheme(onChange: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined' && window.matchMedia) {
    window.matchMedia(DARK_QUERY).addEventListener('change', onSystemChange);
  }
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && typeof window !== 'undefined' && window.matchMedia) {
      window.matchMedia(DARK_QUERY).removeEventListener('change', onSystemChange);
    }
  };
}

function onSystemChange() {
  const current = getThemeState();
  if (current.choice === 'system') publish(compute('system'));
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    /* private mode — the choice just will not persist */
  }
  publish(compute(choice));
}

/** Read a colour token as the browser resolved it — for canvas and SVG libraries
 *  that cannot take `var(--token)`. */
export function readToken(name: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
