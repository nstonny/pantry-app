---
status: accepted
date: 2026-11-07
---

# Queue offline writes in IndexedDB (Dexie), replay in order

Owners count stock in cellars and storerooms with poor signal, so a save must never be lost.
Counts, receipts, draft order-line edits and the language switch go through `mutate()` in
`src/client/outbox/`: online they are sent at once; offline (or on a network error) they are
stored in IndexedDB, through Dexie, and replayed **in the order made** when the connection returns.
Each write carries a `client_mutation_id`, so the server ignores duplicates from retries.

## Considered options

- **Block the save until online**: loses counts made in a cellar.
- **Keep the queue in memory or `localStorage`**: lost when the phone kills the tab, or too
  small and synchronous. IndexedDB survives restarts; Dexie makes its API usable.
- **Merge offline edits with a sync engine (CRDTs and similar)**: far more machinery than
  absolute counts and per-line receipts need.

## Consequences

- Once anything is queued, later writes queue behind it, so order is kept even when back online.
- Replay pauses on 401 `locked` until the PIN is entered, retries later on 5xx, and turns 404,
  409 and 422 into conflicts shown to the owner (for example, an order that was sent meanwhile).
- Conflict rule: counts are absolute (last write wins by the client's `counted_at`); receipts are
  per line and idempotent.
- New writes that should work offline must go through `mutate()` and be idempotent on the server.

Source: `specs/001-stock-reordering-mvp/research.md` §7.
