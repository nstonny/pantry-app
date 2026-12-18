import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  requesterFrom,
  setDeviceCookie,
  setDeviceIdCookie,
  setLocaleCookie,
  unlock,
} from '@/server/access/service';
import { ApiError, currentLocale, errorBody, parseJson, route } from '@/server/http';

const Body = z.object({ pin: z.string().regex(/^[0-9]{4,8}$/) });

export const POST = route(
  async (req) => {
    const requester = requesterFrom(req);
    let pin: string;
    try {
      ({ pin } = await parseJson(req, Body));
    } catch (err) {
      // A malformed PIN is just a wrong PIN; it still counts toward the lockout.
      if (!(err instanceof ApiError) || err.status !== 422) throw err;
      pin = '';
    }
    const result = await unlock(pin, requester);
    const locale = await currentLocale();
    let res: NextResponse;
    if (result.kind === 'ok') {
      res = new NextResponse(null, { status: 204 });
      setDeviceCookie(res, result.token);
      setLocaleCookie(res, result.locale);
    } else if (result.kind === 'deactivated') {
      res = NextResponse.json(errorBody(locale, 'account_deactivated'), { status: 403 });
    } else if (result.kind === 'wrong') {
      res = NextResponse.json(
        errorBody(locale, 'wrong_pin', {}, undefined, { attempts_left: result.attemptsLeft }),
        { status: 401 },
      );
    } else {
      const minutes = Math.max(1, Math.ceil(result.retryAfter / 60));
      res = NextResponse.json(
        errorBody(locale, 'too_many_attempts', { minutes }, undefined, {
          retry_after: result.retryAfter,
        }),
        { status: 429, headers: { 'Retry-After': String(result.retryAfter) } },
      );
    }
    if (requester.newDeviceId) setDeviceIdCookie(res, requester.deviceId);
    return res;
  },
  { public: true },
);
