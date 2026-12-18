import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { addLine, AddLineInput } from '@/server/services/orders';

export const POST = route<{ id: string }>(async (req, { params }) =>
  NextResponse.json(await addLine((await params).id, await parseJson(req, AddLineInput)), {
    status: 201,
  }),
);
