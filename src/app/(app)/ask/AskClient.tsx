'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import type { CountProposal } from '@/domain/ask';
import { api } from '@/client/api';
import { problemFor } from '@/client/ask/problem';
import { buildAskTools, type AnswerCard } from '@/client/ask/tools';
import { useOnline } from '@/client/useOnline';

type Entry =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'agent'; text: string }
  | { id: string; kind: 'answer'; card: AnswerCard }
  | {
      id: string;
      kind: 'proposal';
      proposal: CountProposal;
      state: 'pending' | 'applied' | 'dismissed' | 'failed';
    };

interface SessionInfo {
  signed_url: string;
  variables: { business_name: string; language: 'de' | 'en' };
}

const uid = () => crypto.randomUUID();

export function AskClient() {
  return (
    <ConversationProvider>
      <Ask />
    </ConversationProvider>
  );
}

function Ask() {
  const t = useTranslations('ask');
  const online = useOnline();
  const [thread, setThread] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [voice, setVoice] = useState(false);
  const [problem, setProblem] = useState<
    'notConfigured' | 'unavailable' | 'micDenied' | 'error' | null
  >(null);
  const [starting, setStarting] = useState(false);
  const queued = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const add = useCallback((entry: Entry) => setThread((cur) => [...cur, entry]), []);

  const clientTools = useMemo(
    () =>
      buildAskTools({
        propose: (p) => add({ id: uid(), kind: 'proposal', proposal: p, state: 'pending' }),
        showAnswer: (card) => add({ id: uid(), kind: 'answer', card }),
      }),
    [add],
  );

  const conversation = useConversation({
    clientTools,
    onMessage: ({ message, role }) => {
      if (!message.trim()) return;
      if (role === 'user') {
        // Typed messages are echoed locally; only spoken ones arrive here first.
        if (voice) add({ id: uid(), kind: 'user', text: message });
      } else {
        add({ id: uid(), kind: 'agent', text: message });
      }
    },
    onError: (message, context) => {
      // The screen only says something went wrong; the console keeps the real reason.
      console.error('[ask] error:', message, context);
      setProblem((cur) => cur ?? 'error');
    },
    onDisconnect: (details) => {
      setVoice(false);
      const found = problemFor(details);
      if (found) {
        console.error('[ask] disconnected:', details);
        setProblem(found);
      }
    },
  });
  const { status, isSpeaking, sendUserMessage, sendContextualUpdate, startSession, endSession } =
    conversation;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [thread, isSpeaking]);

  // Send the message that was typed while the session was still connecting.
  useEffect(() => {
    if (status === 'connected' && queued.current) {
      sendUserMessage(queued.current);
      queued.current = null;
    }
  }, [status, sendUserMessage]);

  useEffect(() => () => endSession(), [endSession]);

  const open = useCallback(
    async (withVoice: boolean) => {
      setProblem(null);
      setStarting(true);
      const res = await api<SessionInfo>('POST', '/api/ask/session');
      if (!res.ok) {
        setStarting(false);
        queued.current = null;
        setProblem(res.error.code === 'ask_not_configured' ? 'notConfigured' : 'unavailable');
        return false;
      }
      try {
        if (withVoice) {
          await navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
            s.getTracks().forEach((track) => track.stop());
          });
        }
        startSession({
          signedUrl: res.data.signed_url,
          connectionType: 'websocket',
          textOnly: !withVoice,
          // Expressive tags such as [sad] are for the voice model, not for the owner's screen.
          stripAudioTags: true,
          dynamicVariables: res.data.variables,
          // Picks the agent's language preset (and so its first message) for the app language.
          overrides: { agent: { language: res.data.variables.language } },
        });
        return true;
      } catch {
        queued.current = null;
        setProblem(withVoice ? 'micDenied' : 'unavailable');
        return false;
      } finally {
        setStarting(false);
      }
    },
    [startSession],
  );

  const ask = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q) return;
      setDraft('');
      add({ id: uid(), kind: 'user', text: q });
      if (status === 'connected') {
        sendUserMessage(q);
      } else if (status !== 'connecting' && !starting) {
        queued.current = q;
        await open(false);
      } else {
        queued.current = q;
      }
    },
    [add, open, sendUserMessage, starting, status],
  );

  const toggleVoice = async () => {
    if (voice) {
      endSession();
      setVoice(false);
      return;
    }
    if (status === 'connected' || status === 'connecting') endSession();
    if (await open(true)) setVoice(true);
  };

  const confirm = async (entry: Extract<Entry, { kind: 'proposal' }>) => {
    const { productId, name, unit, after } = entry.proposal;
    const res = await api('POST', `/api/products/${productId}/counts`, {
      quantity: after,
      client_mutation_id: uid(),
    });
    setThread((cur) =>
      cur.map((e) =>
        e.id === entry.id && e.kind === 'proposal'
          ? { ...e, state: res.ok ? 'applied' : 'failed' }
          : e,
      ),
    );
    if (res.ok && status === 'connected') {
      sendContextualUpdate(`The owner confirmed it. ${name} is now ${after} ${unit}.`);
    }
  };

  const dismiss = (entry: Extract<Entry, { kind: 'proposal' }>) => {
    setThread((cur) =>
      cur.map((e) =>
        e.id === entry.id && e.kind === 'proposal' ? { ...e, state: 'dismissed' } : e,
      ),
    );
    if (status === 'connected') {
      sendContextualUpdate(
        `The owner declined the change to ${entry.proposal.name}. Nothing was saved.`,
      );
    }
  };

  const busy = starting || status === 'connecting';
  const stateLine = busy
    ? t('connecting')
    : voice && status === 'connected'
      ? isSpeaking
        ? t('answering')
        : t('listening')
      : null;
  const suggestions = [t('suggestions.low'), t('suggestions.item'), t('suggestions.update')];

  return (
    <div className="px-4 pb-44">
      {thread.length === 0 ? (
        <section>
          <p className="mt-2 text-[15px] leading-relaxed text-ink">{t('intro')}</p>
          <ul className="mt-4 border-t border-rule">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => void ask(s)}
                  disabled={!online}
                  className="min-h-11 w-full border-b border-rule py-3 text-left text-[15px] italic disabled:opacity-50"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ol className="space-y-5" aria-live="polite">
        {thread.map((e) => (
          <li key={e.id} className="mt-5">
            {e.kind === 'user' ? (
              <p className="pl-12 text-right text-[15px] italic text-ink-muted">{e.text}</p>
            ) : e.kind === 'agent' ? (
              <p className="text-[15px] leading-relaxed">{e.text}</p>
            ) : e.kind === 'answer' ? (
              <div className="border-t border-ink pt-3">
                <div className="font-display text-5xl leading-none tabular">{e.card.value}</div>
                <p className="mt-2 text-[15px] leading-snug">{e.card.summary}</p>
                {e.card.working.length > 0 ? (
                  <>
                    <h3 className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      {t('working')}
                    </h3>
                    <dl>
                      {e.card.working.map((w, i) => (
                        <div
                          key={`${w.label}-${i}`}
                          className="flex justify-between gap-3 border-b border-rule py-2 text-[13px]"
                        >
                          <dt className="text-ink-muted">{w.label}</dt>
                          <dd className="text-right">{w.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                ) : null}
              </div>
            ) : (
              <div className="card p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                  {t('proposalTitle')}
                </h3>
                <p className="mt-1 text-lg font-semibold">{e.proposal.name}</p>
                <p className="tabular text-[15px]">
                  {t('change', {
                    before: e.proposal.before,
                    after: e.proposal.after,
                    unit: e.proposal.unit,
                  })}
                </p>
                {e.state === 'pending' ? (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void confirm(e)}
                      className="min-h-11 flex-1 rounded-sm bg-accent-ink px-4 font-semibold text-white"
                    >
                      {t('confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => dismiss(e)}
                      className="min-h-11 rounded-sm border border-control bg-surface px-4 font-semibold text-accent-ink"
                    >
                      {t('dismiss')}
                    </button>
                  </div>
                ) : (
                  <p
                    role={e.state === 'failed' ? 'alert' : undefined}
                    className={`mt-2 text-sm font-medium ${e.state === 'failed' ? 'text-danger' : 'text-accent-ink'}`}
                  >
                    {t(`state.${e.state}`)}
                  </p>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div ref={bottom} />

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 border-t border-rule bg-paper px-4 py-2.5">
        <div className="mx-auto max-w-xl md:max-w-2xl">
          {problem || !online || stateLine ? (
            <p
              role={problem || !online ? 'alert' : 'status'}
              className={`pb-2 text-sm ${problem || !online ? 'text-danger' : 'text-ink-muted'}`}
            >
              {!online ? t('offline') : problem ? t(`problem.${problem}`) : stateLine}
            </p>
          ) : null}
          <form
            className="flex items-center gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              void ask(draft);
            }}
          >
            <input
              value={draft}
              onChange={(ev) => setDraft(ev.target.value)}
              placeholder={t('placeholder')}
              aria-label={t('placeholder')}
              disabled={!online}
              className="min-h-11 min-w-0 flex-1 rounded-sm border border-control bg-surface px-3 text-[15px]"
            />
            <button
              type="button"
              onClick={() => void toggleVoice()}
              disabled={!online}
              aria-pressed={voice}
              aria-label={voice ? t('micStop') : t('mic')}
              className={`flex size-11 shrink-0 items-center justify-center rounded-sm border border-accent disabled:opacity-50 ${voice ? 'bg-accent-ink text-white' : 'bg-surface text-accent-ink'}`}
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
              </svg>
            </button>
            <button
              type="submit"
              disabled={!online || !draft.trim()}
              aria-label={t('send')}
              className="flex size-11 shrink-0 items-center justify-center rounded-sm border border-accent bg-surface text-accent-ink disabled:opacity-50"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m5 12 7-7 7 7M12 19V5" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
