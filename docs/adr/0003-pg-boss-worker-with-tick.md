---
status: accepted
date: 2026-11-07
---

# Background jobs on pg-boss with a 5-minute tick

Background work (building the morning brief, nightly usage estimates, sending orders and retrying
them) runs in a separate `worker` process on pg-boss, which keeps its queue in the Postgres we
already have. Instead of one scheduled job per business, a single `tick` job runs every 5 minutes
and does whatever is due for each active business in its own time zone. Each step is idempotent
per business and local date, so a missed or repeated tick is harmless.

## Considered options

- **node-cron in the web process**: jobs lost on restart and run twice with more than one replica.
- **Redis with BullMQ**: a second datastore to run and back up, for a small job load.
- **One cron schedule per business**: awkward with per-business time zones and brief times, and
  has to be kept in step when a business changes them.

## Consequences

A job can be up to 5 minutes late, which is fine for a morning brief. New scheduled work should be
another idempotent step in `tick()` (`src/worker/index.ts`), not a new cron. If job volume ever
outgrows Postgres, revisit this.
Source: `specs/001-stock-reordering-mvp/research.md` §3.
