import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import { deleteProduct, getProduct, ProductInput, updateProduct } from '@/server/services/products';

export const GET = route<{ id: string }>(async (_req, { params }) =>
  NextResponse.json(await getProduct((await params).id)),
);

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const { product, warnings } = await updateProduct(
    (await params).id,
    await parseJson(req, ProductInput),
  );
  return NextResponse.json({ ...product, warnings });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  await deleteProduct((await params).id);
  return new NextResponse(null, { status: 204 });
});
