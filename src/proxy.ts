import { NextResponse, type NextRequest } from 'next/server';
import { gate } from '@/server/access/gate';

/**
 * PIN gate (T030). Next.js 16 renamed `middleware.ts` to `proxy.ts`; it runs on the Node.js
 * runtime, so it can check the device unlock against Postgres.
 */
export async function proxy(req: NextRequest) {
  const res = await gate(req);
  const { pathname } = req.nextUrl;
  // Mark admin requests so the language comes from the admin's own choice (the pantry_locale
  // cookie), not from a customer business this browser happens to be unlocked for.
  if (
    (pathname === '/admin' || pathname.startsWith('/admin/')) &&
    res.headers.has('x-middleware-next')
  ) {
    const headers = new Headers(req.headers);
    headers.set('x-pantry-area', 'admin');
    return NextResponse.next({ request: { headers } });
  }
  return res;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|serwist/|manifest.webmanifest).*)',
  ],
};
