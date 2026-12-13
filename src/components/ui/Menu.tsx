import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

/**
 * A dropdown menu.
 *
 * It is drawn in a portal and positioned from the trigger's box, so a scrolling
 * list (the sidebar) cannot clip it. Arrow keys move through the items, Home
 * and End jump to the ends, Escape closes it and hands focus back.
 */

interface MenuContextValue {
  close: () => void;
}

const MenuContext = createContext<MenuContextValue | null>(null);

interface TriggerProps {
  ref: React.RefObject<HTMLButtonElement | null>;
  onClick: (e: React.MouseEvent) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  'data-open': boolean;
}

interface MenuProps {
  /** Render the button that opens the menu; spread the props onto it. */
  trigger: (props: TriggerProps) => ReactNode;
  /** Accessible name of the menu itself. */
  label: string;
  /** Which edge of the trigger the menu lines up with. */
  align?: 'start' | 'end';
  /** Open above the trigger instead of below it. */
  side?: 'bottom' | 'top';
  widthClassName?: string;
  children: ReactNode;
}

const ITEM_SELECTOR = '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemradio"]:not([aria-disabled="true"])';

export function Menu({ trigger, label, align = 'end', side = 'bottom', widthClassName = 'w-52', children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    setPosition(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Measure once the menu exists, so it can be kept inside the viewport.
  useLayoutEffect(() => {
    if (!open) return;
    const box = triggerRef.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!box || !menu) return;
    const margin = 8;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    let left = align === 'end' ? box.right - width : box.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    const below = box.bottom + 4;
    const above = box.top - height - 4;
    const wantsTop = side === 'top';
    let top = wantsTop ? above : below;
    if (!wantsTop && below + height > window.innerHeight - margin && above > margin) top = above;
    if (wantsTop && above < margin) top = below;
    // Measuring the freshly mounted menu is what this effect is for.
     
    setPosition({ left, top: Math.max(margin, top) });
    menu.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus();
  }, [open, align, side]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, close]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => items[(i + items.length) % items.length]?.focus();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusAt(0);
        break;
      case 'End':
        e.preventDefault();
        focusAt(items.length - 1);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
    }
  };

  const triggerProps: TriggerProps = {
    ref: triggerRef,
    onClick: (e) => {
      e.stopPropagation();
      if (open) close(false);
      else setOpen(true);
    },
    onKeyDown: (e) => {
      if (e.key === 'ArrowDown' && !open) {
        e.preventDefault();
        setOpen(true);
      }
    },
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    'data-open': open,
  };

  return (
    <>
      {trigger(triggerProps)}
      {open &&
        createPortal(
          <MenuContext.Provider value={{ close }}>
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKeyDown}
              onClick={(e) => e.stopPropagation()}
              style={{ position: 'fixed', ...(position ?? { left: 0, top: 0, visibility: 'hidden' }) }}
              className={cn(
                'menu-pop z-[70] max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-raised p-1 shadow-overlay scrollbar-thin',
                widthClassName,
              )}
            >
              {children}
            </div>
          </MenuContext.Provider>,
          document.body,
        )}
    </>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  /** Renders the item as one of a set of choices, with a tick when it is the current one. */
  checked?: boolean;
  trailing?: ReactNode;
}

export function MenuItem({ onSelect, icon, children, danger, disabled, checked, trailing }: MenuItemProps) {
  const menu = useContext(MenuContext);
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      onClick={() => {
        if (disabled) return;
        menu?.close();
        onSelect();
      }}
      className={cn(
        'focus-plain flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none',
        danger
          ? 'text-danger-text hover:bg-danger-soft focus-visible:bg-danger-soft'
          : 'text-fg hover:bg-muted focus-visible:bg-muted',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {icon && <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center', !danger && 'text-fg-muted')}>{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
      {checked && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="mx-1 my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 text-xs font-medium text-fg-subtle">{children}</div>;
}
