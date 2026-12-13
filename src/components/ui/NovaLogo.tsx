import { cn } from '@/lib/utils';

/** The NOVA mark. The artwork is a transparent PNG that reads on both themes. */
export function NovaLogo({ className }: { className?: string }) {
  return <img src="/ai-bot.png" alt="" aria-hidden className={cn('h-7 w-7 select-none', className)} draggable={false} />;
}
