import { NextResponse } from 'next/server';
import { adminRoute } from '@/server/admin/auth';
import { templateFile } from '@/server/admin/product-import';
import { ApiError } from '@/server/http';

/** GET /api/admin/products/template?kind=create|update&format=xlsx|csv */
export const GET = adminRoute(async (req) => {
  const kind = req.nextUrl.searchParams.get('kind');
  const format = req.nextUrl.searchParams.get('format');
  if ((kind !== 'create' && kind !== 'update') || (format !== 'xlsx' && format !== 'csv'))
    throw new ApiError(422, 'validation', {}, { kind: 'invalid' });
  const file = templateFile(kind, format);
  return new NextResponse(new Uint8Array(file.body), {
    headers: {
      'Content-Type': file.type,
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'Cache-Control': 'no-store',
    },
  });
});
