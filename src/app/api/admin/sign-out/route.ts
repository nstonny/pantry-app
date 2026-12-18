import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, adminRoute, clearAdminCookie, signOut } from '@/server/admin/auth';

export const POST = adminRoute(async (req) => {
  await signOut(req.cookies.get(ADMIN_COOKIE)?.value);
  const res = new NextResponse(null, { status: 204 });
  clearAdminCookie(res);
  return res;
});
