<!--
Sync Impact Report
- Version change: 1.3.0 → 1.3.1 (PATCH: design reference names the updated prototype of 2026-11-08)
- Earlier (1.3.0): MINOR, Technology & Security Constraints changed
- Changed: access is now protected by one installation PIN (hashed, per-device unlock, lockout
  after wrong attempts) instead of relying only on deployment-level restriction.
- Templates: spec 001 spec, plan, research, data model, contract, tasks, quickstart updated.
- Earlier (1.2.0):
- Changed: removed email magic-link sign-in and per-business query scoping; one installation now
  serves one business with no user accounts, and access is restricted at the deployment level.
  Principle VI wording "new account" → "new installation".
- Templates: spec 001 spec, plan, research, data model, contract, tasks, quickstart updated.
- Earlier (1.1.0): VI. Bilingual by Default (German default, English)
- Earlier (1.0.0): I. Owner Stays in Control; II. Stock Is an Audited Ledger;
  III. Phone-First, Offline-Tolerant PWA; IV. Test-First on Business Rules;
  V. Simple, Boring Stack
- Sections added: Technology & Security Constraints; Development Workflow
- Removed sections: none
- Deferred TODOs: none
-->

# Pantry Constitution

## Core Principles

### I. Owner Stays in Control

Pantry drafts re-orders; the owner sends them. No supplier message leaves the system without an
explicit owner action. Every draft shows the exact message text before it is sent. Sends are
idempotent: a repeated request with the same idempotency key MUST NOT produce a second message,
and a sent order's lines are locked.

Rationale: the product's trust model is "one tap, never zero taps". Duplicate or unapproved orders
cost the business real money.

### II. Stock Is an Audited Ledger

Every change to on-hand stock MUST be written as a stock movement (count, receipt, edit or
estimate) with before and after quantities, in the same database transaction as the change.
Every outbound message MUST store the exact body, channel and recipient used. Records that orders
refer to are soft-deleted, never hard-deleted.

Rationale: without till data, the ledger is the only way to explain why something was ordered.

### III. Phone-First, Offline-Tolerant PWA

The app is an installable Progressive Web App designed for a phone held in one hand on the floor.
Touch targets are at least 44 px, text contrast at least 4.5:1, and steppers carry accessible
labels. Counts, receipts and order edits MUST work offline and sync on reconnect; sending MUST
clearly require a connection. Lists render in under 1 second on a 4G connection.

Rationale: the target user runs a café from their phone, often in a basement storeroom.

### IV. Test-First on Business Rules (NON-NEGOTIABLE)

The re-order rules (low, auto add, no double ordering, removal suppression, receive, product move,
delete) live in a pure domain module with no framework or database imports, and every rule and
every acceptance criterion in the spec MUST have a failing test written before its implementation.
API routes get integration tests against a real Postgres. Key journeys get end-to-end tests.

Rationale: the business rules are small, precise and easy to break; they are the product.

### V. Simple, Boring Stack

One Next.js application (TypeScript, strict mode) serves the UI and the API, backed by one
Postgres database, run with Docker Compose. Background work (morning brief, nightly estimate,
delivery-status handling) runs in a worker process from the same codebase. New services,
queues or frameworks require a written justification in the plan's Complexity Tracking table.

Rationale: a single owner-operator product does not need a distributed system.

### VI. Bilingual by Default

The app ships in German and English, and German is the default for every new installation regardless
of browser language. No user-visible string is written inline in a component: all text comes from
a translation catalogue, a build check fails when a key exists in one language and not the other,
and dates, times and numbers are formatted for the selected language. A supplier's order language
is separate from the app language. Text the owner typed is never translated.

Rationale: the owner and their staff work in German, while suppliers and future users may need
English; a missing translation must be caught before release, not by a customer.

## Technology & Security Constraints

- Stack: TypeScript, Next.js (App Router), PostgreSQL, Docker / Docker Compose, PWA
  (service worker, web app manifest, Web Push), next-intl for translations.
- One installation serves one business. There is no sign-in and there are no user accounts.
  Access MUST require the installation PIN: every page and API route except the PIN screen,
  translation catalogue and signed webhooks checks for an unlocked device. The PIN is stored only
  as a salted slow hash, wrong attempts are rate-limited, and the app is served over HTTPS.
- Supplier contact details (phone numbers, emails) are encrypted at rest.
- Secrets come from environment variables only; nothing secret is committed.
- Messaging providers sit behind a channel interface (`email`, `whatsapp`) so the WhatsApp
  deep-link fallback and the WhatsApp Cloud API are interchangeable.

## Development Workflow

- Spec-driven: every feature goes specify → (clarify) → plan → tasks → implement using Spec Kit.
  Specs live in `specs/`, one directory per feature.
- Each pull request references its spec and tasks, passes type-check, lint, unit, integration
  and end-to-end tests in CI, and is reviewed by the owner before merge.
- Database changes ship as versioned migrations.
- The design reference is the Pantry PRD and Product Documentation v1.0 and the updated Pantry
  prototype (2026-11-08, with setup and Settings). Where the documentation and the prototype disagree, the documentation wins.

## Governance

This constitution overrides other conventions in the repository. Amendments are made by pull
request that updates this file, explains the change, and bumps the version: MAJOR for removing or
redefining a principle, MINOR for a new principle or section, PATCH for wording. Every plan
produced by `/speckit-plan` MUST pass the Constitution Check, and any deviation is recorded in
Complexity Tracking with a reason.

**Version**: 1.3.1 | **Ratified**: 2026-11-05 | **Last Amended**: 2026-11-08
