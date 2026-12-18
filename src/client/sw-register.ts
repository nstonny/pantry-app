'use client';

export const SW_URL = '/serwist/sw.js';

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(SW_URL, { scope: '/' });
  } catch {
    return null;
  }
}

/** Drops cached pages so nothing is shown from cache once this device is locked. */
export async function purgePageCache(): Promise<void> {
  try {
    navigator.serviceWorker?.controller?.postMessage('pantry:purge');
    if ('caches' in window) await caches.delete('pantry-pages');
  } catch {
    // Best effort.
  }
}
