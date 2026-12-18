import { NextResponse } from 'next/server';
import { z } from 'zod';
import { env } from '@/server/env';
import { ApiError, route } from '@/server/http';
import { applyDeliveryStatus, type DeliveryStatus } from '@/server/services/delivery';
import { verifyHmac } from '@/server/webhooks';

/**
 * Email delivery events (T083), public but signed: HMAC-SHA256 of the raw body with
 * EMAIL_WEBHOOK_SECRET, hex, in X-Pantry-Signature. A small adapter at the provider (Postmark,
 * Resend, …) maps its events to this shape.
 */
const Event = z.object({
  message_id: z.string().min(1),
  event: z.enum(['delivered', 'bounced', 'failed', 'complained', 'deferred']),
  error: z.string().optional(),
});

const map: Record<z.infer<typeof Event>['event'], DeliveryStatus> = {
  delivered: 'delivered',
  bounced: 'failed',
  failed: 'failed',
  complained: 'failed',
  deferred: 'queued',
};

export const POST = route(
  async (req) => {
    const raw = await req.text();
    if (!verifyHmac(env().EMAIL_WEBHOOK_SECRET, raw, req.headers.get('x-pantry-signature'))) {
      throw new ApiError(401, 'bad_signature');
    }
    let parsed: z.infer<typeof Event>;
    try {
      parsed = Event.parse(JSON.parse(raw));
    } catch {
      throw new ApiError(400, 'bad_json');
    }
    await applyDeliveryStatus({ providerMessageId: parsed.message_id }, map[parsed.event], {
      error: parsed.error ?? null,
    });
    return new NextResponse(null, { status: 204 });
  },
  { public: true },
);
