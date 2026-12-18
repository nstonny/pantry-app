import { NextResponse } from 'next/server';
import { clearDeviceCookie, DEVICE_COOKIE, lock } from '@/server/access/service';
import { route } from '@/server/http';

export const POST = route(async (req) => {
  await lock(req.cookies.get(DEVICE_COOKIE)?.value);
  const res = new NextResponse(null, { status: 204 });
  clearDeviceCookie(res);
  return res;
});
