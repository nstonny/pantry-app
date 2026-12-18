# Architecture decision records

One short file per decision that shaped the system: what we decided and why. Code shows what we
did and git shows when; these record the reasoning and the options we turned down.

## When to write one

Write an ADR when all three are true:

1. **Hard to reverse**: changing our mind later would cost real work.
2. **Surprising without context**: someone reading the code would ask "why this way?"
3. **A real trade-off**: there were genuine alternatives and we picked one for a reason.

Typical cases: a new service or dependency that carries lock-in, a change to the data model or
API shape, a boundary (what we deliberately do not do), a constraint not visible in the code.
Skip it for choices that are easy to undo.

## How

1. Copy [`template.md`](template.md) to the next number: `NNNN-short-slug.md`.
2. Write a paragraph. Add the optional sections only when they add something.
3. Add a line to the list below.
4. Commit it in the same pull request as the change.

Never rewrite an accepted ADR. To change course, write a new one and set the old one's status to
`superseded by NNNN`.

## Decisions

| #                                                      | Decision                                                   | Status   |
| ------------------------------------------------------ | ---------------------------------------------------------- | -------- |
| [0001](0001-rest-route-handlers-not-server-actions.md) | REST route handlers for writes, not server actions         | accepted |
| [0002](0002-offline-outbox-in-indexeddb.md)            | Queue offline writes in IndexedDB (Dexie), replay in order | accepted |
| [0003](0003-pg-boss-worker-with-tick.md)               | Background jobs on pg-boss with a 5-minute tick            | accepted |
| [0004](0004-pin-access-not-user-accounts.md)           | Customers unlock with a PIN, no user accounts              | accepted |
| [0005](0005-language-from-business-setting.md)         | App language comes from the business, not the browser      | accepted |
