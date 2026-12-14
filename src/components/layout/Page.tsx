import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const WIDTHS = {
  narrow: 'max-w-3xl',
  default: 'max-w-5xl',
  wide: 'max-w-7xl',
  full: 'max-w-none',
} as const;

interface PageProps {
  title: string;
  description?: ReactNode;
  /** Buttons at the end of the header. */
  actions?: ReactNode;
  /** A row under the title: tabs, filters. */
  toolbar?: ReactNode;
  /** Something above the title, e.g. a link back. */
  eyebrow?: ReactNode;
  width?: keyof typeof WIDTHS;
  /** The body manages its own scrolling and fills the height (the graph, an editor). */
  fill?: boolean;
  children: ReactNode;
}

/** The frame every section but the chat is laid out in: a header, then the content. */
export function Page({ title, description, actions, toolbar, eyebrow, width = 'default', fill, children }: PageProps) {
  const header = (
    <header className={cn('mx-auto w-full px-5 pb-4 pt-5 md:px-8 md:pt-7', WIDTHS[width])}>
      {eyebrow && <div className="mb-2">{eyebrow}</div>}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        {/* A floor under the title: when the buttons leave it less than this,
            they go to their own row instead of squeezing it or running off
            the edge of a phone. */}
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-xl font-semibold tracking-tight text-fg md:text-2xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {toolbar && <div className="mt-4">{toolbar}</div>}
    </header>
  );

  if (fill) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      {header}
      <div className={cn('mx-auto w-full px-5 pb-10 md:px-8', WIDTHS[width])}>{children}</div>
    </div>
  );
}

/** A titled block inside a page. */
export function Section({ title, description, actions, children, className }: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('mt-8 first:mt-2', className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-fg">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A bordered surface for a group of related content. */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-line bg-surface', className)}>{children}</div>;
}
