'use client';

export type FieldErrors = Record<string, 'required' | 'invalid'>;

export interface ApiFailure {
  status: number;
  code: string;
  message: string;
  fields: FieldErrors;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiFailure };

/** JSON fetch against the app API with the error envelope unpacked. */
export async function api<T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/unlock?next=${encodeURIComponent(window.location.pathname)}`);
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    const e = (data as { error?: Partial<ApiFailure> } | null)?.error ?? {};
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
