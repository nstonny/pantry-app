import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import { getBusinessDetail, PinInput, setPinForBusiness } from '@/server/admin/businesses';
import { parseJson } from '@/server/http';

type P = { id: string };

/** Set or generate a PIN, or reset a forgotten one. Every device of that business is locked. */
export const PUT = adminRoute<P>(async (req, { params }, admin) => {
  const { id } = await params;
  const result = await setPinForBusiness(id, await parseJson(req, PinInput));
  const detail = await getBusinessDetail(id);
  await audit(admin, { id, name: detail.business_name }, 'business.pin_reset');
  return NextResponse.json(result);
});
