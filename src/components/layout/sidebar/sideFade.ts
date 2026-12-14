import { cn } from '@/lib/utils';

/**
 * What the expanded sidebar shows beside the icons. It stays rendered while the
 * sidebar collapses, fading over the width's own 200 ms and clipped by it, and
 * turns `invisible` only once the fade is done (visibility waits out the
 * transition) — which also takes it out of the tab order and the a11y tree.
 */
export function sideFade(collapsed: boolean | undefined): string {
  return cn(
    'transition-[opacity,visibility] duration-200 ease-out',
    collapsed ? 'invisible opacity-0' : 'visible opacity-100',
  );
}
