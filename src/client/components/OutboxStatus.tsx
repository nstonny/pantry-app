'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { dismissConflicts, startOutbox, subscribeOutbox, type OutboxState } from '@/client/outbox';

/** Shows queued offline changes, a paused sync (locked) and changes the server refused. */
export function OutboxStatus() {
  const t = useTranslations('outbox');
  const router = useRouter();
  const [s, setS] = useState<OutboxState>({ pending: 0, paused: false, conflicts: [], synced: 0 });
  const lastSynced = useRef(0);
  useEffect(() => {
    startOutbox();
    return subscribeOutbox((next) => {
      setS(next);
      if (next.synced !== lastSynced.current) {
        lastSynced.current = next.synced;
        router.refresh();
      }
    });
  }, [router]);
  if (s.pending === 0 && s.conflicts.length === 0) return null;
  return (
    <div
      role="status"
      className="mx-4 mt-3 rounded-sm border border-accent bg-surface p-3 text-sm"
      data-testid="outbox-status"
    >
      {s.pending > 0 ? <p>{t('pending', { count: s.pending })}</p> : null}
      {s.paused ? (
        <p className="mt-1">
          {t('paused')}{' '}
          <Link href="/unlock" className="text-accent-ink underline">
            {t('unlock')}
          </Link>
        </p>
      ) : null}
      {s.conflicts.length > 0 ? (
        <div className="mt-1">
          <p className="text-danger">{t('conflicts', { count: s.conflicts.length })}</p>
          <ul className="list-disc pl-5">
            {s.conflicts.map((c) => (
              <li key={c.id}>{c.message || t('conflictUnknown')}</li>
            ))}
          </ul>
          <button type="button" className="min-h-11 text-accent-ink" onClick={dismissConflicts}>
            {t('dismiss')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
