'use client';

import { useEffect } from 'react';
import { registerServiceWorker } from '@/client/sw-register';

/** Registers the service worker once the page has loaded. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    void registerServiceWorker();
  }, []);
  return null;
}
