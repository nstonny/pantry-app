import { AsyncLocalStorage } from 'node:async_hooks';
import { ApiError } from './http';

/**
 * Which business the current request, page render or job acts for. Route handlers and the worker
 * run inside `withBusiness`; server-rendered pages resolve it from the device cookie. Every
 * service reads it through `getBusiness()`, so one business can never see another's data.
 */
const store = new AsyncLocalStorage<string>();

let testFallback: string | undefined;
/** Test hook: the business that service calls outside a request or `withBusiness` act for. */
export function setFallbackBusinessForTests(id: string | undefined): void {
  testFallback = id;
}

export function withBusiness<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
  return store.run(businessId, fn);
}

/** The business id of the running context, or a locked error when there is none. */
export async function currentBusinessId(): Promise<string> {
  const fromContext = store.getStore();
  if (fromContext) return fromContext;
  if (testFallback && process.env.NODE_ENV === 'test') return testFallback;
  try {
    const { cookies } = await import('next/headers');
    const { DEVICE_COOKIE, validUnlock } = await import('./access/service');
    const unlock = await validUnlock((await cookies()).get(DEVICE_COOKIE)?.value);
    if (unlock) return unlock.businessId;
  } catch {
    // Outside a request scope (scripts, tests without context): fall through to locked.
  }
  throw new ApiError(401, 'locked');
}
