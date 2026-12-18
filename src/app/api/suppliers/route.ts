import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { createSupplier, listSuppliers, SupplierInput } from '@/server/services/suppliers';

export const GET = route(async () => NextResponse.json(await listSuppliers()));

export const POST = route(async (req) => {
  const body = await parseJson(req, SupplierInput);
  return NextResponse.json(await createSupplier(body), { status: 201 });
});
