import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { receiveAll, ReceiveAllInput } from '@/server/services/receive';

export const POST = route<{ id: string }>(async (req, { params }) => {
  const { lines, client_mutation_id } = await parseJson(req, ReceiveAllInput);
  return NextResponse.json(await receiveAll((await params).id, lines ?? {}, client_mutation_id));
});
