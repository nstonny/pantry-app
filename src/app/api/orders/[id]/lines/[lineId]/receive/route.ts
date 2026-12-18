import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { receiveLine, ReceiveLineInput } from '@/server/services/receive';

export const POST = route<{ id: string; lineId: string }>(async (req, { params }) => {
  const { id, lineId } = await params;
  const { received_qty, client_mutation_id } = await parseJson(req, ReceiveLineInput);
  return NextResponse.json(await receiveLine(id, lineId, received_qty, client_mutation_id));
});
