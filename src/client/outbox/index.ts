'use client';

import Dexie, { type Table } from 'dexie';

/**
 * Offline outbox (T080, research §7): counts, receipts, draft line edits and the language switch
 * are queued in IndexedDB with a client mutation id when there is no connection, and replayed in
 * the order made once back online. Replay pauses on 401 `locked` until the PIN is entered.
 */

export type MutationKind = 'count' | 'receipt' | 'line_edit' | 'language';

export interface QueuedMutation {
  seq?: number;
  id: string;
  kind: MutationKind;
  method: 'POST' | 'PATCH';
  url: string;
  body: unknown;
  createdAt: number;
}

export interface Conflict {
  id: string;
  kind: MutationKind;
  code: string;
  message: string;
}

class OutboxDb extends Dexie {
  mutations!: Table<QueuedMutation, number>;
  constructor() {
    super('pantry-outbox');
    this.version(1).stores({ mutations: '++seq, id, kind' });
  }
}

let database: OutboxDb | null = null;
const outboxDb = () => (database ??= new OutboxDb());

type Listener = (state: OutboxState) => void;
export interface OutboxState {
  pending: number;
  paused: boolean;
  conflicts: Conflict[];
  /** Bumped after a replay changed something, so screens can refresh. */
  synced: number;
}

let state: OutboxState = { pending: 0, paused: false, conflicts: [], synced: 0 };
const listeners = new Set<Listener>();
const emit = (patch: Partial<OutboxState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l(state);
};

export function subscribeOutbox(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}
export const outboxState = () => state;

async function refreshCount() {
  emit({ pending: await outboxDb().mutations.count() });
}

export type MutateResult<T> =
  | { status: 'done'; data: T }
  | { status: 'queued' }
  | {
      status: 'error';
      httpStatus: number;
      code: string;
      message: string;
      fields: Record<string, 'required' | 'invalid'>;
    };

const isNetworkError = (err: unknown) => err instanceof TypeError;

/**
 * Sends a mutation now, or queues it when offline (or the request cannot reach the server).
 * Queued items keep their order; a later online request waits until earlier ones are replayed.
 */
export async function mutate<T>(
  kind: MutationKind,
  method: 'POST' | 'PATCH',
  url: string,
  body: unknown,
): Promise<MutateResult<T>> {
  const id =
    (body as { client_mutation_id?: string } | null)?.client_mutation_id ?? crypto.randomUUID();
  const queue = async (): Promise<MutateResult<T>> => {
    await outboxDb().mutations.add({ id, kind, method, url, body, createdAt: Date.now() });
    await refreshCount();
    return { status: 'queued' };
  };
  if (!navigator.onLine || (await outboxDb().mutations.count()) > 0) {
    const queued = await queue();
    if (navigator.onLine) void replay();
    return queued;
  }
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { status: 'done', data: data as T };
    if (res.status === 401) {
      // Locked mid-request: keep it and ask for the PIN.
      const queued = await queue();
      emit({ paused: true });
      return queued;
    }
    const e =
      (
        data as {
          error?: {
            code?: string;
            message?: string;
            fields?: Record<string, 'required' | 'invalid'>;
          };
        } | null
      )?.error ?? {};
    return {
      status: 'error',
      httpStatus: res.status,
      code: e.code ?? 'unknown',
      message: e.message ?? '',
      fields: e.fields ?? {},
    };
  } catch (err) {
    if (isNetworkError(err)) return queue();
    throw err;
  }
}

let running: Promise<void> | null = null;

/** Replays queued mutations in order. Stops on network loss; pauses on 401 until unlocked. */
export function replay(): Promise<void> {
  running ??= (async () => {
    try {
      emit({ paused: false });
      let changed = false;
      for (;;) {
        const next = await outboxDb().mutations.orderBy('seq').first();
        if (!next) break;
        let res: Response;
        try {
          res = await fetch(next.url, {
            method: next.method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(next.body),
          });
        } catch {
          break; // Still offline.
        }
        if (res.status === 401) {
          emit({ paused: true });
          break;
        }
        if (res.status >= 500) break; // Try again later.
        if (!res.ok) {
          // 409 (order already sent, line already received) and 422/404 cannot succeed on retry.
          const body = (await res.json().catch(() => null)) as {
            error?: { code?: string; message?: string };
          } | null;
          emit({
            conflicts: [
              ...state.conflicts,
              {
                id: next.id,
                kind: next.kind,
                code: body?.error?.code ?? 'unknown',
                message: body?.error?.message ?? '',
              },
            ],
          });
        }
        await outboxDb().mutations.delete(next.seq!);
        changed = true;
        await refreshCount();
      }
      if (changed) emit({ synced: state.synced + 1 });
    } finally {
      running = null;
      await refreshCount();
    }
  })();
  return running;
}

export function dismissConflicts(): void {
  emit({ conflicts: [] });
}

let started = false;
/** Starts syncing: on load, when the connection returns, and every 30 s while items wait. */
export function startOutbox(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  void refreshCount().then(() => replay());
  window.addEventListener('online', () => void replay());
  setInterval(() => {
    if (state.pending > 0 && navigator.onLine && !state.paused) void replay();
  }, 30_000);
}
