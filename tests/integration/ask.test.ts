import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as session } from '@/app/api/ask/session/route';
import { resetEnvCache } from '@/server/env';
import { createAskSession } from '@/server/services/ask';
import { request, setupTestDatabase, unlockedCookie, withParams } from './setup';

setupTestDatabase();

const configure = () => {
  process.env.ELEVENLABS_API_KEY = 'test-key';
  process.env.ELEVENLABS_AGENT_ID = 'agent_123';
  resetEnvCache();
};
afterEach(() => {
  delete process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_AGENT_ID;
  resetEnvCache();
  vi.restoreAllMocks();
});

const ok = (signed_url: string) =>
  vi.fn(async () => new Response(JSON.stringify({ signed_url }), { status: 200 }));

describe('Ask session', () => {
  it('exchanges the server key for a signed URL and sends the agent id, never the key to the client', async () => {
    configure();
    const fetchImpl = ok('wss://api.elevenlabs.io/v1/convai/conversation?token=abc');
    const result = await createAskSession(fetchImpl as unknown as typeof fetch);
    expect(result.signed_url).toBe('wss://api.elevenlabs.io/v1/convai/conversation?token=abc');
    expect(result.variables.language).toBe('de');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('agent_id=agent_123');
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe('test-key');
    expect(JSON.stringify(result)).not.toContain('test-key');
  });

  it('is 503 ask_not_configured without a key or agent', async () => {
    resetEnvCache();
    const res = await session(
      request('POST', '/api/ask/session', { cookie: await unlockedCookie() }),
      withParams({}),
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('ask_not_configured');
  });

  it('is 502 ask_unavailable when ElevenLabs refuses or fails', async () => {
    configure();
    const refused = vi.fn(async () => new Response('no', { status: 401 }));
    await expect(createAskSession(refused as unknown as typeof fetch)).rejects.toMatchObject({
      status: 502,
      code: 'ask_unavailable',
    });
    const down = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(createAskSession(down as unknown as typeof fetch)).rejects.toMatchObject({
      status: 502,
    });
  });

  it('requires an unlocked device', async () => {
    const res = await session(request('POST', '/api/ask/session', {}), withParams({}));
    expect(res.status).toBe(401);
  });
});
