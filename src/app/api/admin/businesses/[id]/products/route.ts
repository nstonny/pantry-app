import { NextResponse } from 'next/server';
import { adminRoute, audit } from '@/server/admin/auth';
import { getBusinessDetail } from '@/server/admin/businesses';
import {
  importErrorToApi,
  MAX_BYTES,
  previewImport,
  runImport,
  type Kind,
} from '@/server/admin/product-import';
import { ApiError } from '@/server/http';

/**
 * POST multipart: file, kind (create|update), mode (preview|import), valid_only (true|false).
 * Always targets the one business in the URL. Preview writes nothing.
 */
export const POST = adminRoute<{ id: string }>(async (req, { params }, admin) => {
  const { id } = await params;
  const detail = await getBusinessDetail(id);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(422, 'validation', {}, { file: 'required' });
  }
  const file = form.get('file');
  const kind = form.get('kind');
  const mode = form.get('mode');
  if (!(file instanceof File)) throw new ApiError(422, 'validation', {}, { file: 'required' });
  if (kind !== 'create' && kind !== 'update')
    throw new ApiError(422, 'validation', {}, { kind: 'invalid' });
  if (file.size > MAX_BYTES) throw importErrorToApi('file_too_large');
  const bytes = Buffer.from(await file.arrayBuffer());

  if (mode === 'import') {
    const result = await runImport(
      id,
      kind as Kind,
      file.name,
      bytes,
      form.get('valid_only') === 'true',
    );
    if (!result.ok) throw importErrorToApi(result.code, result.column);
    if (result.imported) {
      await audit(admin, { id, name: detail.business_name }, 'products.import', {
        kind,
        file: file.name,
        created: result.created,
        updated: result.updated,
        rejected: result.rejected,
      });
    }
    return NextResponse.json(result);
  }
  const preview = await previewImport(id, kind as Kind, file.name, bytes);
  if (!preview.ok) throw importErrorToApi(preview.code, preview.column);
  return NextResponse.json(preview);
});
