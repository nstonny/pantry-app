import { describe, expect, it } from 'vitest';
import { problemFor } from '@/client/ask/problem';

describe('problemFor', () => {
  it('says nothing when the owner ended the conversation', () => {
    expect(problemFor({ reason: 'user' })).toBeNull();
  });

  it('says unavailable when the agent service refuses to start (close code 3000)', () => {
    expect(
      problemFor({
        reason: 'error',
        closeCode: 3000,
        closeReason: 'The AI agent you are trying to reach is not available.',
      }),
    ).toBe('unavailable');
  });

  it('says unavailable from the close reason alone', () => {
    expect(problemFor({ reason: 'agent', closeReason: 'Agent is not available' })).toBe(
      'unavailable',
    );
  });

  it('says error for any other failure', () => {
    expect(problemFor({ reason: 'error', closeCode: 1006 })).toBe('error');
    expect(problemFor({ reason: 'error' })).toBe('error');
  });

  it('says nothing when the agent ends the conversation normally', () => {
    expect(problemFor({ reason: 'agent', closeCode: 1000 })).toBeNull();
  });
});
