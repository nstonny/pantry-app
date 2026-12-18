---
status: accepted
date: 2026-11-07
---

# REST route handlers for writes, not server actions

Every write goes through a REST route handler under `src/app/api/`, called from client components
with `fetch`, even though Next.js server actions would be less code. A queued offline write has
to be replayed later as the same HTTP request (see [0002](0002-offline-outbox-in-indexeddb.md)),
and webhooks need real endpoints. Server actions cannot be stored and replayed that way.

## Considered options

- **Server actions only**: less boilerplate, but not replayable from the offline outbox.
- **A separate Express API**: a second service to run and deploy, for no gain.

## Consequences

Pages render on the server for first paint, but forms and buttons that change data are client
components. Do not "simplify" a mutation into a server action: it would stop working offline.
Source: `specs/001-stock-reordering-mvp/research.md` §1.
