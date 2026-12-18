import { NextResponse } from 'next/server';
import { parseJson, route } from '@/server/http';
import {
  createProduct,
  listProducts,
  ProductInput,
  type StockFilter,
} from '@/server/services/products';

const filters: StockFilter[] = ['all', 'at_minimum', 'above'];

export const GET = route(async (req) => {
  const raw = req.nextUrl.searchParams.get('filter') ?? 'all';
  const filter = (filters as string[]).includes(raw) ? (raw as StockFilter) : 'all';
  return NextResponse.json(await listProducts(filter));
});

export const POST = route(async (req) => {
  const { product, warnings } = await createProduct(await parseJson(req, ProductInput));
  return NextResponse.json({ ...product, warnings }, { status: 201 });
});
