import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requesterFrom } from '@/server/access/service';
import { adminRoute, setAdminCookie, signIn } from '@/server/admin/auth';
import { ApiError, parseJson } from '@/server/http';

const Body = z.object({
  username: z.string().min(1).max(200),
  password: z.string().min(1).max(500),
});

/** Identical answer for an unknown user and a wrong password; both count toward the lockout. */
export const POST = adminRoute(
  async (req) => {
    const { username, password } = await parseJson(req, Body);
    const result = await signIn(username, password, requesterFrom(req).ip);
    if (result.kind === 'locked') {
      throw new ApiError(
        429,
        'too_many_attempts',
        { minutes: Math.max(1, Math.ceil(result.retryAfter / 60)) },
        undefined,
        {
          retry_after: result.retryAfter,
        },
      );
    }
    if (result.kind === 'wrong') throw new ApiError(401, 'wrong_credentials');
    const res = NextResponse.json({ username: result.admin.username });
    setAdminCookie(res, result.token);
    return res;
  },
  { public: true },
);
