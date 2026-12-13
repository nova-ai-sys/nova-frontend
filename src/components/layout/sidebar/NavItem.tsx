import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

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
      className={({ isActive }) =>
        cn(
          'group/nav flex h-9 items-center gap-3 rounded-lg text-sm transition-colors',
          collapsed ? 'w-9 justify-center' : 'px-2.5',
          (active ?? isActive) ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:bg-muted hover:text-fg',
        )
      }
    >
      <span className="relative flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
        {icon}
        {collapsed && trailing && (
          <span className="absolute -right-1.5 -top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas" />
        )}
      </span>
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {trailing}
        </>
      )}
    </NavLink>
  );
}
