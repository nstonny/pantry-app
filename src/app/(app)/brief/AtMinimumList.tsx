'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { SearchBox } from '@/client/components/SearchBox';
import { Tag } from '@/client/components/Tag';
import { matchesQuery } from '@/client/search';

interface Item {
  id: string;
  name: string;
  code: string | null;
  supplier: string;
  reason: string;
  state: string;
  stateKind: 'on_draft' | 'on_order' | 'removed' | 'none';
}

const FIRST = 5;

/** At or below minimum, first five with See all; each item shows its reason (FR-014). */
export function AtMinimumList({ items }: { items: Item[] }) {
  const t = useTranslations('brief');
  const tc = useTranslations('common');
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const matches = items.filter((i) => matchesQuery(query, i.name, i.code));
  // While searching, every match is shown; otherwise the first five with See all.
  const shown = searching || all ? matches : matches.slice(0, FIRST);
  return (
    <>
      <SearchBox value={query} onChange={setQuery} className="px-4 pb-2" />
      {searching && matches.length === 0 ? (
        <p className="px-4 pb-4 text-ink-muted">{tc('noMatches')}</p>
      ) : null}
      <ul>
        {shown.map((i) => (
          <li key={i.id} className="border-b border-rule last:border-b-0">
            <Link href={`/stock/${i.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{i.name}</div>
                {i.code ? <div className="truncate text-xs text-ink-muted">{i.code}</div> : null}
                <div className="truncate text-sm text-ink-muted">{i.reason}</div>
              </div>
              <Tag
                tone={
                  i.stateKind === 'on_order' ? 'ok' : i.stateKind === 'on_draft' ? 'accent' : 'warn'
                }
              >
                {i.state}
              </Tag>
            </Link>
          </li>
        ))}
      </ul>
      {!searching && items.length > FIRST ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="min-h-11 px-4 text-sm font-semibold text-accent-ink"
        >
          {all ? t('showLess') : t('seeAll', { count: items.length })}
        </button>
      ) : null}
    </>
  );
}
