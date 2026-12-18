/** Mailpit API helpers for email assertions (research: Mailpit in dev and CI). */
export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:18025';

export interface MailSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

export async function clearMail(): Promise<void> {
  await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: 'DELETE' });
}

export async function listMail(): Promise<MailSummary[]> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
  return ((await res.json()) as { messages: MailSummary[] }).messages;
}

export async function mailText(
  id: string,
): Promise<{ Subject: string; Text: string; ReplyTo: { Address: string }[] }> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
  return res.json();
}
