import { env } from '../env';
import { getBusiness } from '../business';
import { ApiError } from '../http';

const SIGNED_URL = 'https://api.elevenlabs.io/v1/convai/conversation/get-signed-url';

export interface AskSession {
  signed_url: string;
  /** Session variables the agent prompt can use ({{business_name}}, {{language}}). */
  variables: { business_name: string; language: 'de' | 'en' };
}

/**
 * Starts an Ask session: exchanges the server-held API key for a short-lived signed URL, so the
 * key never reaches the browser. The signed URL only opens a conversation with the configured
 * agent; everything the agent can read or change goes through the app's own PIN-gated API.
 */
export async function createAskSession(fetchImpl: typeof fetch = fetch): Promise<AskSession> {
  const { ELEVENLABS_API_KEY: key, ELEVENLABS_AGENT_ID: agentId } = env();
  if (!key || !agentId) throw new ApiError(503, 'ask_not_configured');
  let res: Response;
  try {
    res = await fetchImpl(`${SIGNED_URL}?agent_id=${encodeURIComponent(agentId)}`, {
      headers: { 'xi-api-key': key },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(502, 'ask_unavailable');
  }
  if (!res.ok) {
    console.error(`ElevenLabs signed URL request failed with ${res.status}`);
    throw new ApiError(502, 'ask_unavailable');
  }
  const body = (await res.json().catch(() => null)) as { signed_url?: unknown } | null;
  if (typeof body?.signed_url !== 'string') throw new ApiError(502, 'ask_unavailable');
  const business = await getBusiness();
  return {
    signed_url: body.signed_url,
    variables: { business_name: business.name, language: business.locale === 'en' ? 'en' : 'de' },
  };
}
