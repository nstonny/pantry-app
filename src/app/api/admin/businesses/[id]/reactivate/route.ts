import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import { reactivateBusiness } from '@/server/admin/businesses';

export const POST = adminRoute<{ id: string }>(async (_req, { params }, admin) => {
  const b = await reactivateBusiness((await params).id);
  await audit(admin, b, 'business.reactivate');
  return NextResponse.json({ active: true });
});
