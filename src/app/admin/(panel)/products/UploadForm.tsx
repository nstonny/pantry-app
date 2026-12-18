'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi } from '@/client/admin/api';
import { Button } from '@/client/components/Button';
import { Segmented } from '@/client/components/Field';

interface RowError {
  row: number;
  code: string;
  column?: string;
}
interface Summary {
  create: number;
  update: number;
  rejected: number;
  errors: RowError[];
}
interface Done {
  created: number;
  updated: number;
  rejected: number;
  errors: RowError[];
  imported: boolean;
}

/** Choose a business, download a template, upload a file, review the preview, confirm the import. */
export function UploadForm({
  businesses,
  initialBusiness,
}: {
  businesses: { id: string; name: string }[];
  initialBusiness: string;
}) {
  const t = useTranslations('admin.products');
  const [business, setBusiness] = useState(initialBusiness || businesses[0]?.id || '');
  const [kind, setKind] = useState<'create' | 'update'>('create');
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [validOnly, setValidOnly] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setSummary(null);
    setDone(null);
    setMessage('');
  };

  function body(mode: 'preview' | 'import') {
    const form = new FormData();
    form.set('file', file!);
    form.set('kind', kind);
    form.set('mode', mode);
    form.set('valid_only', String(validOnly));
    return form;
  }

  async function check() {
    if (!file || !business) return;
    setBusy(true);
    reset();
    const res = await adminApi<Summary>(
      'POST',
      `/api/admin/businesses/${business}/products`,
      body('preview'),
    );
    setBusy(false);
    if (res.ok) setSummary(res.data);
    else setMessage(res.error.message || t('failed'));
  }

  async function run() {
    if (!file || !business) return;
    setBusy(true);
    const res = await adminApi<Done>(
      'POST',
      `/api/admin/businesses/${business}/products`,
      body('import'),
    );
    setBusy(false);
    if (res.ok) {
      setDone(res.data);
      setSummary(null);
    } else setMessage(res.error.message || t('failed'));
  }

  const link = (k: 'create' | 'update', f: 'xlsx' | 'csv') => (
    <a
      key={`${k}-${f}`}
      href={`/api/admin/products/template?kind=${k}&format=${f}`}
      className="inline-flex min-h-11 items-center rounded-sm border border-control bg-surface px-3 text-sm font-semibold text-accent-ink hover:bg-accent-soft"
      download
    >
      {t(`download.${k}`)} .{f}
    </a>
  );

  const errorRows = (errors: RowError[]) => (
    <table className="mt-3 w-full text-left text-sm">
      <thead>
        <tr className="text-ink-muted">
          <th className="py-1 pr-3">{t('row')}</th>
          <th className="py-1 pr-3">{t('column')}</th>
          <th className="py-1">{t('reason')}</th>
        </tr>
      </thead>
      <tbody>
        {errors.slice(0, 200).map((e, i) => (
          <tr key={i} className="border-t border-rule">
            <td className="tabular py-1 pr-3">{e.row}</td>
            <td className="py-1 pr-3">{e.column ?? ''}</td>
            <td className="py-1">{t(`errors.${e.code}` as 'errors.required')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (businesses.length === 0) return <p className="mt-6 text-ink-muted">{t('noBusinesses')}</p>;

  return (
    <div className="mt-4 max-w-2xl">
      <label className="block text-sm font-medium" htmlFor="upload-business">
        {t('business')}
      </label>
      <select
        id="upload-business"
        value={business}
        onChange={(e) => {
          setBusiness(e.target.value);
          reset();
        }}
        className="mb-3 min-h-11 w-full rounded-sm border border-control bg-surface px-2"
      >
        {businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <Segmented
        label={t('kind')}
        value={kind}
        onChange={(k) => {
          setKind(k);
          reset();
        }}
        options={[
          { value: 'create', label: t('kindCreate') },
          { value: 'update', label: t('kindUpdate') },
        ]}
      />
      <p className="mt-2 text-sm text-ink-muted">
        {t(kind === 'create' ? 'createHelp' : 'updateHelp')}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {link(kind, 'xlsx')}
        {link(kind, 'csv')}
      </div>
      <label className="mt-5 block text-sm font-medium" htmlFor="upload-file">
        {t('file')}
      </label>
      <input
        id="upload-file"
        type="file"
        accept=".xlsx,.csv"
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          reset();
        }}
        className="mt-1 block w-full text-sm"
      />
      <Button className="mt-3" disabled={!file || busy} onClick={() => void check()}>
        {t('check')}
      </Button>
      {message ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {message}
        </p>
      ) : null}

      {summary ? (
        <section className="card mt-4 p-4" aria-live="polite" aria-labelledby="preview-heading">
          <h2 id="preview-heading" className="text-lg">
            {t('preview')}
          </h2>
          <ul className="tabular mt-2 text-sm">
            <li>{t('toCreate', { count: summary.create })}</li>
            <li>{t('toUpdate', { count: summary.update })}</li>
            <li className={summary.rejected ? 'text-danger' : ''}>
              {t('rejected', { count: summary.rejected })}
            </li>
          </ul>
          {summary.errors.length ? errorRows(summary.errors) : null}
          {summary.errors.length && summary.create + summary.update > 0 ? (
            <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={validOnly}
                onChange={(e) => setValidOnly(e.target.checked)}
              />
              {t('validOnly')}
            </label>
          ) : null}
          <p className="mt-2 text-sm text-ink-muted">
            {summary.errors.length && !validOnly ? t('nothingImported') : ''}
          </p>
          <Button
            className="mt-2"
            disabled={
              busy ||
              (summary.errors.length > 0 && !validOnly) ||
              summary.create + summary.update === 0
            }
            onClick={() => void run()}
          >
            {t('import')}
          </Button>
        </section>
      ) : null}

      {done ? (
        <section className="card mt-4 p-4" role="status" aria-labelledby="result-heading">
          <h2 id="result-heading" className="text-lg">
            {t('result')}
          </h2>
          <p className="tabular mt-2 text-sm">
            {t('resultLine', {
              created: done.created,
              updated: done.updated,
              rejected: done.rejected,
            })}
          </p>
          {done.errors.length ? errorRows(done.errors) : null}
        </section>
      ) : null}
    </div>
  );
}
