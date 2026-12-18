import Link from 'next/link';
import type { ReactNode } from 'react';
import { LanguageToggle } from './LanguageToggle';

export interface HeaderProps {
  title: ReactNode;
  /** Secondary line under the title (for example today's date). */
  eyebrow?: ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
}

export function Header({ title, eyebrow, backHref, backLabel, actions }: HeaderProps) {
  return (
    <header className="sticky top-0 z-10 bg-paper/90 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] backdrop-blur">
      {backHref ? (
        <Link
          href={backHref}
          className="-ml-2 inline-flex min-h-11 items-center px-2 text-sm font-medium text-accent-ink"
        >
          <span aria-hidden="true">‹</span>
          <span className="ml-1">{backLabel}</span>
        </Link>
      ) : null}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-tight">{title}</h1>
          {eyebrow ? <div className="mt-0.5 text-sm text-ink-muted">{eyebrow}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LanguageToggle />
          {actions}
        </div>
      </div>
    </header>
  );
}
