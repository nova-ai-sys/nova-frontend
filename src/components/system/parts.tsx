import type { ReactNode } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { STATUS_COLOR, STATUS_TEXT, tint, type HostStatus, type Level } from './metricStatus';

/* The building blocks the settings monitor and the quick sheet share. */

export function StatusBadge({ level, className = '' }: { level: Level; className?: string }) {
  const { t } = useI18n();
  if (level === 'ok') return null;
  const Icon = level === 'critical' ? AlertOctagon : AlertTriangle;
  return (
    <span
      className={`flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${className}`}
      style={{ color: STATUS_TEXT[level], backgroundColor: tint(STATUS_COLOR[level]) }}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {t(level === 'critical' ? 'sys.levelCritical' : 'sys.levelWarning')}
    </span>
  );
}

interface CardProps {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  level?: Level;
  color: string;
  children?: ReactNode;
}

export function Card({ icon, title, subtitle, value, level = 'ok', color, children }: CardProps) {
  return (
    <section
      className="flex min-w-0 flex-col rounded-xl border bg-surface/60 p-3 transition-colors"
      style={{
        borderColor: level === 'ok' ? 'var(--line)' : tint(STATUS_COLOR[level], 45),
      }}
    >
      <header className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span style={{ color }} className="shrink-0" aria-hidden>{icon}</span>
            <h3 className="truncate text-[11px] font-semibold tracking-wide text-fg">
              {title}
            </h3>
            <StatusBadge level={level} />
          </div>
          {subtitle && (
            <p className="mt-0.5 truncate text-[11px] text-fg-muted">{subtitle}</p>
          )}
        </div>
        {value && (
          /* The only number labelled on the chart — the live one. */
          <span
            className="shrink-0 text-lg font-bold leading-none tabular-nums text-fg"
            style={{ color: level === 'ok' ? undefined : STATUS_COLOR[level] }}
          >
            {value}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

export function Meter({
  percent,
  color,
  caption,
  trailing,
}: {
  percent: number;
  color: string;
  caption: string;
  trailing?: string;
}) {
  const safe = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0;
  return (
    <div className="mt-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-fg-muted">
        <span className="truncate">{caption}</span>
        <span className="shrink-0 tabular-nums text-fg">
          {trailing ?? `${safe.toFixed(0)}%`}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted-strong">
        <div
          className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${safe}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function Chip({ icon, children, level = 'ok' }: { icon?: ReactNode; children: ReactNode; level?: Level }) {
  return (
    <span
      className="flex items-center gap-1 rounded-md bg-muted/80 px-1.5 py-0.5 text-[11px] text-fg"
      style={level === 'ok' ? undefined : { color: STATUS_TEXT[level], backgroundColor: tint(STATUS_COLOR[level]) }}
    >
      {icon}
      {children}
    </span>
  );
}

export function CoreBars({ cores, color }: { cores: number[]; color: string }) {
  if (cores.length === 0) return null;
  return (
    <div className="mt-2 flex h-6 items-end gap-[2px]" aria-hidden>
      {cores.map((load, i) => (
        <div key={i} className="flex h-full flex-1 items-end rounded-[2px] bg-muted-strong/70">
          <div
            className="w-full rounded-[2px] transition-[height] duration-500 motion-reduce:transition-none"
            style={{ height: `${Math.max(Math.min(Number.isFinite(load) ? load : 0, 100), 3)}%`, backgroundColor: color }}
          />
        </div>
      ))}
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface/60 px-4 py-6 text-center text-[11px] text-fg-muted">
      {children}
    </div>
  );
}

/** "All healthy", or how many readings need a look. */
export function StatusSummary({ status }: { status: HostStatus | null }) {
  const { t } = useI18n();
  if (!status) return null;
  if (status.criticals > 0) {
    return (
      <Chip icon={<AlertOctagon className="h-3 w-3" aria-hidden />} level="critical">
        {t('sys.criticals', { n: String(status.criticals) })}
      </Chip>
    );
  }
  if (status.warnings > 0) {
    return (
      <Chip icon={<AlertTriangle className="h-3 w-3" aria-hidden />} level="warning">
        {t('sys.warnings', { n: String(status.warnings) })}
      </Chip>
    );
  }
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-[11px] text-fg-muted">
      <CheckCircle2 className="h-3 w-3" aria-hidden />
      {t('sys.allOk')}
    </span>
  );
}

/**
 * The API answered, but one of its readings failed: say so in a line and keep
 * showing everything it could read.
 */
export function PartialNotice({ error }: { error: string | null | undefined }) {
  const { t } = useI18n();
  if (!error) return null;
  return (
    <p className="mb-2 flex items-start gap-1.5 text-[11px] text-fg-muted" role="status">
      <AlertTriangle className="mt-px h-3 w-3 shrink-0" style={{ color: STATUS_COLOR.warning }} aria-hidden />
      <span className="min-w-0 break-words">{t('sysq.partial', { error })}</span>
    </p>
  );
}
