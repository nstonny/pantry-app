'use client';

import type { ApiResult, FieldErrors } from '@/client/api';

/** JSON fetch against /api/admin/*: always sends the CSRF header; a 401 returns to sign-in. */
export async function adminApi<T>(
  method: string,
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'pantry-admin',
        ...(body === undefined || body instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
    if (res.status === 401 && !url.endsWith('/sign-in')) {
      const here = window.location.pathname + window.location.search;
      window.location.assign(`/admin/sign-in?return_to=${encodeURIComponent(here)}`);
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    const e =
      (
        data as {
          error?: {
            code?: string;
            message?: string;
            fields?: FieldErrors;
            [k: string]: unknown;
          };
        } | null
      )?.error ?? {};
    return {
      ok: false,
      error: {
        status: res.status,
        code: e.code ?? 'unknown',
        message: e.message ?? '',
        fields: e.fields ?? {},
      },
    };
  } catch {
    return { ok: false, error: { status: 0, code: 'network', message: '', fields: {} } };
  }
}
