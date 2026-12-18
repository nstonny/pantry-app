'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, type FieldErrors } from '@/client/api';
import { Button } from '@/client/components/Button';
import { Field, Segmented, TextInput } from '@/client/components/Field';
import type { SupplierView } from '@/server/services/suppliers';

export function SupplierForm({ supplier }: { supplier?: SupplierView }) {
  const t = useTranslations('suppliers');
  const tc = useTranslations('channel');
  const tl = useTranslations('language');
  const tCommon = useTranslations('common');
  const te = useTranslations('errors');
  const ts = useTranslations('setup');
  const router = useRouter();
  const [v, setV] = useState({
    name: supplier?.name ?? '',
    lead_days: supplier?.lead_days == null ? '' : String(supplier.lead_days),
    cutoff: supplier?.cutoff ?? '',
    usual_delivery: supplier?.usual_delivery ?? '',
    channel: supplier?.channel ?? ('email' as 'email' | 'whatsapp'),
    language: supplier?.language ?? ('de' as 'de' | 'en'),
    email: supplier?.email ?? '',
    whatsapp: supplier?.whatsapp ?? '',
    business_whatsapp: '',
  });
  const [askBusinessWhatsapp, setAskBusinessWhatsapp] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const set =
    <K extends keyof typeof v>(k: K) =>
    (value: (typeof v)[K]) =>
      setV((p) => ({ ...p, [k]: value }));

  async function save() {
    setBusy(true);
    setFailed(false);
    const leadDays = Number.parseInt(v.lead_days, 10);
    const body = {
      name: v.name,
      lead_days: Number.isFinite(leadDays) && leadDays >= 0 ? leadDays : null,
      cutoff: v.cutoff,
      usual_delivery: v.usual_delivery,
      channel: v.channel,
      language: v.language,
      email: v.email || null,
      whatsapp: v.whatsapp || null,
      ...(askBusinessWhatsapp ? { business_whatsapp: v.business_whatsapp || null } : {}),
    };
    const res = supplier
      ? await api<SupplierView>('PATCH', `/api/suppliers/${supplier.id}`, body)
      : await api<SupplierView>('POST', '/api/suppliers', body);
    setBusy(false);
    if (res.ok) {
      router.push(`/suppliers/${res.data.id}`);
      router.refresh();
      return;
    }
    if (res.error.status === 422) {
      setErrors(res.error.fields);
      if (res.error.fields.business_whatsapp) setAskBusinessWhatsapp(true);
    } else setFailed(true);
  }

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
      <Field label={t('channel')}>
        {(p) => (
          <Segmented
            id={p.id}
            label={t('channel')}
            value={v.channel}
            onChange={set('channel')}
            options={[
              { value: 'email', label: tc('email') },
              { value: 'whatsapp', label: tc('whatsapp') },
            ]}
          />
        )}
      </Field>
      {v.channel === 'email' ? (
        <Field label={t('email')} error={errors.email} kind="email">
          {(p) => (
            <TextInput
              {...p}
              type="email"
              inputMode="email"
              value={v.email}
              onChange={(e) => set('email')(e.target.value)}
            />
          )}
        </Field>
      ) : (
        <Field label={t('whatsapp')} hint={ts('whatsappHint')} error={errors.whatsapp} kind="phone">
          {(p) => (
            <TextInput
              {...p}
              type="tel"
              inputMode="tel"
              placeholder="+49"
              value={v.whatsapp}
              onChange={(e) => set('whatsapp')(e.target.value)}
            />
          )}
        </Field>
      )}
      {askBusinessWhatsapp ? (
        <div className="my-2 rounded-sm border border-accent p-3">
          <p className="text-sm">{ts('needBusinessWhatsapp')}</p>
          <Field
            label={t('businessWhatsapp')}
            hint={ts('whatsappHint')}
            error={errors.business_whatsapp}
            kind="phone"
          >
            {(p) => (
              <TextInput
                {...p}
                type="tel"
                inputMode="tel"
                placeholder="+49"
                value={v.business_whatsapp}
                onChange={(e) => set('business_whatsapp')(e.target.value)}
              />
            )}
          </Field>
        </div>
      ) : null}
      <Field label={t('orderLanguage')} hint={t('orderLanguageHint')}>
        {(p) => (
          <Segmented
            id={p.id}
            label={t('orderLanguage')}
            value={v.language}
            onChange={set('language')}
            options={[
              { value: 'de', label: tl('de') },
              { value: 'en', label: tl('en') },
            ]}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('leadDays')} kind="number">
          {(p) => (
            <TextInput
              {...p}
              inputMode="numeric"
              value={v.lead_days}
              onChange={(e) => set('lead_days')(e.target.value.replace(/\D/g, ''))}
            />
          )}
        </Field>
        <Field label={t('cutoff')} hint={t('cutoffHint')}>
          {(p) => (
            <TextInput {...p} value={v.cutoff} onChange={(e) => set('cutoff')(e.target.value)} />
          )}
        </Field>
      </div>
      <Field label={t('usualDelivery')} hint={t('usualDeliveryHint')}>
        {(p) => (
          <TextInput
            {...p}
            value={v.usual_delivery}
            onChange={(e) => set('usual_delivery')(e.target.value)}
          />
        )}
      </Field>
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
