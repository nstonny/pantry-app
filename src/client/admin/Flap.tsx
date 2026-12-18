'use client';

import { useEffect, useState } from 'react';

const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-&';

/**
 * Split-flap text: fixed cells that step through characters to the new value (55 ms a frame,
 * 28 ms stagger), with the real text available to screen readers. With reduced motion it shows
 * the final value at once.
 */
export function Flap({ text, className = '' }: { text: string; className?: string }) {
  const target = text.toUpperCase();
  // `frames` holds the stepping text while an animation runs; null means show the final value.
  const [frames, setFrames] = useState<string | null>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timers: number[] = [];
    const current = [...target].map((ch) => (CHARS.indexOf(ch) > 0 ? ' ' : ch)).join('');
    let last = 0;
    [...target].forEach((ch, i) => {
      const goal = CHARS.indexOf(ch);
      if (goal < 0) return;
      const steps = Math.min(goal, 6);
      for (let step = 0; step <= steps; step++) {
        const at = i * 28 + (step + 1) * 55;
        last = Math.max(last, at);
        timers.push(
          window.setTimeout(
            () =>
              setFrames((s) =>
                replaceAt(s ?? current, i, step === steps ? ch : CHARS[goal - steps + step]!),
              ),
            at,
          ),
        );
      }
    });
    timers.push(window.setTimeout(() => setFrames(null), last + 55));
    return () => timers.forEach(window.clearTimeout);
  }, [target]);

  const shown = frames ?? target;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {[...shown].map((ch, i) => (
          <span key={i} className="flap">
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        ))}
      </span>
    </span>
  );
}

function replaceAt(s: string, i: number, ch: string) {
  const chars = [...s];
  while (chars.length <= i) chars.push(' ');
  chars[i] = ch;
  return chars.join('');
}
