import type { ReactNode } from 'react';

type Tone = 'neutral' | 'accent' | 'danger' | 'ok' | 'warn';

const tones: Record<Tone, string> = {
  neutral: 'bg-paper text-ink-muted',
  accent: 'bg-accent-soft text-accent-ink',
  danger: 'bg-danger-soft text-danger',
  ok: 'bg-accent-soft text-accent-ink',
  warn: 'bg-warn-soft text-warn',
};

/** Soft pill for a status (Critical, Low stock, On order). */
export function Tag({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
