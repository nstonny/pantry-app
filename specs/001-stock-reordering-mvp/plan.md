# Implementation Plan: Minimum-Stock Re-ordering MVP

> **Shipped, no longer updated.** Parts of this are out of date (one business per installation,
> setup screens, `PANTRY_PIN`, the Classical design). See the note at the top of [spec.md](./spec.md),
> and `docs/` and `docs/adr/` for how things work now.

**Branch**: `001-stock-reordering-mvp` | **Date**: 2026-11-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-stock-reordering-mvp/spec.md`

## Summary

Build Pantry as an installable PWA where an owner keeps three numbers per product (daily use,
minimum stock, max order). Products at or below minimum are drafted onto their supplier's order
automatically; the owner reviews and sends each order in one tap by email (server-sent) or
WhatsApp (deep link now, Cloud API later), and receives deliveries line by line. There is no
sign-in: one installation serves one business, protected by one PIN; each device
is unlocked by entering it. After the first unlock a two-step setup (business details, suppliers)
runs before the tabs, as in the updated design. A worker builds a
morning brief snapshot at the business's local brief time; it is shown only in the app (the app
opens on the Brief screen every time, FR-014a) and is never sent by email, WhatsApp or push. Send
failures alert the owner on the channel chosen in setup (email or WhatsApp) plus Web Push. The whole app
is bilingual, German (default) and English, and each supplier has its own order language.

Technical approach: one Next.js App Router application serving UI and REST route handlers, a pure
TypeScript domain module for the re-order rules, Drizzle over Postgres with an append-only stock
ledger, a pg-boss worker for scheduled and retryable jobs, Serwist for the service worker and an
IndexedDB outbox for offline mutations, next-intl catalogues (de, en) shared by UI, server
messages, emails and push text, all run with Docker Compose.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), Node.js 22 LTS

**Primary Dependencies**: Next.js 16 (App Router, route handlers, server actions not used for the
public API), React 19, Drizzle ORM + drizzle-kit, postgres.js, Zod,
pg-boss, web-push, Nodemailer, @serwist/next, Dexie (IndexedDB), Tailwind CSS 4,
next-intl (ICU messages, `Intl` formatting)

**Storage**: PostgreSQL 16 (app data, pg-boss queues); IndexedDB on device for the offline outbox
and read cache

**Testing**: Vitest (domain unit tests, route integration tests against a disposable Postgres),
Playwright (end-to-end journeys on a mobile viewport), Mailpit API for email assertions

**Target Platform**: Linux containers (Docker Compose) serving modern mobile browsers: iOS Safari
16.4+ (installed to home screen for push), Android Chrome

**Project Type**: Web application (PWA) with API and background worker in one codebase

**Performance Goals**: lists render < 1 s on 4G; send acknowledged < 3 s; brief snapshot built within
5 min of configured time

**Constraints**: German default, English selectable, no missing or untranslated catalogue entries;
offline counts/receipts/edits; idempotent send; no sign-in (single business
per installation) but a PIN gate on every route, PIN hashed with scrypt, 5-try lockout; contact details encrypted at rest; every on-hand change audited; 44 px touch targets, 4.5:1 contrast

**Scale/Scope**: one business and location per installation; ~3–10 suppliers and 20–200
products; ~13 screens; pilot of 10–20 businesses

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Owner stays in control | No auto-send; `POST /orders/:id/send` requires an `Idempotency-Key`; lines lock on Sent; preview endpoint returns exact text | Pass |
| II. Stock is an audited ledger | All on-hand writes go through `applyStockChange()` that inserts a `stock_movement` in the same transaction; `send_attempt` stores body/channel/recipient; soft deletes | Pass |
| III. Phone-first offline PWA | Serwist SW + manifest; Dexie outbox for counts, receipts, line edits with client-generated IDs; send disabled offline | Pass |
| IV. Test-first business rules | `src/domain/` has zero framework/DB imports; one test per rule and per spec acceptance criterion written first | Pass |
| Constraints: single business, PIN access (1.3.x) | One `business` row per installation, no auth library or user tables; Next.js middleware requires a `device_unlock` cookie on every page and API route except `/unlock`, `/api/unlock`, `/api/i18n/*`, `/api/webhooks/*` and static PWA assets; PIN hashed with Node's built-in scrypt (no new dependency); `unlock_attempt` lockout; HTTPS | Pass |
| V. Simple stack | One Next.js app + one worker entrypoint from the same package; pg-boss uses the same Postgres (no Redis) | Pass |
| VI. Bilingual by default | next-intl with `messages/de.json` and `messages/en.json`; default locale `de`; `npm run i18n:check` fails CI on missing/extra keys and on unlisted German values identical to English, and an ESLint rule fails on inline literals in components; formatting via `Intl` in the active locale; supplier `language` drives the order message | Pass |

Post-design re-check (after Phase 1): Pass. No violations; Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-stock-reordering-mvp/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── openapi.yaml
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks output
```

### Source Code (repository root)

```text
src/
├── app/                     # Next.js App Router
│   ├── unlock/              # PIN screen (outside the (app) group)
│   ├── setup/               # two-step setup after the first unlock (outside the (app) group)
│   ├── (app)/brief/         # Brief tab (default route)
│   ├── (app)/stock/         # list, item, count, product form
│   ├── (app)/orders/        # list, review, receive
│   ├── (app)/suppliers/     # list, supplier, supplier form
│   ├── (app)/settings/      # setup fields, alerts, language, notifications, PIN, Lock, run setup again
│   ├── api/                 # REST route handlers (contracts/openapi.yaml)
│   ├── manifest.ts
│   └── sw.ts                # Serwist service worker
├── domain/                  # pure rules: low, autoAdd, edit, send guard, receive, brief facts
├── i18n/                    # next-intl config, locale resolution, number/date helpers, formatters
├── messages/                # de.json (source of truth), en.json
├── server/
│   ├── db/                  # Drizzle schema, migrations, client
│   ├── services/            # stock, orders, suppliers, brief (transactions + domain calls)
│   ├── channels/            # email.ts, whatsapp-link.ts, whatsapp-cloud.ts (interface Channel)
│   ├── messages/            # order message, brief summary and push text renderers per locale
│   ├── push/                # web-push wrapper
│   ├── alerts/              # send-failure alerts only (not the brief): alert channel (email/WhatsApp) + push, with fallback
│   ├── crypto/              # AES-GCM field encryption for contacts
│   ├── access/              # PIN hash/verify, device unlocks, lockout
│   └── business.ts          # getBusiness(): the installation's single business row
├── middleware.ts            # PIN gate for pages and API routes; redirects pages to /setup until setup is complete
├── client/
│   ├── outbox/              # Dexie outbox + sync loop
│   └── components/          # Classical design system components
└── worker/
    └── index.ts             # pg-boss: brief scheduler, nightly estimate, send retries

tests/
├── unit/                    # domain rules + acceptance criteria + i18n catalogue parity
├── integration/             # route handlers against Postgres
└── e2e/                     # Playwright journeys, run in de and en via a locale fixture (PATCH /settings)

docker/
├── Dockerfile
└── compose.yaml             # app, worker, postgres, mailpit
```

**Structure Decision**: single project (web app + worker) because UI and API share types and the
domain module, and the constitution requires one codebase. The worker is a second entrypoint
(`src/worker/index.ts`) built from the same image.

## Complexity Tracking

No violations.
