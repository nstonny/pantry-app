import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { getSupplier, SupplierInput, updateSupplier } from '@/server/services/suppliers';

export const GET = route<{ id: string }>(async (_req, { params }) =>
  NextResponse.json(await getSupplier((await params).id)),
);

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const body = await parseJson(req, SupplierInput);
  return NextResponse.json(await updateSupplier((await params).id, body));
});
