'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

const KEY = 'pantry:install-hint-dismissed';

/** iPhone install hint (T079): push and the home-screen app need Share → Add to Home Screen. */
export function InstallHint() {
  const t = useTranslations('install');
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(KEY) === '1';
    } catch {
      dismissed = false;
    }
    const timer = setTimeout(() => setShow(ios && !standalone && !dismissed), 0);
    return () => clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <div
      role="note"
      className="mx-4 mt-3 flex items-start gap-3 rounded-sm border border-accent bg-surface p-3 text-sm"
    >
      <p className="flex-1">{t('ios')}</p>
      <button
        type="button"
        className="min-h-11 px-2 text-accent-ink"
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1');
          } catch {
            // Private mode: just hide for now.
          }
          setShow(false);
        }}
      >
        {t('dismiss')}
      </button>
    </div>
  );
}
