'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi } from '@/client/admin/api';
import type { FieldErrors } from '@/client/api';
import { Button } from '@/client/components/Button';
import { Field, Segmented, TextArea, TextInput } from '@/client/components/Field';

interface Initial {
  locale: 'de' | 'en';
  business_name: string;
  time_zone: string;
  brief_time: string;
  alert_channel: 'email' | 'whatsapp';
  alert_email: string | null;
  whatsapp: string | null;
  contact_person: string;
  delivery_address: string;
  nightly_estimate: boolean;
}

const BLANK: Initial = {
  locale: 'de',
  business_name: '',
  time_zone: 'Europe/Berlin',
  brief_time: '06:15',
  alert_channel: 'email',
  alert_email: '',
  whatsapp: '',
  contact_person: '',
  delivery_address: '',
  nightly_estimate: true,
};

/** Create or edit a customer's business: every detail the old setup wizard collected, plus the PIN. */
export function BusinessForm({
  mode,
  id,
  initial,
  timeZones,
}: {
  mode: 'create' | 'edit';
  id?: string;
  initial?: Initial;
  timeZones: string[];
}) {
  const t = useTranslations('admin.businesses.form');
  const ts = useTranslations('setup');
  const tc = useTranslations('channel');
  const tl = useTranslations('language');
  const router = useRouter();
  const [v, setV] = useState<Initial>(initial ?? BLANK);
  const [pin, setPin] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [shownPin, setShownPin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set =
    <K extends keyof Initial>(k: K) =>
    (value: Initial[K]) => {
      setV((p) => ({ ...p, [k]: value }));
      setMessage(null);
    };

  async function save() {
    setBusy(true);
    // Only the editable fields: the edit page seeds `v` with the whole record (id, active, ...),
    // and the API rejects unknown keys.
    const body = {
      locale: v.locale,
      business_name: v.business_name,
      time_zone: v.time_zone,
      brief_time: v.brief_time,
      alert_channel: v.alert_channel,
      alert_email: v.alert_email || null,
      whatsapp: v.whatsapp || null,
      contact_person: v.contact_person,
      delivery_address: v.delivery_address,
      nightly_estimate: v.nightly_estimate,
    };
    const res =
      mode === 'create'
        ? await adminApi<{ id: string; pin?: string }>('POST', '/api/admin/businesses', {
            ...body,
            ...(pin ? { pin } : { generate_pin: true }),
          })
        : await adminApi('PATCH', `/api/admin/businesses/${id}`, body);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.error.fields);
      setMessage({ ok: false, text: res.error.message || t('failed') });
      return;
    }
    setErrors({});
    if (mode === 'create') {
      const data = res.data as { id: string; pin?: string };
      if (data.pin) setShownPin(data.pin);
      else router.push('/admin');
    } else {
      setMessage({ ok: true, text: t('saved') });
      router.refresh();
    }
  }

  if (shownPin) {
    return (
      <div className="card mt-4 p-4" role="status">
        <p className="font-medium">{t('pinOnce')}</p>
        <p className="tabular my-3 font-mono text-3xl" data-testid="generated-pin">
          {shownPin}
        </p>
        <Button onClick={() => router.push('/admin')}>{t('done')}</Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="mt-4 max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label={ts('businessName')} required showTag error={errors.business_name}>
        {(p) => (
          <TextInput
            {...p}
            value={v.business_name}
            onChange={(e) => set('business_name')(e.target.value)}
          />
        )}
      </Field>
      <Segmented
        label={ts('language')}
        value={v.locale}
        onChange={set('locale')}
        options={[
          { value: 'de', label: tl('de') },
          { value: 'en', label: tl('en') },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label={ts('timeZone')} required showTag error={errors.time_zone} kind="timeZone">
          {(p) => (
            <select
              {...p}
              value={v.time_zone}
              onChange={(e) => set('time_zone')(e.target.value)}
              className="min-h-11 w-full rounded-sm border border-control bg-surface px-2"
            >
              {timeZones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={ts('briefTime')} required showTag error={errors.brief_time} kind="time">
          {(p) => (
            <TextInput
              {...p}
              type="time"
              value={v.brief_time}
              onChange={(e) => set('brief_time')(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Segmented
        label={ts('howToReach')}
        value={v.alert_channel}
        onChange={set('alert_channel')}
        options={[
          { value: 'email', label: tc('email') },
          { value: 'whatsapp', label: tc('whatsapp') },
        ]}
      />
      {v.alert_channel === 'email' ? (
        <Field label={ts('alertEmail')} required showTag error={errors.alert_email} kind="email">
          {(p) => (
            <TextInput
              {...p}
              type="email"
              value={v.alert_email ?? ''}
              onChange={(e) => set('alert_email')(e.target.value)}
            />
          )}
        </Field>
      ) : (
        <Field
          label={ts('whatsapp')}
          hint={ts('whatsappHint')}
          required
          showTag
          error={errors.whatsapp}
          kind="phone"
        >
          {(p) => (
            <TextInput
              {...p}
              type="tel"
              value={v.whatsapp ?? ''}
              onChange={(e) => set('whatsapp')(e.target.value)}
            />
          )}
        </Field>
      )}
      <Field label={ts('contactPerson')} required showTag error={errors.contact_person}>
        {(p) => (
          <TextInput
            {...p}
            value={v.contact_person}
            onChange={(e) => set('contact_person')(e.target.value)}
          />
        )}
      </Field>
      <Field label={ts('deliveryAddress')} required showTag error={errors.delivery_address}>
        {(p) => (
          <TextArea
            {...p}
            value={v.delivery_address}
            onChange={(e) => set('delivery_address')(e.target.value)}
          />
        )}
      </Field>
      {mode === 'create' ? (
        <Field label={t('pin')} hint={t('pinHint')} error={errors.pin}>
          {(p) => (
            <TextInput
              {...p}
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          )}
        </Field>
      ) : null}
      <Button type="submit" className="mt-3" disabled={busy}>
        {mode === 'create' ? t('create') : t('save')}
      </Button>
      {message ? (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-ok' : 'text-danger'}`}>
          {message.text}
        </p>
      ) : null}
    </form>
  );
}
