'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, type FieldErrors } from '@/client/api';
import { Button } from '@/client/components/Button';
import { Field, Segmented, TextArea, TextInput } from '@/client/components/Field';
import type { SettingsView } from '@/server/services/setup';

/** Every setup field, alert channel with fallback notice and nightly estimate (FR-035). */
export function BusinessSettings({
  settings,
  timeZones,
}: {
  settings: SettingsView;
  timeZones: string[];
}) {
  const t = useTranslations('settings');
  const ts = useTranslations('setup');
  const tc = useTranslations('channel');
  const te = useTranslations('errors');
  const router = useRouter();
  const [v, setV] = useState({
    business_name: settings.business_name,
    time_zone: settings.time_zone,
    brief_time: settings.brief_time,
    alert_channel: settings.alert_channel,
    alert_email: settings.alert_email ?? '',
    whatsapp: settings.whatsapp ?? '',
    contact_person: settings.contact_person,
    delivery_address: settings.delivery_address,
    nightly_estimate: settings.nightly_estimate,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const set =
    <K extends keyof typeof v>(k: K) =>
    (value: (typeof v)[K]) => {
      setV((p) => ({ ...p, [k]: value }));
      setStatus('idle');
    };

  async function save() {
    setStatus('saving');
    const res = await api('PATCH', '/api/settings', {
      ...v,
      alert_email: v.alert_email || null,
      whatsapp: v.whatsapp || null,
    });
    if (res.ok) {
      setErrors({});
      setStatus('saved');
      router.refresh();
    } else {
      setErrors(res.error.fields);
      setStatus('failed');
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label={ts('businessName')} error={errors.business_name}>
        {(p) => (
          <TextInput
            {...p}
            value={v.business_name}
            onChange={(e) => set('business_name')(e.target.value)}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={ts('timeZone')} error={errors.time_zone} kind="timeZone">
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
        <Field label={ts('briefTime')} error={errors.brief_time} kind="time">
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

      <h3 className="mt-4 font-display text-lg">{t('alerts.heading')}</h3>
      <Segmented
        label={ts('howToReach')}
        value={v.alert_channel}
        onChange={set('alert_channel')}
        options={[
          { value: 'email', label: tc('email') },
          { value: 'whatsapp', label: tc('whatsapp') },
        ]}
      />
      {settings.alert_fallback && v.alert_channel === 'whatsapp' ? (
        <p
          role="note"
          className="mt-2 rounded-sm border border-accent px-3 py-2 text-sm text-accent-ink"
        >
          {settings.alert_fallback === 'email'
            ? t('alerts.fallbackEmail')
            : t('alerts.fallbackPush')}
        </p>
      ) : null}
      <Field label={ts('alertEmail')} error={errors.alert_email} kind="email">
        {(p) => (
          <TextInput
            {...p}
            type="email"
            inputMode="email"
            value={v.alert_email}
            onChange={(e) => set('alert_email')(e.target.value)}
          />
        )}
      </Field>
      <Field label={ts('whatsapp')} hint={ts('whatsappHint')} error={errors.whatsapp} kind="phone">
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

      <h3 className="mt-4 font-display text-lg">{t('supplierOrders.heading')}</h3>
      <Field label={ts('contactPerson')} error={errors.contact_person}>
        {(p) => (
          <TextInput
            {...p}
            value={v.contact_person}
            onChange={(e) => set('contact_person')(e.target.value)}
          />
        )}
      </Field>
      <Field label={ts('deliveryAddress')} error={errors.delivery_address}>
        {(p) => (
          <TextArea
            {...p}
            value={v.delivery_address}
            onChange={(e) => set('delivery_address')(e.target.value)}
          />
        )}
      </Field>

      <h3 className="mt-4 font-display text-lg">{t('nightly.heading')}</h3>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-accent)]"
          checked={v.nightly_estimate}
          onChange={(e) => set('nightly_estimate')(e.target.checked)}
        />
        <span>{t('nightly.label')}</span>
      </label>
      <p className="text-sm text-ink-muted">{t('nightly.hint')}</p>

      <Button type="submit" variant="primary" block className="mt-4" disabled={status === 'saving'}>
        {t('business.save')}
      </Button>
      <p role="status" className="mt-1 min-h-5 text-sm">
        {status === 'saved' ? <span className="text-ok">{t('business.saved')}</span> : null}
        {status === 'failed' ? (
          <span className="text-danger">
            {Object.keys(errors).length ? te('validation') : te('network')}
          </span>
        ) : null}
      </p>
    </form>
  );
}
