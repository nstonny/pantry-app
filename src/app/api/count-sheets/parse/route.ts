import { NextResponse } from 'next/server';
import { ApiError, route, validationError } from '@/server/http';
import { parseCountSheet } from '@/server/services/count-sheet-parse';

/** The browser downsizes the photo first; this is only a ceiling for anything else. */
const MAX_BYTES = 8 * 1024 * 1024;

export const POST = route(async (req) => {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, 'bad_json');
  }
  const photo = form.get('photo');
  if (!(photo instanceof File) || photo.size === 0) throw validationError({ photo: 'required' });
  if (!photo.type.startsWith('image/')) throw validationError({ photo: 'invalid' });
  if (photo.size > MAX_BYTES) throw new ApiError(413, 'count_sheet_too_large');
  return NextResponse.json(await parseCountSheet(Buffer.from(await photo.arrayBuffer())));
});
