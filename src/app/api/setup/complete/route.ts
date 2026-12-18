import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { completeSetup, SetupInput } from '@/server/services/setup';

export const POST = route(async (req) => {
  const { settings, suppliers } = await completeSetup(await parseJson(req, SetupInput));
  return NextResponse.json({ ...settings, suppliers });
});
