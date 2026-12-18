import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { getOrderDetail } from '@/server/services/send';

export const GET = route<{ id: string }>(async (_req, { params }) =>
  NextResponse.json(await getOrderDetail((await params).id)),
);
