import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import {
  deleteBusiness,
  DeleteInput,
  getBusinessDetail,
  updateBusinessDetails,
} from '@/server/admin/businesses';
import { parseJson } from '@/server/http';
import { SettingsInput } from '@/server/services/setup';

type P = { id: string };

export const GET = adminRoute<P>(async (_req, { params }) =>
  NextResponse.json(await getBusinessDetail((await params).id)),
);

export const PATCH = adminRoute<P>(async (req, { params }, admin) => {
  const { id } = await params;
  const input = await parseJson(req, SettingsInput);
  await updateBusinessDetails(id, input);
  const detail = await getBusinessDetail(id);
  await audit(admin, { id, name: detail.business_name }, 'business.update', {
    fields: Object.keys(input),
  });
  return NextResponse.json(detail);
});

/** Permanent delete; the business name must be sent as confirmation. */
export const DELETE = adminRoute<P>(async (req, { params }, admin) => {
  const { id } = await params;
  const { confirm_name } = await parseJson(req, DeleteInput);
  const b = await deleteBusiness(id, confirm_name);
  await audit(admin, b, 'business.delete');
  return new NextResponse(null, { status: 204 });
});
