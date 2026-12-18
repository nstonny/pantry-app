import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { createAskSession } from '@/server/services/ask';

export const POST = route(async () => {
  return NextResponse.json(await createAskSession(), { headers: { 'Cache-Control': 'no-store' } });
});
