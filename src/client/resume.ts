/** How long the app may sit in the background before reopening it returns to the Brief (FR-014a). */
export const RESUME_AFTER_MS = 5 * 60 * 1000;

/**
 * Whether coming back to the app should go to the Brief: only after a real absence, never from the
 * Brief itself, and never while the owner has typed something on the current screen.
 */
export function shouldReturnToBrief(opts: {
  pathname: string;
  hiddenMs: number;
  dirty: boolean;
}): boolean {
  if (opts.hiddenMs <= RESUME_AFTER_MS) return false;
  if (opts.dirty) return false;
  return opts.pathname !== '/brief' && !opts.pathname.startsWith('/brief/');
}
