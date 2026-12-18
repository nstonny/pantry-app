import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { CountInput, saveCount } from '@/server/services/counts';

export const POST = route<{ id: string }>(async (req, { params }) => {
  const result = await saveCount((await params).id, await parseJson(req, CountInput));
  return NextResponse.json(result);
});
