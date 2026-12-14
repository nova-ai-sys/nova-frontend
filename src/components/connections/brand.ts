import type { ComponentType, CSSProperties } from 'react';
import { GitHubIcon, GoogleIcon, MicrosoftIcon } from '@/components/ui/BrandIcons';
import type { ConnectionProvider } from '@/lib/types';

export const PROVIDER_ICONS: Record<ConnectionProvider, ComponentType<{ className?: string; mono?: boolean }>> = {
  google: GoogleIcon,
  microsoft: MicrosoftIcon,
  github: GitHubIcon,
};

/** A card's `--brand`, from the per-service tokens in `index.css`. */
export function brandStyle(provider: ConnectionProvider): CSSProperties {
  return { '--brand': `var(--brand-${provider})` } as CSSProperties;
}
