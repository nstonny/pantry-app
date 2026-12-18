'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/client/components/Button';
import { Keypad, type KeypadKey } from '@/client/components/Keypad';
import { readBriefAfterUnlock, unlockSpeech } from '@/client/speech/BriefSpeech';
import type { Locale } from '@/i18n/config';

const MAX = 6;
const MIN = 6;

type Status =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'wrong'; attemptsLeft?: number }
  | { kind: 'locked'; minutes: number }
  | { kind: 'deactivated' }
  | { kind: 'error' };

export function PinPad({
  next,
  locale,
  deactivated = false,
}: {
  next: string;
  locale: Locale;
  deactivated?: boolean;
}) {
  const t = useTranslations('unlock');
  const te = useTranslations('errors');
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState<Status>(
    deactivated ? { kind: 'deactivated' } : { kind: 'idle' },
  );

  const opensBrief = next === '/' || next.startsWith('/brief');

  const submit = useCallback(async () => {
    if (pin.length < MIN || status.kind === 'busy') return;
    // Still inside the tap / Enter press: lets Safari speak once the Brief has opened.
    if (opensBrief) unlockSpeech();
    setStatus({ kind: 'busy' });
    try {
      const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      if (res.status === 204) {
        // The Brief reads itself aloud when it opens. Browsers only allow speech on a page that has
        // had a tap, and a full page load would lose that, so move on without reloading and
        // refresh so the layout picks up the business language and the unlocked session.
        if (opensBrief) readBriefAfterUnlock();
        router.replace(next);
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        error?: { attempts_left?: number; retry_after?: number };
      };
      setPin('');
      if (res.status === 429) {
        setStatus({
          kind: 'locked',
          minutes: Math.max(1, Math.ceil((body.error?.retry_after ?? 900) / 60)),
        });
      } else if (res.status === 403) {
        setStatus({ kind: 'deactivated' });
      } else if (res.status === 401) {
        setStatus({ kind: 'wrong', attemptsLeft: body.error?.attempts_left });
      } else {
        setStatus({ kind: 'error' });
      }
    } catch {
      setStatus({ kind: 'error' });
    }
  }, [pin, next, opensBrief, status.kind, router]);

  const press = useCallback(
    (key: KeypadKey) => {
      if (status.kind === 'busy') return;
      if (key === 'backspace') setPin((p) => p.slice(0, -1));
      else if (key !== 'decimal') setPin((p) => (p.length < MAX ? p + key : p));
      if (status.kind === 'wrong' || status.kind === 'error') setStatus({ kind: 'idle' });
    },
    [status.kind],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key as KeypadKey);
      else if (e.key === 'Backspace') press('backspace');
      else if (e.key === 'Enter') void submit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, submit]);

  const locked = status.kind === 'locked';

  return (
    <div>
      <div
        role="status"
        aria-label={t('digitsEntered', { count: pin.length })}
        className="mb-4 flex h-6 items-center justify-center gap-3"
      >
        {Array.from({ length: Math.max(MIN, pin.length) }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`size-3.5 rounded-full border border-accent ${i < pin.length ? 'bg-accent' : ''}`}
          />
        ))}
      </div>
      <div aria-live="assertive" className="mb-4 min-h-12 text-center">
        {status.kind === 'wrong' ? (
          <>
            <p className="font-medium text-danger">{t('wrongPin')}</p>
            {status.attemptsLeft !== undefined ? (
              <p className="text-sm text-ink-muted">
                {t('attemptsLeft', { count: status.attemptsLeft })}
              </p>
            ) : null}
          </>
        ) : null}
        {locked ? (
          <p className="font-medium text-danger">
            {t('tooManyAttempts', { minutes: status.minutes })}
          </p>
        ) : null}
        {status.kind === 'deactivated' ? (
          <p className="font-medium text-danger">{te('account_deactivated')}</p>
        ) : null}
        {status.kind === 'error' ? <p className="text-danger">{te('network')}</p> : null}
      </div>
      <Keypad
        locale={locale}
        decimal={false}
        onKey={press}
        disabled={locked || status.kind === 'busy'}
      />
      <Button
        variant="primary"
        block
        className="mt-4"
        onClick={() => void submit()}
        disabled={pin.length < MIN || locked || status.kind === 'busy'}
      >
        {t('submit')}
      </Button>
    </div>
  );
}
