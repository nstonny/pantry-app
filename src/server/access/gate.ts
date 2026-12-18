import { NextResponse, type NextRequest } from 'next/server';
import { currentLocale, errorBody } from '../http';
import { ADMIN_COOKIE, safeReturnTo, validAdminSession } from '../admin/auth';
import { DEVICE_COOKIE, validUnlock } from './service';

/** Paths reachable without an unlocked device (FR-028). */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/unlock' ||
    pathname === '/api/unlock' ||
    pathname.startsWith('/api/i18n/') ||
    pathname.startsWith('/api/webhooks/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname.startsWith('/serwist/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname.startsWith('/icons/')
  );
}

/** The admin panel has its own sign-in and never shares a cookie with the customer app. */
function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  );
}

const ADMIN_PUBLIC = new Set(['/admin/sign-in', '/api/admin/sign-in']);

/** Admin pages redirect to the admin sign-in; admin APIs answer 401 without saying more. */
async function adminGate(req: NextRequest): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl;
  if (ADMIN_PUBLIC.has(pathname)) return NextResponse.next();
  if (await validAdminSession(req.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(errorBody(await currentLocale(), 'unauthorized'), { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/admin/sign-in';
  url.search = '';
  url.searchParams.set('return_to', safeReturnTo(pathname + search));
  return NextResponse.redirect(url);
}

/** Only same-app relative paths may be used as the post-unlock destination. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\'))
    return '/brief';
  if (next.startsWith('/unlock')) return '/brief';
  return next;
}

/**
 * PIN gate for every page and API route. Locked: pages redirect to /unlock?next=…, API answers
 * 401 `locked`.
 */
export async function gate(req: NextRequest): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl;
  if (isAdminPath(pathname)) return adminGate(req);
  if (isPublicPath(pathname)) return NextResponse.next();

  const unlocked = await validUnlock(req.cookies.get(DEVICE_COOKIE)?.value);
  if (!unlocked) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(errorBody(await currentLocale(), 'locked'), { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = '/unlock';
    url.search = '';
    url.searchParams.set('next', safeNext(pathname + search));
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}
