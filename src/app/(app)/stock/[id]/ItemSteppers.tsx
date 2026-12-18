'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { api } from '@/client/api';
import { Stepper } from '@/client/components/Stepper';
import type { Locale } from '@/i18n/config';
import type { ProductView } from '@/server/services/products';

type Key = 'daily_use' | 'min_stock' | 'max_order';

/**
 * − / + on daily use, minimum and max order by the product's step (US1 AC4). Daily use and max
 * order stay above 0 (lowest value is one step); minimum can reach 0. Each change is saved.
 */
export function ItemSteppers({ locale, product }: { locale: Locale; product: ProductView }) {
  const t = useTranslations('product');
  const router = useRouter();
  const [values, setValues] = useState({
    daily_use: product.daily_use,
    min_stock: product.min_stock,
    max_order: product.max_order,
  });
  const seq = useRef(0);

  async function change(key: Key, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
    const mine = ++seq.current;
    const res = await api<ProductView>('PATCH', `/api/products/${product.id}`, { [key]: value });
    if (mine === seq.current && res.ok) router.refresh();
  }

  const rows: { key: Key; label: string; min: string }[] = [
    { key: 'daily_use', label: t('dailyUse'), min: product.step },
    { key: 'min_stock', label: t('minStock'), min: '0' },
    { key: 'max_order', label: t('maxOrder'), min: product.step },
  ];

  return (
    <ul>
      {rows.map((r) => (
        <li
          key={r.key}
          className="flex items-center justify-between gap-3 border-b border-rule py-3"
        >
          <span>{r.label}</span>
          <Stepper
            label={r.label}
            value={values[r.key]}
            step={product.step}
            min={r.min}
            locale={locale}
            unit={product.unit}
            onChange={(v) => void change(r.key, v)}
          />
        </li>
      ))}
    </ul>
  );
}
