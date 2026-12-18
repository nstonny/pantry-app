import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { updateBusiness } from '@/server/business';
import { setupTestDatabase } from './setup';

setupTestDatabase();

describe('web app manifest', () => {
  it('follows the business language', async () => {
    const de = await manifest();
    expect(de).toMatchObject({
      lang: 'de',
      name: 'Pantry',
      start_url: '/brief',
      display: 'standalone',
    });
    expect(de.description).toContain('Bestand');
    await updateBusiness({ locale: 'en' });
    const en = await manifest();
    expect(en.lang).toBe('en');
    expect(en.description).toContain('Count stock');
  });
});
