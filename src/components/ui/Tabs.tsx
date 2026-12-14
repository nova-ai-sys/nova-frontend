import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** A count shown after the label. */
  badge?: number;
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  options: TabOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/** A row of tabs. Arrow keys move between them, as the tab pattern expects. */
export function Tabs<T extends string>({ label, value, options, onChange, className }: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const index = options.findIndex((o) => o.value === value);
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('flex gap-1 overflow-x-auto scrollbar-none', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors',
              selected ? 'bg-muted text-fg' : 'text-fg-muted hover:bg-muted hover:text-fg',
            )}
          >
            {option.icon}
            {option.label}
            {option.badge !== undefined && option.badge > 0 && <CountBadge count={option.badge} />}
          </button>
        );
      })}
    </div>
  );
}

/** A small pill with a number in it. */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold leading-none tabular-nums text-accent-fg',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
  /** Hide the labels and keep them for assistive technology only. */
  iconsOnly?: boolean;
  /** Show icons alone while the nearest `@container` is narrow. Needs icons. */
  compact?: boolean;
}

/** One choice out of a few, all visible at once. */
export function SegmentedControl<T extends string>({ label, value, options, onChange, className, iconsOnly, compact }: SegmentedProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const index = options.findIndex((o) => o.value === value);
    let next = index;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    groupRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('inline-flex rounded-lg border border-line bg-muted p-0.5', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={iconsOnly || compact ? option.label : undefined}
            title={iconsOnly || compact ? option.label : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex h-8 shrink-0 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors',
              selected
                ? 'bg-surface text-fg shadow-card [&_svg]:text-accent-text'
                : 'text-fg-muted hover:bg-surface/60 hover:text-fg',
            )}
          >
            {option.icon}
            {!iconsOnly && (
              // `compact`: the words give way to the icons when the control's
              // container is narrow, so the options never wrap or squash.
              <span className={compact ? 'hidden @md:inline' : undefined}>{option.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
