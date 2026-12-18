'use client';

import {
  findProducts,
  noMatchResult,
  resolveCountProposal,
  stockSummary,
  type AskProduct,
  type CountProposal,
} from '@/domain/ask';
import { api } from '@/client/api';

export interface AnswerCard {
  value: string;
  summary: string;
  working: { label: string; value: string }[];
}

export interface AskActions {
  /** Shows a count change as a card the owner must confirm. */
  propose: (proposal: CountProposal) => void;
  /** Shows the answer-first card: the number, one line, and the working underneath. */
  showAnswer: (card: AnswerCard) => void;
}

interface OrderSummary {
  supplier_name: string;
  status: string;
  sent_at: string | null;
  line_count: number;
  received_at: string | null;
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const json = (v: unknown) => JSON.stringify(v);

async function loadProducts(): Promise<AskProduct[] | null> {
  const res = await api<AskProduct[]>('GET', '/api/products');
  return res.ok ? res.data : null;
}

/**
 * The client tools the ElevenLabs agent can call. They run in the owner's browser against the
 * app's own PIN-gated API, so the assistant sees exactly what this business sees and nothing
 * more. Reads answer immediately; a change is only ever proposed: it is written when the owner
 * taps Confirm on the card (constitution I), as a normal count movement (constitution II).
 */
export function buildAskTools(actions: AskActions) {
  return {
    get_stock: async (params: Record<string, unknown>) => {
      const products = await loadProducts();
      if (!products) return json({ error: 'stock_unavailable' });
      let list = findProducts(products, text(params.query));
      if (params.only_low === true) list = list.filter((p) => p.low);
      if (list.length === 0) {
        return json(
          text(params.query)
            ? noMatchResult(products, text(params.query))
            : { total: 0, products: [], note: 'No products to show.' },
        );
      }
      return json({ total: list.length, products: list.slice(0, 25).map(stockSummary) });
    },

    get_orders: async (params: Record<string, unknown>) => {
      const status = text(params.status);
      const url = status ? `/api/orders?status=${encodeURIComponent(status)}` : '/api/orders';
      const res = await api<OrderSummary[]>('GET', url);
      if (!res.ok) return json({ error: 'orders_unavailable' });
      return json(
        res.data.slice(0, 25).map((o) => ({
          supplier: o.supplier_name,
          status: o.status,
          lines: o.line_count,
          sent_at: o.sent_at,
          received_at: o.received_at,
        })),
      );
    },

    propose_count_update: async (params: Record<string, unknown>) => {
      const products = await loadProducts();
      if (!products) return json({ error: 'stock_unavailable' });
      const result = resolveCountProposal(products, {
        product: params.product,
        quantity: params.quantity,
      });
      if (!result.ok) {
        return json(
          result.reason === 'not_found'
            ? { ...result, ...noMatchResult(products, text(params.product)) }
            : result,
        );
      }
      actions.propose(result.proposal);
      return json({
        status: 'awaiting_owner_confirmation',
        product: result.proposal.name,
        from: result.proposal.before,
        to: result.proposal.after,
        note: 'Nothing is saved yet. Tell the owner to confirm the card on screen.',
      });
    },

    show_answer: (params: Record<string, unknown>) => {
      const working = Array.isArray(params.working) ? params.working : [];
      actions.showAnswer({
        value: text(params.value),
        summary: text(params.summary),
        working: working
          .filter((w): w is Record<string, unknown> => typeof w === 'object' && w !== null)
          .slice(0, 8)
          .map((w) => ({ label: text(w.label), value: text(w.value) })),
      });
      return json({ shown: true });
    },
  };
}
