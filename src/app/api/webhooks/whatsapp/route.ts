import { NextResponse } from 'next/server';
import { mapCloudStatus } from '@/server/channels/whatsapp-cloud';
import { env } from '@/server/env';
import { ApiError, route } from '@/server/http';
import { applyDeliveryStatus } from '@/server/services/delivery';
import { verifyHmac } from '@/server/webhooks';

/** Meta webhook verification challenge (GET). */
export const GET = route(
  async (req) => {
    const p = req.nextUrl.searchParams;
    const token = env().WHATSAPP_VERIFY_TOKEN;
    if (p.get('hub.mode') === 'subscribe' && token && p.get('hub.verify_token') === token) {
      return new NextResponse(p.get('hub.challenge') ?? '', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      });
    }
    return new NextResponse(null, { status: 403 });
  },
  { public: true },
);

interface StatusEvent {
  id: string;
  status: string;
  errors?: { title?: string; message?: string }[];
}

/** Message status updates (POST), signed with X-Hub-Signature-256 (HMAC of the raw body). */
export const POST = route(
  async (req) => {
    const raw = await req.text();
    if (
      !verifyHmac(env().WHATSAPP_APP_SECRET, raw, req.headers.get('x-hub-signature-256'), 'sha256=')
    ) {
      throw new ApiError(401, 'bad_signature');
    }
    let payload: { entry?: { changes?: { value?: { statuses?: StatusEvent[] } }[] }[] };
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new ApiError(400, 'bad_json');
    }
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const s of change.value?.statuses ?? []) {
          const status = mapCloudStatus(s.status);
          if (!status) continue;
          const error =
            s.errors
              ?.map((e) => e.message ?? e.title)
              .filter(Boolean)
              .join('; ') || null;
          await applyDeliveryStatus({ providerMessageId: s.id }, status, { error });
        }
      }
    }
    return new NextResponse(null, { status: 204 });
  },
  { public: true },
);
