import { cn } from '@/lib/utils';

/** The four-point sparkle: one path, shared by the logo and the chat mark. */
export const NOVA_MARK_PATH = 'M12 1 L13.2 10 L22 12 L13.2 14 L12 23 L10.8 14 L2 12 L10.8 10 Z';

/**
 * The NOVA mark: the sparkle the assistant shows in a chat, in the brand green.
 * Drawn inline so it stays sharp at any size and follows the theme's green.
 */
export function NovaLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={cn('h-7 w-7 select-none text-accent', className)}>
      <path d={NOVA_MARK_PATH} />
    </svg>
  );
}
