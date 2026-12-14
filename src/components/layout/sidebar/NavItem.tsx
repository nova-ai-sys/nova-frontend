import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { sideFade } from './sideFade';

interface NavItemProps {
  to: string;
  icon: ReactNode;
  label: string;
  /** Show the icon alone; the label stays for assistive technology and as a tooltip. */
  collapsed?: boolean;
  /** Extra content at the end of the row: a badge, connection marks. */
  trailing?: ReactNode;
  /** Also treat these paths as "this section is open". */
  end?: boolean;
  /** Force the active look, for a section whose pages live under other paths. */
  active?: boolean;
}

/** One entry of the main navigation. */
export function NavItem({ to, icon, label, collapsed, trailing, end, active }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      // The same padding either way, so the icon never moves: collapsed, the
      // row is just as wide as the icon and its padding.
      className={({ isActive }) =>
        cn(
          'group/nav flex h-9 items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg px-2.5 text-sm transition-colors',
          (active ?? isActive) ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:bg-muted hover:text-fg',
        )
      }
    >
      <span className="relative flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
        {icon}
        {trailing && (
          <span
            className={cn(
              'absolute -right-1.5 -top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas transition-opacity duration-200',
              collapsed ? 'opacity-100' : 'opacity-0',
            )}
          />
        )}
      </span>
      <span className={cn('flex min-w-0 flex-1 items-center gap-3', sideFade(collapsed))}>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {trailing}
      </span>
    </NavLink>
  );
}
