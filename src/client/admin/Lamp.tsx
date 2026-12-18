/** Status as a lamp: a dot plus its word, never colour alone (gildepilot's Lamp-Plus-Word rule). */
const COLORS = {
  ok: '#2fbf6b',
  warn: '#ffb020',
  err: '#ff4d4f',
  idle: '#8b9096',
} as const;

export function Lamp({
  state,
  children,
}: {
  state: keyof typeof COLORS;
  children: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span aria-hidden className="lamp" style={{ background: COLORS[state] }} />
      {children}
    </span>
  );
}
