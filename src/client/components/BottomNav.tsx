'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useBriefSpeech } from '@/client/speech/BriefSpeech';

const tabs = [
  { href: '/brief', key: 'brief', icon: 'M4 6h16M4 12h16M4 18h10' },
  { href: '/stock', key: 'stock', icon: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10' },
  { href: '/orders', key: 'orders', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  {
    href: '/suppliers',
    key: 'suppliers',
    icon: 'M3 17V7h11v10M14 10h4l3 3v4h-7M7 20a2 2 0 100-4 2 2 0 000 4zM17 20a2 2 0 100-4 2 2 0 000 4z',
  },
  { href: '/ask', key: 'ask', icon: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z' },
  {
    href: '/settings',
    key: 'settings',
    icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-2V4h-4v2L9 8 7 7l-2 4 2 1v0l-2 1 2 4 2-1 2 2v2h4v-2l2-2 2 1 2-4z',
  },
] as const;

export function BottomNav() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { autoRead, playOnOpen, stop } = useBriefSpeech();
  return (
    <nav
      aria-label={t('label')}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-6">
        {tabs.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  // Playback has to start inside this tap or the browser blocks it.
                  if (tab.key === 'brief' && autoRead) playOnOpen();
                  else stop();
                }}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-tight ${active ? 'font-bold text-accent-ink' : 'font-medium text-ink-muted'}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-6"
                  fill="currentColor"
                  fillOpacity={active ? 0.2 : 0}
                  stroke="currentColor"
                  strokeWidth={active ? 2 : 1.75}
                  aria-hidden="true"
                >
                  <path d={tab.icon} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="w-full truncate text-center">{t(tab.key)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
