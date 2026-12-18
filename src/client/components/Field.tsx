'use client';

import { useTranslations } from 'next-intl';
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

/** Typographic mark, not translatable text. */
const ASTERISK = '*';

export type FieldKind = 'text' | 'email' | 'phone' | 'number' | 'positive' | 'time' | 'timeZone';

export interface FieldProps {
  label: string;
  hint?: string;
  required?: boolean;
  /** Mark required fields with a red asterisk (setup page); pair with <RequiredLegend />. */
  showTag?: boolean;
  error?: 'required' | 'invalid';
  kind?: FieldKind;
  children: (props: {
    id: string;
    'aria-invalid'?: boolean;
    'aria-required'?: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}

/** Label, optional required asterisk, hint and field error from the catalogue. */
export function Field({
  label,
  hint,
  required,
  showTag,
  error,
  kind = 'text',
  children,
}: FieldProps) {
  const t = useTranslations();
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const invalidKey = {
    text: 'fields.invalid',
    email: 'fields.invalidEmail',
    phone: 'fields.invalidPhone',
    number: 'fields.invalidNumber',
    positive: 'fields.positiveNumber',
    time: 'fields.invalidTime',
    timeZone: 'fields.invalidTimeZone',
  }[kind] as 'fields.invalid';
  const describedBy =
    [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="py-2">
      <div className="mb-1">
        <label
          htmlFor={id}
          className={`text-sm font-medium ${showTag && required ? "after:ml-1 after:text-danger after:content-['*']" : ''}`}
        >
          {label}
        </label>
      </div>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
        'aria-describedby': describedBy,
      })}
      {hint ? (
        <p id={hintId} className="mt-1 text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} className="mt-1 text-sm text-danger">
          {error === 'required' ? t('fields.required') : t(invalidKey)}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`min-h-11 w-full rounded-sm border bg-surface px-3 py-2 text-base focus:border-accent aria-[invalid=true]:border-danger ${props.className ?? 'border-control'}`}
    />
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={3}
      {...props}
      className="w-full rounded-sm border border-control bg-surface px-3 py-2 text-base focus:border-accent aria-[invalid=true]:border-danger"
    />
  );
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  id?: string;
}

/** Two- or three-way toggle (Email/WhatsApp, Deutsch/English). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  id,
}: SegmentedProps<T>) {
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-sm border border-control p-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-sm px-3 text-sm ${value === o.value ? 'bg-accent-ink text-white' : 'text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "* Required" key shown once under a form that uses asterisks. */
export function RequiredLegend() {
  const t = useTranslations('common');
  return (
    <p className="mt-3 text-sm text-ink-muted">
      <span aria-hidden="true" className="mr-1 font-semibold text-danger">
        {ASTERISK}
      </span>
      {t('required')}
    </p>
  );
}
