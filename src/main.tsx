import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { LanguageProvider } from '@/lib/i18n'
import { initScrollbars } from '@/lib/scrollbars'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { MotionConfig } from 'framer-motion'
import { applyTheme, getThemeState } from '@/lib/theme'

initScrollbars();
// index.html already picked the theme before the first paint; this brings the
// store in line with it and sets the browser chrome colour.
applyTheme(getThemeState().resolved);

/**
 * Installed to the home screen, NOVA runs as a standalone app, and there the
 * address bar is not navigation the user asked for: on iOS a URL change in
 * standalone mode pulls Safari's toolbar back over the app, and a history
 * entry per chat makes the back gesture walk through past conversations. So
 * the installed app keeps its location in memory; a browser tab keeps real
 * URLs, which is what makes reload and links work.
 */
const standalone =
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const rootCrashFallback = (
  <div className="flex h-screen flex-col items-center justify-center gap-4 bg-canvas px-6 text-center">
    <h1 className="text-lg font-semibold text-fg">Something went wrong</h1>
    <p className="max-w-sm text-sm text-fg-subtle">
      NOVA hit an unexpected error. Reloading usually fixes it — your chats are saved on the server.
    </p>
    {/* A full-width thumb target on a phone: this is the only control on a
        crashed screen, and a pointer-sized button is a poor thing to hunt for
        when the app has just fallen over. */}
    <button
      onClick={() => window.location.reload()}
      className="w-full max-w-xs rounded-2xl bg-accent px-6 py-4 text-base font-semibold text-accent-fg hover:bg-accent-hover md:w-auto md:rounded-lg md:px-4 md:py-2 md:text-sm md:font-medium"
    >
      Reload
    </button>
  </div>
);

const app = (
  <LanguageProvider>
    {/* Honour "reduce motion" for every framer-motion animation at once. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </LanguageProvider>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="root" fallback={rootCrashFallback}>
      {standalone ? (
        <MemoryRouter initialEntries={[window.location.pathname + window.location.search]}>{app}</MemoryRouter>
      ) : (
        <BrowserRouter>{app}</BrowserRouter>
      )}
    </ErrorBoundary>
  </StrictMode>,
)
