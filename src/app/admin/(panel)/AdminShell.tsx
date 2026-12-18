'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useState } from 'react';
import { adminApi } from '@/client/admin/api';
import { Flap } from '@/client/admin/Flap';

const NAV = [
  { href: '/admin', key: 'businesses', exact: true },
  { href: '/admin/products', key: 'products' },
  { href: '/admin/pins', key: 'pins' },
  { href: '/admin/audit', key: 'audit' },
] as const;

const BusinessCtx = createContext<(name: string) => void>(() => {});

/** A page calls this to show its business in the header ("current business context"). */
export function BusinessContext({ name }: { name: string }) {
  const set = useContext(BusinessCtx);
  useEffect(() => {
    set(name);
    return () => set('');
  }, [name, set]);
  return null;
}

const setCookie = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
};

/** Graphite header bar (brand, business, theme, language, user menu) and the navigation rail. */
export function AdminShell({
  username,
  children,
}: {
  username: string;
  children: React.ReactNode;
}) {
  const t = useTranslations('admin.nav');
  const path = usePathname();
  const router = useRouter();
  const [business, setBusiness] = useState('');

  async function signOut() {
    await adminApi('POST', '/api/admin/sign-out');
    router.push('/admin/sign-in');
  }
  function setTheme(value: 'light' | 'dark' | 'system') {
    setCookie('pantry_admin_theme', value);
    const root = document.querySelector('.admin-root');
    if (value === 'system') root?.removeAttribute('data-theme');
    else root?.setAttribute('data-theme', value);
  }
  function setLanguage(value: 'de' | 'en') {
    setCookie('pantry_locale', value);
    router.refresh();
  }

  const headerBtn =
    'min-h-9 rounded-sm px-2 text-xs font-semibold uppercase tracking-wider text-[#a9aeb4] hover:text-[#f3f1ea]';

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_1fr] lg:grid-rows-[auto_1fr]">
      <header
        className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1 lg:col-span-2"
        style={{ background: 'var(--board)', color: '#f3f1ea' }}
      >
        <Link href="/admin" className="font-display text-base font-semibold">
          {t('brand')}
        </Link>
        {business ? (
          <span className="text-sm" aria-label={t('currentBusiness')}>
            <Flap text={business.slice(0, 24)} />
          </span>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <span className="sr-only">{t('theme')}</span>
          {(['light', 'dark', 'system'] as const).map((v) => (
            <button key={v} type="button" className={headerBtn} onClick={() => setTheme(v)}>
              {t(`theme_${v}`)}
            </button>
          ))}
          <span className="mx-1 h-4 w-px" style={{ background: '#454c54' }} aria-hidden />
          {(['de', 'en'] as const).map((v) => (
            <button key={v} type="button" className={headerBtn} onClick={() => setLanguage(v)}>
              {v}
            </button>
          ))}
          <span className="mx-1 h-4 w-px" style={{ background: '#454c54' }} aria-hidden />
          <span className="px-1 text-sm" style={{ color: '#a9aeb4' }}>
            {username}
          </span>
          <button type="button" onClick={() => void signOut()} className={headerBtn}>
            {t('signOut')}
          </button>
        </span>
      </header>
      <nav
        aria-label={t('label')}
        className="border-b border-rule bg-surface p-2 lg:border-b-0 lg:border-r"
      >
        <ul className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map((item) => {
            const active = 'exact' in item ? path === item.href : path.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center rounded-sm px-3 text-sm font-medium whitespace-nowrap ${active ? 'font-semibold' : 'hover:bg-accent-soft'}`}
                  style={
                    active
                      ? { background: 'var(--selection-bg)', color: 'var(--selection-ink)' }
                      : undefined
                  }
                >
                  {t(item.key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <BusinessCtx.Provider value={setBusiness}>
        <main className="min-w-0 p-4 lg:p-5">{children}</main>
      </BusinessCtx.Provider>
    </div>
  );
}
