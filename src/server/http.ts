import { NextResponse, type NextRequest } from 'next/server';
import { z, type ZodType } from 'zod';
import { resolveLocale } from '@/i18n/resolve';
import type { Locale } from '@/i18n/config';
import { getBusiness } from './business';
import { getTranslator } from './messages/translator';

/**
 * Error envelope: { error: { code, message, fields? } }. `code` is a stable machine key;
 * `message` is rendered from the catalogue (errors.<code>) in the business locale.
 */

export type FieldCode = 'required' | 'invalid';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly params: Record<string, string | number> = {},
    public readonly fields?: Record<string, FieldCode>,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export async function currentLocale(): Promise<Locale> {
  try {
    return resolveLocale({ businessLocale: (await getBusiness()).locale });
  } catch {
    return resolveLocale({ businessLocale: undefined });
  }
}

export function errorBody(
  locale: Locale,
  code: string,
  params: Record<string, string | number> = {},
  fields?: Record<string, FieldCode>,
  extra: Record<string, unknown> = {},
) {
  const t = getTranslator(locale);
  const key = `errors.${code}`;
  const message = t.has(key as never) ? t(key as never, params as never) : t('errors.unknown');
  return { error: { code, message, ...(fields ? { fields } : {}), ...extra } };
}

export async function errorResponse(err: ApiError): Promise<NextResponse> {
  const locale = await currentLocale();
  return NextResponse.json(errorBody(locale, err.code, err.params, err.fields, err.extra), {
    status: err.status,
  });
}

/** Maps Zod issues to field codes: a missing/empty value is `required`, anything else `invalid`. */
export function zodFields(error: z.ZodError): Record<string, FieldCode> {
  const fields: Record<string, FieldCode> = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.') || '_';
    if (fields[path]) continue;
    const missing =
      (issue.code === 'invalid_type' && /received undefined|received null/i.test(issue.message)) ||
      (issue.code === 'too_small' &&
        'origin' in issue &&
        issue.origin === 'string' &&
        issue.minimum === 1);
    fields[path] = missing ? 'required' : 'invalid';
  }
  return fields;
}

export function validationError(fields: Record<string, FieldCode>): ApiError {
  return new ApiError(422, 'validation', {}, fields);
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, 'bad_json');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw validationError(zodFields(parsed.error));
  return parsed.data;
}

type Ctx<P> = { params: Promise<P> };
type Handler<P> = (req: NextRequest, ctx: Ctx<P>) => Promise<Response>;

export interface RouteOptions {
  /** Public routes skip the unlock check (PIN screen, catalogue, signed webhooks). */
  public?: boolean;
}

/**
 * Wraps a route handler: checks the device unlock (defence in depth behind the proxy gate) and
 * turns ApiError into the error envelope.
 */
export function route<P = Record<string, never>>(handler: Handler<P>, options: RouteOptions = {}) {
  return async (req: NextRequest, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (!options.public) {
        const { DEVICE_COOKIE, validUnlock } = await import('./access/service');
        const unlock = await validUnlock(req.cookies.get(DEVICE_COOKIE)?.value);
        if (!unlock) throw new ApiError(401, 'locked');
        const { withBusiness } = await import('./tenant');
        return await withBusiness(unlock.businessId, () => handler(req, ctx));
      }
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err);
      console.error(err);
      return errorResponse(new ApiError(500, 'unknown'));
    }
  };
}
