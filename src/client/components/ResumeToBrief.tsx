'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { shouldReturnToBrief } from '../resume';

/**
 * Opens the Brief when the owner returns to the app after more than five minutes away (FR-014a).
 * A page loaded from a link (a failure alert) is a fresh load, so it is never redirected.
 */
export function ResumeToBrief() {
  const router = useRouter();
  const pathname = usePathname();
  const hiddenAt = useRef<number | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    dirty.current = false;
  }, [pathname]);

  useEffect(() => {
    const markDirty = () => {
      dirty.current = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const since = hiddenAt.current;
      hiddenAt.current = null;
      if (since === null) return;
      if (shouldReturnToBrief({ pathname, hiddenMs: Date.now() - since, dirty: dirty.current }))
        router.push('/brief');
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('input', markDirty, true);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('input', markDirty, true);
    };
  }, [pathname, router]);

  return null;
}
