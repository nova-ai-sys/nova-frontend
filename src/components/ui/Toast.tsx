import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle, Info, X, XCircle } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

/* ── Types ──────────────────────────────────────────────── */

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant) => void;
}

/* ── Context ────────────────────────────────────────────── */

const ToastContext = createContext<ToastContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>');
  return ctx;
}

/* ── Look per variant ───────────────────────────────────── */

const variantIcon: Record<ToastVariant, typeof Info> = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

/** The toast itself stays a neutral raised card; only the icon carries the tone. */
const variantTone: Record<ToastVariant, string> = {
  success: 'text-accent-text',
  error: 'text-danger-text',
  warning: 'text-warning-text',
  info: 'text-info-text',
};

/* ── Provider ───────────────────────────────────────────── */

let _id = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { t } = useI18n();

  const addToast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = ++_id;
    setToasts((prev) => [...prev, { id, message, variant }]);
    // Errors stay longer: they are the ones worth reading twice.
    setTimeout(
      () => setToasts((prev) => prev.filter((toast) => toast.id !== id)),
      variant === 'error' ? 6000 : 3500,
    );
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast: addToast }}>
      {children}

      {/* Announced politely: a toast reports something that already happened. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex flex-col items-center gap-2 px-4 max-md:top-[calc(1rem+env(safe-area-inset-top))]"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const Icon = variantIcon[toast.variant];
            return (
              <motion.div
                key={toast.id}
                className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl border border-line bg-raised py-2.5 pl-3.5 pr-2 text-sm text-fg shadow-overlay"
                initial={{ opacity: 0, y: -16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${variantTone[toast.variant]}`} aria-hidden />
                <span className="min-w-0 flex-1 break-words">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label={t('common.dismiss')}
                  className="cursor-pointer rounded-md p-1 text-fg-subtle transition-colors hover:bg-muted hover:text-fg"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
