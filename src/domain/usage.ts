/**
 * Derived usage (research §4): count movements are anchors; between two counts, usage is
 * (earlier count + receipts in between − later count), spread evenly over the days between.
 * Days not covered by two counts fall back to the product's daily use. Pure.
 */

export interface UsageMovement {
  kind: 'count' | 'receipt' | 'edit' | 'estimate';
  before: number;
  after: number;
  at: Date;
}

/** YYYY-MM-DD of an instant in a time zone. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Usage per local day for the `days` days ending on `endDate` (inclusive), oldest first. */
export function dailyUsage(input: {
  movements: UsageMovement[];
  dailyUse: number;
  days: number;
  endDate: string;
  timeZone: string;
}): { date: string; usage: number; derived: boolean }[] {
  const dates = Array.from({ length: input.days }, (_, i) =>
    addDays(input.endDate, i - input.days + 1),
  );
  const derived = new Map<string, number>();
  const sorted = [...input.movements].sort((a, b) => a.at.getTime() - b.at.getTime());
  const counts = sorted.filter((m) => m.kind === 'count');
  for (let i = 1; i < counts.length; i++) {
    const a = counts[i - 1]!;
    const b = counts[i]!;
    const receipts = sorted
      .filter((m) => m.kind === 'receipt' && m.at > a.at && m.at <= b.at)
      .reduce((sum, m) => sum + (m.after - m.before), 0);
    const used = Math.max(0, a.after + receipts - b.after);
    const dayA = localDate(a.at, input.timeZone);
    const dayB = localDate(b.at, input.timeZone);
    const span: string[] = [];
    for (let d = addDays(dayA, 1); d <= dayB; d = addDays(d, 1)) span.push(d);
    if (span.length === 0) span.push(dayB);
    for (const d of span) derived.set(d, (derived.get(d) ?? 0) + used / span.length);
  }
  return dates.map((date) =>
    derived.has(date)
      ? { date, usage: derived.get(date)!, derived: true }
      : { date, usage: input.dailyUse, derived: false },
  );
}

export interface Trend {
  direction: 'up' | 'down';
  percent: number;
}

/** Last 7 days against the 7 before; a move of more than 25 % is a trend. Needs 14 days. */
export function usageTrend(series: { usage: number }[]): Trend | null {
  if (series.length < 14) return null;
  const last = series.slice(-14);
  const previous = last.slice(0, 7).reduce((s, d) => s + d.usage, 0);
  const recent = last.slice(7).reduce((s, d) => s + d.usage, 0);
  if (previous <= 0) return null;
  const change = (recent - previous) / previous;
  if (Math.abs(change) <= 0.25) return null;
  return { direction: change > 0 ? 'up' : 'down', percent: Math.round(Math.abs(change) * 100) };
}
