import { NextResponse } from 'next/server';
import type { OrderStatus } from '@/domain/reorder';
import { route } from '@/server/http';
import { listOrders } from '@/server/services/orders';

const statuses: OrderStatus[] = ['draft', 'sent', 'partially_received', 'received'];

export const GET = route(async (req) => {
  const raw = req.nextUrl.searchParams.get('status');
  const status = raw && (statuses as string[]).includes(raw) ? (raw as OrderStatus) : undefined;
  return NextResponse.json(await listOrders(status));
});
