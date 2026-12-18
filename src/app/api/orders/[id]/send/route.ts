import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { sendOrder } from '@/server/services/send';

export const POST = route<{ id: string }>(async (req, { params }) => {
  const raw = req.nextUrl.searchParams.get('channel_override');
  const override = raw === 'email' || raw === 'whatsapp' ? raw : null;
  return NextResponse.json(
    await sendOrder((await params).id, req.headers.get('idempotency-key'), override),
  );
});
