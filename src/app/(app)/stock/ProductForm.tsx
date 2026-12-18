'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, type FieldErrors } from '@/client/api';
import { Button } from '@/client/components/Button';
import { Field, TextInput } from '@/client/components/Field';
import type { Locale } from '@/i18n/config';
import { formatQuantity, parseQuantity } from '@/i18n/format';
import type { ProductView } from '@/server/services/products';

interface Props {
  locale: Locale;
  suppliers: { id: string; name: string }[];
  product?: ProductView;
  defaultSupplierId?: string;
}

type NumKey = 'on_hand' | 'daily_use' | 'min_stock' | 'max_order' | 'step';

export function ProductForm({ locale, suppliers, product, defaultSupplierId }: Props) {
  const t = useTranslations('product');
  const tCommon = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const show = (v: string | undefined, fallback = '') =>
    v === undefined ? fallback : formatQuantity(locale, v);
  const [v, setV] = useState({
    name: product?.name ?? '',
    unit: product?.unit ?? '',
    supplier_id:
      product?.supplier_id ?? defaultSupplierId ?? (suppliers.length === 1 ? suppliers[0]!.id : ''),
    on_hand: show(product?.on_hand, ''),
    daily_use: show(product?.daily_use),
    min_stock: show(product?.min_stock),
    max_order: show(product?.max_order),
    step: show(product?.step, '1'),
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [warning, setWarning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (value: string) => setV((p) => ({ ...p, [k]: value }));

  async function save() {
    const numbers = {} as Record<NumKey, string>;
    const local: FieldErrors = {};
    for (const key of ['on_hand', 'daily_use', 'min_stock', 'max_order', 'step'] as NumKey[]) {
      const raw = v[key].trim();
      if (raw === '' && key === 'on_hand') {
        numbers[key] = '0';
        continue;
      }
      const parsed = raw === '' ? '' : parseQuantity(raw);
      if (parsed === null) local[key] = 'invalid';
      numbers[key] = parsed ?? raw;
    }
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setBusy(true);
    setFailed(false);
    const body = { name: v.name, unit: v.unit, supplier_id: v.supplier_id, ...numbers };
    const res = product
      ? await api<ProductView & { warnings: string[] }>(
          'PATCH',
          `/api/products/${product.id}`,
          body,
        )
      : await api<ProductView & { warnings: string[] }>('POST', '/api/products', body);
    setBusy(false);
    if (res.ok) {
      if (res.data.warnings.includes('duplicate_name') && !warning) setWarning(true);
      router.push(`/stock/${res.data.id}`);
      router.refresh();
      return;
    }
    if (res.error.status === 422) setErrors(res.error.fields);
    else setFailed(true);
  }

  const numberField = (key: NumKey, label: string, kind: 'number' | 'positive', hint?: string) => (
    <Field label={label} hint={hint} error={errors[key]} kind={kind}>
      {(p) => (
        <TextInput
          {...p}
          inputMode="decimal"
          value={v[key]}
          onChange={(e) => set(key)(e.target.value)}
        />
      )}
    </Field>
  );

  return (
    <form
      noValidate
      className="px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label={t('name')} error={errors.name}>
        {(p) => <TextInput {...p} value={v.name} onChange={(e) => set('name')(e.target.value)} />}
      </Field>
      {warning ? (
        <p role="status" className="text-sm text-accent-ink">
          {t('duplicateWarning')}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('unit')} hint={t('unitHint')} error={errors.unit}>
          {(p) => <TextInput {...p} value={v.unit} onChange={(e) => set('unit')(e.target.value)} />}
        </Field>
        {numberField('on_hand', t('onHand'), 'number')}
      </div>
      <Field label={t('supplier')} error={errors.supplier_id}>
        {(p) => (
          <select
            {...p}
            value={v.supplier_id}
            onChange={(e) => set('supplier_id')(e.target.value)}
            className="min-h-11 w-full rounded-sm border border-control bg-surface px-2"
          >
            <option value="">{t('chooseSupplier')}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset className="mt-3 border-t border-rule pt-3">
        <legend className="pr-2 font-display text-xl">{t('threeNumbers')}</legend>
        <p className="mb-1 text-sm text-ink-muted">{t('threeNumbersHint')}</p>
        <div className="grid grid-cols-3 gap-3">
          {numberField('daily_use', t('dailyUse'), 'positive')}
          {numberField('min_stock', t('minStock'), 'number')}
          {numberField('max_order', t('maxOrder'), 'positive')}
        </div>
        <div className="w-1/3">{numberField('step', t('step'), 'positive')}</div>
      </fieldset>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          {te('network')}
        </p>
      ) : null}
      <Button type="submit" variant="primary" block className="mt-4" disabled={busy}>
        {busy ? tCommon('saving') : tCommon('save')}
      </Button>
    </form>
  );
}
