import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

/** What a screen shows when there is nothing in it yet. */
export function EmptyState({ icon, title, children, action, className }: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-12 text-center', className)}>
      {icon && (
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-fg-muted" aria-hidden>
          {icon}
        </div>
      )}
      <div>
        <p className="text-sm font-medium text-fg">{title}</p>
        {children && <p className="mx-auto mt-1 max-w-sm text-sm text-fg-muted">{children}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = 'neutral' | 'accent' | 'danger' | 'warning' | 'info';

const NOTICE_TONE: Record<Tone, string> = {
  neutral: 'border-line bg-muted text-fg-muted',
  accent: 'border-accent-line bg-accent-soft text-fg',
  danger: 'border-danger-line bg-danger-soft text-danger-text',
  warning: 'border-warning-line bg-warning-soft text-warning-text',
  info: 'border-info-line bg-info-soft text-info-text',
};

/** An inline message: an error that happened, a warning, a hint. */
export function Notice({ tone = 'neutral', icon, children, action, className, role }: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
}) {
  return (
    <div
      role={role ?? (tone === 'danger' ? 'alert' : undefined)}
      className={cn('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm', NOTICE_TONE[tone], className)}
    >
      <span className="mt-0.5 shrink-0" aria-hidden>
        {icon ?? (tone === 'danger' || tone === 'warning' ? <AlertTriangle className="h-4 w-4" /> : null)}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

const BADGE_TONE: Record<Tone, string> = {
  neutral: 'border-line bg-muted text-fg-muted',
  accent: 'border-accent-line bg-accent-soft text-accent-text',
  danger: 'border-danger-line bg-danger-soft text-danger-text',
  warning: 'border-warning-line bg-warning-soft text-warning-text',
  info: 'border-info-line bg-info-soft text-info-text',
};

/** A short status label. */
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
        BADGE_TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** An on/off control. */
export function Switch({ checked, onChange, label, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-accent bg-accent' : 'border-line-strong bg-muted-strong',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'inline-block h-3.5 w-3.5 rounded-full transition-transform',
          checked ? 'translate-x-[18px] bg-accent-fg' : 'translate-x-0.5 bg-fg-muted',
        )}
      />
    </button>
  );
}
