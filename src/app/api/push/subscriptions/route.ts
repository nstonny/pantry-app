import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db/client';
import { pushSubscription } from '@/server/db/schema';
import { parseJson, route } from '@/server/http';
import { vapidPublicKey } from '@/server/push';
import { currentBusinessId } from '@/server/tenant';

const Body = z.object({
  endpoint: z.url().startsWith('https://'),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

/** The VAPID public key the browser needs to subscribe; null when push is not configured. */
export const GET = route(async () => NextResponse.json({ public_key: vapidPublicKey() }));

export const POST = route(async (req) => {
  const body = await parseJson(req, Body);
  await db()
    .insert(pushSubscription)
    .values({
      businessId: await currentBusinessId(),
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: req.headers.get('user-agent'),
    })
    .onConflictDoUpdate({
      target: pushSubscription.endpoint,
      set: {
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        userAgent: req.headers.get('user-agent'),
      },
    });
  return NextResponse.json({ ok: true }, { status: 201 });
});
