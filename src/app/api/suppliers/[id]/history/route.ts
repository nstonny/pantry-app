import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { supplierHistory } from '@/server/services/orders';

export const GET = route<{ id: string }>(async (_req, { params }) =>
  NextResponse.json(await supplierHistory((await params).id)),
);
