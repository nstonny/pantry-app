import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import { deactivateBusiness } from '@/server/admin/businesses';

export const POST = adminRoute<{ id: string }>(async (_req, { params }, admin) => {
  const b = await deactivateBusiness((await params).id);
  await audit(admin, b, 'business.deactivate');
  return NextResponse.json({ active: false });
});
