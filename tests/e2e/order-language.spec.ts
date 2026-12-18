import { expect, resetInstallation, test, TEST_PIN } from './fixtures/locale';
import { clearMail, listMail, mailText } from './fixtures/mailpit';

test.skip(({ appLocale }) => appLocale !== 'de', 'checks a German app with an English supplier');

test('German app, English supplier: German screen, English preview and English email', async ({
  page,
}) => {
  await resetInstallation({ wipeData: true });
  await clearMail();
  await page.request.post('/api/unlock', { data: { pin: TEST_PIN } });
  await page.request.patch('/api/settings', { data: { locale: 'de' } });
  const s = await (
    await page.request.post('/api/suppliers', {
      data: {
        name: 'London Tea',
        channel: 'email',
        email: 'orders@tea.example',
        language: 'en',
        usual_delivery: 'Friday',
      },
    })
  ).json();
  await page.request.post('/api/products', {
    data: {
      name: 'Earl Grey',
      unit: 'kg',
      supplier_id: s.id,
      on_hand: '1',
      daily_use: '0.5',
      min_stock: '2',
      max_order: '1.5',
    },
  });
  const [draft] = await (await page.request.get('/api/orders?status=draft')).json();

  await page.goto(`/orders/${draft.id}`);
  await expect(page.getByText('Bestellsprache: Englisch')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Per E-Mail senden' })).toBeVisible();
  const preview = page.getByTestId('message-preview');
  await expect(preview).toContainText('Hi London Tea, order from Café Linde for delivery Friday:');
  await expect(preview).toContainText('• Earl Grey – 1.5 kg');

  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Per E-Mail senden' }).click();
  await expect.poll(async () => (await listMail()).length).toBe(1);
  const mail = await mailText((await listMail())[0]!.ID);
  expect(mail.Subject).toMatch(/^Order from Café Linde – \d{2}\/\d{2}\/\d{4}$/);
  expect(mail.Text).toContain('• Earl Grey – 1.5 kg');

  // Switching the supplier to German changes the next preview.
  await page.request.patch(`/api/suppliers/${s.id}`, { data: { language: 'de' } });
  await page.request.post(`/api/products`, {
    data: {
      name: 'Assam',
      unit: 'kg',
      supplier_id: s.id,
      on_hand: '0',
      daily_use: '0.5',
      min_stock: '2',
      max_order: '1.5',
    },
  });
  const [next] = await (await page.request.get('/api/orders?status=draft')).json();
  await page.goto(`/orders/${next.id}`);
  await expect(page.getByTestId('message-preview')).toContainText(
    'Hallo London Tea, Bestellung von Café Linde zur Lieferung Friday:',
  );
  await expect(page.getByTestId('message-preview')).toContainText('• Assam – 1,5 kg');
});
