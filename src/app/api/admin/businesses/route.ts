import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import {
  BusinessInput,
  createBusiness,
  getBusinessDetail,
  listBusinesses,
} from '@/server/admin/businesses';
import { parseJson } from '@/server/http';

export const GET = adminRoute(async () =>
  NextResponse.json({ businesses: await listBusinesses() }),
);

export const POST = adminRoute(async (req, _ctx, admin) => {
  const input = await parseJson(req, BusinessInput);
  const created = await createBusiness(input);
  const detail = await getBusinessDetail(created.id);
  await audit(admin, { id: created.id, name: detail.business_name }, 'business.create');
  // A generated PIN is shown once, here, and never again.
  return NextResponse.json(
    { ...detail, ...(created.pin ? { pin: created.pin } : {}) },
    { status: 201 },
  );
});
