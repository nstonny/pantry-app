import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { editLine, EditLineInput } from '@/server/services/orders';

export const PATCH = route<{ id: string; lineId: string }>(async (req, { params }) => {
  const { id, lineId } = await params;
  return NextResponse.json(await editLine(id, lineId, await parseJson(req, EditLineInput)));
});
