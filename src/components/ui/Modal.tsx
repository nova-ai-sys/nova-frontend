import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from './Button';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A line under the title that says what the dialog is for. */
  description?: ReactNode;
  children: ReactNode;
  /** Actions, right-aligned under the body. */
  footer?: ReactNode;
  /** Tailwind max-width class for the dialog. Defaults to the classic form-modal size. */
  maxWidthClassName?: string;
  /**
   * `dialog` (the default) is as tall as its content and scrolls its body.
   * `viewer` is a near-fullscreen frame (the whole screen on a phone) whose
   * body has a fixed size and no padding, for content that fills it and
   * handles its own movement: a canvas, a diagram.
   */
  size?: 'dialog' | 'viewer';
  /** Tailwind z-index class. Raise it to stack above another overlay. */
  zIndexClassName?: string;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The dialogs that are open, in the order they opened. One can open over
 * another (a detail over a viewer): only the last answers the keyboard, so
 * Escape closes the one on top and Tab stays inside it.
 */
const openDialogs: object[] = [];

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClassName,
  size = 'dialog',
  zIndexClassName = 'z-50',
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const viewer = size === 'viewer';

  // The dialog is in the page while it is open and until its exit animation
  // has finished; the rest of the time this component renders nothing at all.
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // Callers usually pass a fresh `onClose` on every render. It is read through
  // a ref so that a re-render of the parent does not re-run the focus effect
  // below: re-running it sent focus back to the opener and then into the
  // dialog again, which threw away whatever the user was typing in a field.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus moves into the dialog when it opens, stays inside while it is open
  // and goes back to whatever opened it when it closes.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const focusFirst = () => {
      if (!dialog || dialog.contains(document.activeElement)) return;
      const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]');
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE);
      (preferred ?? first ?? dialog).focus();
    };
    const raf = requestAnimationFrame(focusFirst);

    const self = {};
    openDialogs.push(self);

    const onKeyDown = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== self) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
      openDialogs.splice(openDialogs.indexOf(self), 1);
      opener?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Nothing to show, or no page to show it in (rendering to a string).
  if (!present || typeof document === 'undefined') return null;

  // Rendered into <body> so the dialog is never trapped inside the stacking
  // context of whatever opened it (an animated message row, another overlay…).
  return createPortal(
    <AnimatePresence
      onExitComplete={() => {
        // Reopened while it was leaving: it stays.
        if (!openRef.current) setPresent(false);
      }}
    >
      {open && (
        <motion.div
          className={cn('fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4', zIndexClassName)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          {/* The backdrop covers the overlay, so it is what receives the
              outside click; a target check on the overlay never matched. */}
          <div className="fixed inset-0 bg-scrim" onClick={onClose} aria-hidden="true" />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            className={cn(
              'focus-plain relative z-10 flex w-full flex-col border border-line bg-raised shadow-overlay sm:rounded-2xl',
              viewer ? 'h-dvh sm:h-[90dvh]' : 'max-h-[92dvh] rounded-t-2xl',
              maxWidthClassName ?? (viewer ? 'sm:max-w-[95vw]' : 'max-w-lg'),
            )}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <div
              className={cn(
                'flex items-start gap-4',
                viewer ? 'px-4 pb-3 pt-[calc(0.875rem+env(safe-area-inset-top))] sm:px-5 sm:pt-4' : 'px-6 pb-3 pt-5',
              )}
            >
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-base font-semibold text-fg">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="mt-1 text-sm text-fg-muted">
                    {description}
                  </p>
                )}
              </div>
              <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('common.close')} className="-mr-1.5">
                <X className="h-4 w-4" />
              </Button>
            </div>
            {viewer ? (
              <div className="min-h-0 flex-1 overflow-hidden border-t border-line sm:rounded-b-2xl">{children}</div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-1 scrollbar-thin">{children}</div>
            )}
            {footer && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
