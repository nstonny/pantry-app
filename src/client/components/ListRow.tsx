import Link from 'next/link';
import type { ReactNode } from 'react';

export interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
}

/** A list row separated by a hairline rule; the whole row is a 44 px+ target when interactive. */
export function ListRow({ title, subtitle, trailing, href, onClick }: ListRowProps) {
  const body = (
    <div className="flex min-h-14 items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="truncate text-base">{title}</div>
        {subtitle ? <div className="truncate text-sm text-ink-muted">{subtitle}</div> : null}
      </div>
      {trailing ? <div className="shrink-0 text-right tabular">{trailing}</div> : null}
    </div>
  );
  const liCls = 'border-b border-rule last:border-b-0';
  const cls = 'block px-4 hover:bg-paper';
  if (href) {
    return (
      <li className={liCls}>
        <Link href={href} className={cls}>
          {body}
        </Link>
      </li>
    );
  }
  if (onClick) {
    return (
      <li className={liCls}>
        <button type="button" onClick={onClick} className={`${cls} w-full text-left`}>
          {body}
        </button>
      </li>
    );
  }
  return <li className={`${liCls} px-4`}>{body}</li>;
}
