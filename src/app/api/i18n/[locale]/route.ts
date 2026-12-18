import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isLocale } from '@/i18n/config';
import { ApiError, route } from '@/server/http';
import { catalogues } from '@/server/messages/translator';

const versions = Object.fromEntries(
  Object.entries(catalogues).map(([locale, messages]) => [
    locale,
    createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 16),
  ]),
) as Record<keyof typeof catalogues, string>;

export const GET = route<{ locale: string }>(
  async (req, { params }) => {
    const { locale } = await params;
    if (!isLocale(locale)) throw new ApiError(404, 'not_found');
    const etag = `"${versions[locale]}"`;
    const headers = {
      ETag: etag,
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
      'X-Catalogue-Version': versions[locale],
    };
    if (req.headers.get('if-none-match') === etag)
      return new NextResponse(null, { status: 304, headers });
    return NextResponse.json(catalogues[locale], { headers });
  },
  { public: true },
);
