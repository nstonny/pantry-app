/** What the Ask screen tells the owner when a conversation ends badly. */
export type AskProblem = 'unavailable' | 'error';

/** The parts of the ElevenLabs disconnect details that decide the message. */
export interface Disconnect {
  reason: 'user' | 'agent' | 'error';
  closeCode?: number;
  closeReason?: string;
}

/** The agent service closes with 3000 when it refuses to start a call (for example no credits). */
const AGENT_UNAVAILABLE_CODE = 3000;

/**
 * Maps how a conversation ended to a message: `unavailable` when the agent service refused to
 * start it (retrying at once will not help), `error` for any other failure, `null` when the owner
 * or the agent ended it normally.
 */
export function problemFor(details: Disconnect): AskProblem | null {
  if (details.reason === 'user') return null;
  if (
    details.closeCode === AGENT_UNAVAILABLE_CODE ||
    /not available/i.test(details.closeReason ?? '')
  ) {
    return 'unavailable';
  }
  return details.reason === 'error' ? 'error' : null;
}
