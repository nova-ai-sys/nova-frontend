import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, ChevronUp, Gauge } from 'lucide-react';
import { deriveStatus, formatUptime } from './metricStatus';
import { StatusSummary } from './parts';
import { SystemQuickView } from './SystemQuickView';
import { usePageVisible } from './usePageVisible';
import { useSystemMetrics } from '@/hooks/useSystemMetrics';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* ── Sizing ───────────────────────────────────────────────── */

const HEIGHT_STORAGE_KEY = 'nova-system-dock-height';
const MIN_HEIGHT = 200;
/** Never the whole window: the conversation above has to stay usable. */
const MAX_HEIGHT_RATIO = 0.8;
/** Dragged this far below the minimum, the card is being put away. */
const DISMISS_SLACK = 80;
const KEY_STEP = 32;

function clampHeight(value: number): number {
  const max = Math.round(window.innerHeight * MAX_HEIGHT_RATIO);
  return Math.min(Math.max(value, MIN_HEIGHT), Math.max(max, MIN_HEIGHT));
}

/** About half the window on a desktop; more on a phone, where a card is one column. */
function defaultHeight(): number {
  const phone = window.innerWidth < 768;
  return clampHeight(Math.round(window.innerHeight * (phone ? 0.6 : 0.46)));
}

/** The height the owner last dragged it to, or the default. */
function loadHeight(): number {
  try {
    const stored = Number(localStorage.getItem(HEIGHT_STORAGE_KEY));
    if (Number.isFinite(stored) && stored > 0) return clampHeight(stored);
  } catch {
    /* no storage — fall through to the default */
  }
  return defaultHeight();
}

function saveHeight(value: number | null): void {
  try {
    if (value == null) localStorage.removeItem(HEIGHT_STORAGE_KEY);
    else localStorage.setItem(HEIGHT_STORAGE_KEY, String(Math.round(value)));
  } catch {
    /* private mode — the size just will not be remembered */
  }
}

export const DOCK_PANEL_ID = 'system-dock-panel';
const TITLE_ID = 'system-dock-title';

interface SystemDockProps {
  /** Put the tab away while the card is down — a phone's keyboard needs the room. */
  hideTab?: boolean;
}

/**
 * The quick performance view under the chat: a tab at the bottom right of the
 * chat area raises a card with the charts that answer "is the machine
 * coping?", and the same tab (or Escape) lowers it again. The conversation
 * reflows above the card instead of being covered by it. The full monitor
 * stays in Settings → System.
 *
 * The tab lives in its own strip below the composer, so it can never sit on
 * top of the send button or of "jump to latest", whatever the width.
 *
 * Polling runs only while the card is up and the browser tab is visible; the
 * samples outlive it, so raising it again continues the same lines.
 */
export function SystemDock({ hideTab = false }: SystemDockProps) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const visible = usePageVisible();
  const { samples, latest, loading, unreachable } = useSystemMetrics(open && visible);
  const [height, setHeight] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const drag = useRef<{ pointerY: number; height: number; wanted: number } | null>(null);

  const toggle = useCallback(() => {
    setOpen((was) => !was);
    // Measured when it is raised, not when the page loaded: the window may
    // have been resized, or turned, since.
    setHeight(loadHeight());
  }, []);

  const lower = useCallback(() => {
    // Whoever was working inside the card is handed back to its tab.
    if (panelRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // A dialog or a menu on top gets its own Escape first.
      if (document.querySelector('[aria-modal="true"], [role="menu"]')) return;
      lower();
    };
    const onResize = () => setHeight((current) => (current == null ? current : clampHeight(current)));
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open, lower]);

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const from = height ?? MIN_HEIGHT;
      drag.current = { pointerY: event.clientY, height: from, wanted: from };
      setResizing(true);
    },
    [height],
  );

  const onResizeMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const origin = drag.current;
    if (!origin) return;
    // The card grows upwards, so dragging up (a smaller clientY) makes it taller.
    origin.wanted = origin.height - (event.clientY - origin.pointerY);
    setHeight(clampHeight(origin.wanted));
  }, []);

  const endResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const origin = drag.current;
      if (!origin) return;
      drag.current = null;
      setResizing(false);
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      if (origin.wanted < MIN_HEIGHT - DISMISS_SLACK) {
        // Pulled well past the bottom: that is a dismissal, not a size.
        lower();
        return;
      }
      if (origin.wanted !== origin.height) saveHeight(clampHeight(origin.wanted));
    },
    [lower],
  );

  const onHandleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const next = clampHeight((height ?? MIN_HEIGHT) + (event.key === 'ArrowUp' ? KEY_STEP : -KEY_STEP));
      setHeight(next);
      saveHeight(next);
    },
    [height],
  );

  const resetHeight = useCallback(() => {
    saveHeight(null);
    setHeight(defaultHeight());
  }, []);

  const status = deriveStatus(latest);
  const uptime = latest ? formatUptime(latest.uptime_seconds) : null;
  const hostLine = latest
    ? [latest.hostname, latest.platform, uptime ? t('sys.uptime', { value: uptime }) : null].filter(Boolean).join(' · ')
    : '';
  const label = t(open ? 'sysq.hide' : 'sysq.show');
  const Chevron = open ? ChevronDown : ChevronUp;
  const shown = height ?? MIN_HEIGHT;

  if (hideTab && !open) return null;

  return (
    /* On a desktop the strip is pulled up into the empty margin under the
       composer (16px there; the tab takes 12 of them), so it costs the
       conversation next to nothing. It lets clicks through everywhere but on
       the tab and the card. */
    <div className="pointer-events-none relative z-40 shrink-0 md:-mt-3" data-system-dock>
      <div className={cn('flex justify-end px-6 max-md:px-3', !open && 'max-md:pb-[env(safe-area-inset-bottom)]')}>
        <button
          ref={toggleRef}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={DOCK_PANEL_ID}
          aria-label={label}
          title={label}
          data-dock-toggle
          className={cn(
            'pointer-events-auto flex h-6 w-14 cursor-pointer items-center justify-center rounded-t-lg border border-b-0 border-line text-fg-muted transition-colors hover:text-fg max-md:h-7',
            open ? 'bg-raised text-fg' : 'bg-muted hover:bg-muted-strong',
          )}
        >
          <Chevron className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.section
            ref={panelRef}
            id={DOCK_PANEL_ID}
            aria-labelledby={TITLE_ID}
            className="pointer-events-auto overflow-hidden rounded-t-2xl border border-b-0 border-line bg-raised max-md:border-x-0"
            initial={{ height: 0 }}
            animate={{ height: shown }}
            exit={{ height: 0 }}
            // No easing while dragging — the edge must track the pointer — and
            // none for anyone who asked their system for less motion.
            transition={resizing || reducedMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
            style={{ maxHeight: `${MAX_HEIGHT_RATIO * 100}dvh` }}
          >
            <div className="flex h-full flex-col" style={{ height: shown, maxHeight: `${MAX_HEIGHT_RATIO * 100}dvh` }}>
              {/* Drag the top edge to any height; far enough down puts it away. */}
              <div
                onPointerDown={startResize}
                onPointerMove={onResizeMove}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onDoubleClick={resetHeight}
                onKeyDown={onHandleKeyDown}
                role="separator"
                aria-orientation="horizontal"
                aria-label={t('sysq.resize')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={typeof window === 'undefined' ? 50 : Math.round((shown / window.innerHeight) * 100)}
                title={t('sysq.resize')}
                tabIndex={0}
                data-dock-handle
                className="group flex h-4 shrink-0 cursor-ns-resize touch-none items-center justify-center"
              >
                <span
                  className={cn(
                    'h-1 w-10 rounded-full transition-colors',
                    resizing ? 'bg-accent' : 'bg-line-strong group-hover:bg-fg-subtle',
                  )}
                />
              </div>

              <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 pb-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Gauge className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
                  <h2 id={TITLE_ID} className="truncate text-sm font-semibold text-fg sm:shrink-0">
                    {t('sysq.title')}
                  </h2>
                  {hostLine && <span className="hidden truncate text-xs text-fg-muted sm:block">{hostLine}</span>}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {/* On a phone the cards carry their own badges; the header has no room. */}
                  <span className="hidden sm:block">
                    <StatusSummary status={status} />
                  </span>
                  <Link
                    to="/settings/system"
                    className="ml-1 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent-text transition-colors hover:bg-muted"
                  >
                    {t('sysq.more')}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] scrollbar-thin">
                <SystemQuickView samples={samples} latest={latest} loading={loading} unreachable={unreachable} />
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
