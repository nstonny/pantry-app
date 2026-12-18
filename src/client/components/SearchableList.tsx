'use client';

import { useTranslations } from 'next-intl';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { matchesQuery } from '../search';
import { SearchBox } from './SearchBox';

export interface SearchableRow {
  id: string;
  /** What the search looks at: product name and code. */
  name: string;
  code: string | null;
  /** The row as the server rendered it (a `<li>`). */
  node: ReactNode;
}

/** A list of server-rendered rows with a search box above it. */
export function SearchableList({
  rows,
  listClassName,
  boxClassName = 'px-4 pb-2',
}: {
  rows: SearchableRow[];
  listClassName?: string;
  boxClassName?: string;
}) {
  const t = useTranslations('common');
  const [query, setQuery] = useState('');
  const shown = useMemo(
    () => rows.filter((r) => matchesQuery(query, r.name, r.code)),
    [rows, query],
  );
  return (
    <>
      <SearchBox value={query} onChange={setQuery} className={boxClassName} />
      {shown.length === 0 ? (
        <p className="px-4 py-8 text-center text-ink-muted">{t('noMatches')}</p>
      ) : (
        <ul className={listClassName}>
          {shown.map((r) => (
            <Fragment key={r.id}>{r.node}</Fragment>
          ))}
        </ul>
      )}
    </>
  );
}
