import { describe, expect, it } from 'vitest';
import { GET as getCatalogue } from '@/app/api/i18n/[locale]/route';
import { GET as getSettings, PATCH as patchSettings } from '@/app/api/settings/route';
import {
  completeSetup,
  noParams,
  request,
  unlockedCookie,
  setupTestDatabase,
  withParams,
} from './setup';

setupTestDatabase();

describe('GET/PATCH /settings locale', () => {
  it('starts in German on a fresh installation, whatever the browser sends', async () => {
    const cookie = await unlockedCookie();
    const res = await getSettings(
      request('GET', '/api/settings', { cookie, headers: { 'accept-language': 'en-US,en;q=0.9' } }),
      noParams,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.locale).toBe('de');
    expect(body.setup_completed).toBe(false);
  });

  it('stores the locale on the business so every client sees it', async () => {
    await completeSetup();
    const deviceA = await unlockedCookie();
    const deviceB = await unlockedCookie();
    const patched = await patchSettings(
      request('PATCH', '/api/settings', { cookie: deviceA, body: { locale: 'en' } }),
      noParams,
    );
    expect(patched.status).toBe(200);
    expect((await patched.json()).locale).toBe('en');

    const fromB = await getSettings(request('GET', '/api/settings', { cookie: deviceB }), noParams);
    expect((await fromB.json()).locale).toBe('en');

    await patchSettings(
      request('PATCH', '/api/settings', { cookie: deviceA, body: { locale: 'de' } }),
      noParams,
    );
    const again = await getSettings(request('GET', '/api/settings', { cookie: deviceB }), noParams);
    expect((await again.json()).locale).toBe('de');
  });

  it('accepts only de and en, with a localised error envelope', async () => {
    const cookie = await unlockedCookie();
    const res = await patchSettings(
      request('PATCH', '/api/settings', { cookie, body: { locale: 'fr' } }),
      noParams,
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe('validation');
    expect(body.error.fields).toEqual({ locale: 'invalid' });
    expect(body.error.message).toBe('Bitte die markierten Felder prüfen.');
  });

  it('renders error messages in the business locale', async () => {
    const cookie = await unlockedCookie();
    await patchSettings(
      request('PATCH', '/api/settings', { cookie, body: { locale: 'en' } }),
      noParams,
    );
    const res = await patchSettings(
      request('PATCH', '/api/settings', { cookie, body: { locale: 'xx' } }),
      noParams,
    );
    expect((await res.json()).error.message).toBe('Please check the marked fields.');
    await patchSettings(
      request('PATCH', '/api/settings', { cookie, body: { locale: 'de' } }),
      noParams,
    );
  });

  it('needs an unlocked device', async () => {
    const res = await getSettings(request('GET', '/api/settings'), noParams);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('locked');
  });
});

describe('GET /i18n/:locale', () => {
  it('serves each catalogue without an unlock, with cache headers and a version', async () => {
    const de = await getCatalogue(request('GET', '/api/i18n/de'), withParams({ locale: 'de' }));
    expect(de.status).toBe(200);
    expect(de.headers.get('cache-control')).toContain('max-age');
    expect(de.headers.get('x-catalogue-version')).toMatch(/^[0-9a-f]{16}$/);
    const deBody = await de.json();
    expect(deBody.unlock.title).toBe('PIN eingeben');

    const en = await getCatalogue(request('GET', '/api/i18n/en'), withParams({ locale: 'en' }));
    expect((await en.json()).unlock.title).toBe('Enter PIN');
    expect(en.headers.get('x-catalogue-version')).not.toBe(de.headers.get('x-catalogue-version'));
  });

  it('answers 304 for a matching ETag', async () => {
    const first = await getCatalogue(request('GET', '/api/i18n/de'), withParams({ locale: 'de' }));
    const etag = first.headers.get('etag')!;
    const second = await getCatalogue(
      request('GET', '/api/i18n/de', { headers: { 'if-none-match': etag } }),
      withParams({ locale: 'de' }),
    );
    expect(second.status).toBe(304);
  });

  it('404s for other locales', async () => {
    const res = await getCatalogue(request('GET', '/api/i18n/fr'), withParams({ locale: 'fr' }));
    expect(res.status).toBe(404);
  });
});
