import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { archiveSupplier } from '@/server/services/suppliers';

export const POST = route<{ id: string }>(async (_req, { params }) =>
  NextResponse.json(await archiveSupplier((await params).id)),
);
