import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  changePin,
  DEVICE_COOKIE,
  requesterFrom,
  setDeviceIdCookie,
} from '@/server/access/service';
import { lockoutMinutes } from '@/server/access/policy';
import { ApiError, parseJson, route } from '@/server/http';

const Body = z.object({
  current_pin: z.string().min(1),
  new_pin: z.string().regex(/^[0-9]{6}$/),
});

export const PUT = route(async (req) => {
  const body = await parseJson(req, Body);
  const requester = requesterFrom(req);
  const result = await changePin(
    body.current_pin,
    body.new_pin,
    req.cookies.get(DEVICE_COOKIE)?.value,
    requester,
  );
  if (result.kind === 'wrong') {
    throw new ApiError(401, 'wrong_pin', {}, undefined, { attempts_left: result.attemptsLeft });
  }
  if (result.kind === 'taken') throw new ApiError(409, 'pin_taken');
  if (result.kind === 'locked') {
    throw new ApiError(
      429,
      'too_many_attempts',
      { minutes: lockoutMinutes(result.retryAfter) },
      undefined,
      {
        retry_after: result.retryAfter,
      },
    );
  }
  const res = new NextResponse(null, { status: 204 });
  if (requester.newDeviceId) setDeviceIdCookie(res, requester.deviceId);
  return res;
});
