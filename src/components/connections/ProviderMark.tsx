import type { ConnectionProvider } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PROVIDER_ICONS } from './brand';

interface ProviderMarkProps {
  provider: ConnectionProvider;
  connected: boolean;
  /** Play the confirmation (see `celebration` in `services.ts`). */
  celebrating?: boolean;
  /** Not offered yet: drawn quieter. */
  muted?: boolean;
  size?: 'md' | 'sm';
}

/**
 * A service's mark in its tile, with the green check badge once connected.
 * While `celebrating`, the tile pops in, a ring draws itself round it with a
 * glow, and the badge lands with its tick drawn (CSS in `index.css`).
 */
export function ProviderMark({ provider, connected, celebrating, muted, size = 'md' }: ProviderMarkProps) {
  const Icon = PROVIDER_ICONS[provider];
  const small = size === 'sm';
  return (
    <span
      aria-hidden
      data-celebrating={celebrating || undefined}
      className={cn('provider-mark relative shrink-0', small ? 'h-9 w-9' : 'h-12 w-12')}
    >
      {celebrating && (
        <span
          className="pm-glow pointer-events-none absolute -inset-7 rounded-full"
          style={{ background: 'radial-gradient(closest-side, color-mix(in srgb, var(--accent) 45%, transparent) 35%, transparent)' }}
        />
      )}
      <span
        className={cn(
          'pm-tile provider-tile absolute inset-0 flex items-center justify-center border border-line bg-surface text-fg',
          small ? 'rounded-lg' : 'rounded-xl',
          muted && 'opacity-60 grayscale-[0.4]',
        )}
      >
        <Icon className={small ? 'h-[18px] w-[18px]' : 'h-6 w-6'} />
      </span>
      {celebrating && (
        <svg className="pointer-events-none absolute -inset-[7px] h-[calc(100%+14px)] w-[calc(100%+14px)]" viewBox="0 0 62 62">
          <rect
            className="pm-ring"
            x="1.5"
            y="1.5"
            width="59"
            height="59"
            rx="17"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            pathLength={100}
          />
        </svg>
      )}
      {connected && (
        <span
          className={cn(
            'pm-badge absolute flex items-center justify-center rounded-full bg-accent ring-2 ring-surface',
            small ? '-bottom-1 -right-1 h-4 w-4' : '-bottom-1.5 -right-1.5 h-5 w-5',
          )}
        >
          <svg viewBox="0 0 16 16" className={small ? 'h-2.5 w-2.5' : 'h-3 w-3'}>
            <path
              className="pm-check"
              d="M3.5 8.5 6.6 11.5 12.5 4.8"
              fill="none"
              stroke="var(--accent-fg)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={100}
            />
          </svg>
        </span>
      )}
    </span>
  );
}
