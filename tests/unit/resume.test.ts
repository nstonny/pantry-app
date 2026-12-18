import { describe, expect, it } from 'vitest';
import { RESUME_AFTER_MS, shouldReturnToBrief } from '@/client/resume';

const away = RESUME_AFTER_MS + 1000;

describe('returning to the Brief (FR-014a)', () => {
  it('goes to the Brief after more than five minutes away from another screen', () => {
    expect(shouldReturnToBrief({ pathname: '/stock', hiddenMs: away, dirty: false })).toBe(true);
  });
  it('stays put after a short absence, including exactly five minutes', () => {
    expect(shouldReturnToBrief({ pathname: '/stock', hiddenMs: 60_000, dirty: false })).toBe(false);
    expect(
      shouldReturnToBrief({ pathname: '/stock', hiddenMs: RESUME_AFTER_MS, dirty: false }),
    ).toBe(false);
  });
  it('does not move the owner off the Brief or away from typed input', () => {
    expect(shouldReturnToBrief({ pathname: '/brief', hiddenMs: away, dirty: false })).toBe(false);
    expect(shouldReturnToBrief({ pathname: '/stock/new', hiddenMs: away, dirty: true })).toBe(
      false,
    );
  });
});
