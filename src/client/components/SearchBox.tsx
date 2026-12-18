'use client';

import { useTranslations } from 'next-intl';

/** Search field for product lists: filters by name or product code as you type. */
export function SearchBox({
  value,
  onChange,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const t = useTranslations('common');
  return (
    <div className={`relative ${className}`}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4-4" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('searchPlaceholder')}
        aria-label={t('search')}
        autoComplete="off"
        enterKeyHint="search"
        className="min-h-11 w-full appearance-none rounded-sm border border-control bg-surface pl-10 pr-11 text-base [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label={t('clearSearch')}
          onClick={() => onChange('')}
          className="absolute right-0 top-0 flex size-11 items-center justify-center text-xl text-ink-muted"
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
