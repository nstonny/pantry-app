import { eq } from 'drizzle-orm';
import { currentBusinessId } from '../tenant';
import webpush from 'web-push';
import { db } from '../db/client';
import { pushSubscription } from '../db/schema';
import { env } from '../env';

export interface PushPayload {
  title: string;
  body: string;
  /** Where a click opens; the service worker routes through /unlock when locked. */
  url: string;
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export type PushSender = (target: PushTarget, payload: string) => Promise<void>;

let configured = false;
function defaultSender(): PushSender | null {
  const e = env();
  if (!e.VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY) return null;
  if (!configured) {
    webpush.setVapidDetails(
      e.VAPID_SUBJECT ?? 'mailto:owner@example.com',
      e.VAPID_PUBLIC_KEY,
      e.VAPID_PRIVATE_KEY,
    );
    configured = true;
  }
  return async (target, payload) => {
    await webpush.sendNotification(target, payload, { TTL: 12 * 60 * 60 });
  };
}

let override: PushSender | null | undefined;
/** Test hook: replace the Web Push sender (null disables push). */
export function setPushSender(sender: PushSender | null | undefined): void {
  override = sender;
}

/** Sends to every subscribed device; drops subscriptions the push service says are gone. */
export async function sendPushToAll(payload: PushPayload): Promise<number> {
  const sender = override === undefined ? defaultSender() : override;
  if (!sender) return 0;
  const subs = await db()
    .select()
    .from(pushSubscription)
    .where(eq(pushSubscription.businessId, await currentBusinessId()));
  let sent = 0;
  for (const s of subs) {
    try {
      await sender(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
      );
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410)
        await db().delete(pushSubscription).where(eq(pushSubscription.id, s.id));
    }
  }
  return sent;
}

export function vapidPublicKey(): string | null {
  return env().VAPID_PUBLIC_KEY ?? null;
}
