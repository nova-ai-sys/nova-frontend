import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, UNSAFE_LocationContext, useLocation, useNavigationType } from 'react-router-dom';
import { Menu as MenuIcon, SquarePen } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { SystemDock } from '@/components/system/SystemDock';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useI18n } from '@/lib/i18n';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { useLiveEvents } from '@/hooks/useLiveEvents';
import { useRouteTransitionState } from '@/hooks/useRouteTransition';
import { ROUTE_FADE_IN_MS } from '@/lib/routeTransition';
import { WorkspaceProvider } from '@/state/workspace';
import { cn } from '@/lib/utils';

const COLLAPSE_KEY = 'nova-sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/** The section a path belongs to, for the phone's top bar. */
function sectionKey(pathname: string): string {
  const first = pathname.split('/')[1] ?? '';
  const known: Record<string, string> = {
    projects: 'nav.projects',
    brain: 'nav.brain',
    review: 'review.nav',
    routines: 'nav.automations',
    inbox: 'inbox.nav',
    connections: 'nav.connections',
    personalisation: 'nav.personalisation',
    settings: 'nav.settings',
  };
  return known[first] ?? 'nav.chat';
}

/**
 * The application frame: one sidebar on the left, the open section beside it.
 *
 * On a desktop the section sits in a raised card on the canvas, with the
 * sidebar on the canvas itself. On a phone the section takes the whole screen
 * under a slim top bar, and the sidebar is a drawer that slides over it.
 */
export function AppShell() {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const viewport = useVisualViewport();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const liveAnnouncement = useLiveEvents();
  const onChat = /^\/(new-chat|chat)(\/|$)/.test(location.pathname);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const navigationType = useNavigationType();
  const transition = useRouteTransitionState();
  const contentRef = useRef<HTMLDivElement>(null);

  // The new screen comes in: a soft fade and a few pixels' rise. Run before
  // paint, so the first frame of the new screen is already the first frame of
  // the fade. No fill: once it ends, nothing is left on the element.
  useLayoutEffect(() => {
    if (transition.enter === 0) return;
    try {
      contentRef.current?.animate(
        [
          { opacity: 0, transform: 'translateY(5px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: ROUTE_FADE_IN_MS, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      );
    } catch {
      /* no Web Animations: the screen simply appears */
    }
  }, [transition.enter]);

  // The sidebar follows the router as it is, not the screen still fading out,
  // so the row the user clicked lights up at once.
  const liveLocation = useMemo(
    () => ({ location: transition.live ?? location, navigationType }),
    [transition.live, location, navigationType],
  );

  // The shell owns the whole viewport and scrolls only on the inside — see
  // `.app-shell` in index.css. Scoped here so the docs still scroll as a page.
  useEffect(() => {
    document.documentElement.classList.add('app-shell');
    return () => document.documentElement.classList.remove('app-shell');
  }, []);

  // Going somewhere puts the drawer away.
  useEffect(() => {
    // The location is the external thing this follows.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const opener = menuButtonRef.current;
    requestAnimationFrame(() => drawerRef.current?.querySelector<HTMLElement>('a, button')?.focus());
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus();
    };
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        /* private mode — the choice just will not persist */
      }
      return next;
    });
  };

  return (
    <ToastProvider>
      <WorkspaceProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-lg focus:bg-raised focus:px-3 focus:py-2 focus:text-sm focus:shadow-overlay"
        >
          {t('nav.skipToContent')}
        </a>
        {/* New routine results, read out without moving focus. */}
        <div role="status" aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </div>

        {/* `h-full`, filling the fixed body from index.css, rather than a
            viewport unit. Once a phone's keyboard is up, the shell is pinned to
            the visible area instead: it takes the visual viewport's height and
            follows its offset, so iOS sliding that viewport up no longer
            carries the app off the top of the screen. */}
        <div
          className="relative flex h-full overflow-hidden bg-canvas"
          style={
            viewport.keyboardInset
              ? { height: viewport.height, transform: `translateY(${viewport.offsetTop}px)` }
              : undefined
          }
        >
          {isMobile ? (
            <>
              <div
                aria-hidden
                onClick={() => setDrawerOpen(false)}
                className={cn(
                  'fixed inset-0 z-40 bg-scrim transition-opacity duration-200',
                  drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
                )}
              />
              <aside
                ref={drawerRef}
                // `inert` takes the closed drawer out of the tab order and
                // away from assistive technology.
                inert={!drawerOpen}
                className={cn(
                  'fixed inset-y-0 left-0 z-50 w-[19rem] max-w-[86vw] border-r border-line bg-canvas shadow-overlay transition-transform duration-200 ease-out',
                  drawerOpen ? 'translate-x-0' : '-translate-x-full',
                )}
              >
                <UNSAFE_LocationContext.Provider value={liveLocation}>
                  <Sidebar onCloseDrawer={() => setDrawerOpen(false)} />
                </UNSAFE_LocationContext.Provider>
              </aside>
            </>
          ) : (
            <aside
              className={cn(
                // Clips what the sidebar keeps rendered while it closes.
                'shrink-0 overflow-hidden transition-[width] duration-200 ease-out',
                collapsed ? 'w-[3.25rem]' : 'w-[17rem]',
              )}
            >
              <UNSAFE_LocationContext.Provider value={liveLocation}>
                <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
              </UNSAFE_LocationContext.Provider>
            </aside>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            {isMobile && (
              <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-canvas px-2 pt-[env(safe-area-inset-top)] [box-sizing:content-box]">
                <button
                  ref={menuButtonRef}
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label={t('nav.openMenu')}
                  aria-expanded={drawerOpen}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:bg-muted hover:text-fg"
                >
                  <MenuIcon className="h-5 w-5" aria-hidden />
                </button>
                <p className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-fg">
                  {t(sectionKey(location.pathname))}
                </p>
                <Link
                  to="/new-chat"
                  aria-label={t('nav.newChat')}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-fg-muted hover:bg-muted hover:text-fg"
                >
                  <SquarePen className="h-5 w-5" aria-hidden />
                </Link>
              </header>
            )}

            <main
              id="main"
              tabIndex={-1}
              className="focus-plain relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface md:my-2 md:mr-2 md:rounded-2xl md:border md:border-line md:shadow-card"
            >
              {/* Leaving a screen fades it out (see useRouteTransition); the
                  new one fades in through the effect above. */}
              <div
                ref={contentRef}
                aria-busy={transition.fading || undefined}
                className={cn(
                  'relative min-h-0 flex-1 overflow-hidden',
                  transition.fading && 'route-leaving',
                )}
              >
                {/* A section that crashes must not take the navigation with it. */}
                <ErrorBoundary key={sectionKey(location.pathname)} label="section">
                  <Outlet />
                </ErrorBoundary>
              </div>
              {/* The chat's own corner: a tab that raises the performance card
                  under the conversation. Put away while a phone's keyboard is up. */}
              {onChat && <SystemDock hideTab={viewport.keyboardInset > 0} />}
            </main>
          </div>
        </div>
      </WorkspaceProvider>
    </ToastProvider>
  );
}
