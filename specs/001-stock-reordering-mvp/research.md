# Research: Minimum-Stock Re-ordering MVP

> **Shipped, no longer updated.** Parts of this are out of date (one business per installation,
> setup screens, `PANTRY_PIN`, the Classical design). See the note at the top of [spec.md](./spec.md),
> and `docs/` and `docs/adr/` for how things work now.

## 1. Framework: Next.js 16 App Router with route handlers

- **Decision**: Next.js 16 App Router; REST API as route handlers under `src/app/api`, matching
  the documented endpoints; UI uses server components for first paint and client components with
  fetch for mutations so the offline outbox can replay the same HTTP calls.
- **Rationale**: owner asked for Next.js; a real REST surface (rather than server actions) is
  needed for idempotent replay from the service worker outbox and for webhooks.
- **Alternatives**: server actions only (not replayable offline); separate Express API (second
  service, violates principle V).

## 2. ORM and migrations

- **Decision**: Drizzle ORM with drizzle-kit migrations, postgres.js driver; `numeric(12,3)` for
  quantities, mapped to decimal strings and handled with a small decimal helper in the domain.
- **Rationale**: typed SQL close to the metal, lightweight in serverless and container builds,
  versioned SQL migrations.
- **Alternatives**: Prisma (heavier engine, weaker numeric ergonomics); Kysely (no schema-first
  migrations).

## 3. Background jobs and the morning brief

- **Decision**: pg-boss in a `worker` container. Every 5 minutes a `brief:tick` job finds
  businesses whose local brief time has passed today and no brief exists for today, builds it,
  and stores it; nothing is sent for the brief (it is in-app only, FR-014). Also `estimate:nightly` (00:30 local, when enabled) and
  `send:deliver` / `send:retry` jobs.
- **Rationale**: per-business time zones make one cron per business awkward; a tick with an
  idempotent "brief for (business, local date)" unique key is simple and self-healing.
- **Alternatives**: node-cron in the web process (lost on restarts, duplicates with replicas);
  Redis + BullMQ (extra service).

## 4. Brief summary text

- **Decision**: deterministic ICU templates from data, in `de` and `en` (stored facts and reason
  codes are language-neutral, so the Brief screen re-renders in the current locale): count of low items, suppliers with ready
  orders, earliest cutoff (as written), arrivals expected, and usage trend for items whose
  derived 7-day usage moved more than 25% versus the previous 7 days.
- **Rationale**: no language model dependency for v1; reproducible and testable.
- **Derived usage**: for each day, usage = (previous on hand + receipts) − next on hand, using
  count movements as anchors; days without counts fall back to daily_use. Same series feeds the
  14-day chart on the Item screen.

## 5. Messaging channels

- **Decision**: `Channel` interface `{ send(order, message): Promise<SendResult> }` (message already
  rendered in `supplier.language`) with
  implementations `email` (Nodemailer, SMTP; Mailpit in dev, Postmark/Resend SMTP in prod),
  `whatsapp_link` (returns a `wa.me/{number}?text=` URL; client opens it and confirms) and
  `whatsapp_cloud` (Meta Cloud API template `supplier_order_de` or `supplier_order_en` by
  `supplier.language`; enabled per business when configured, and per language only once that
  template is approved, otherwise that supplier falls back to `whatsapp_link`).
- **Rationale**: matches the release plan (deep link in alpha, Cloud API in beta) without
  changing order logic.
- **Delivery status**: email bounces via provider webhook `/api/webhooks/email`; WhatsApp via
  `/api/webhooks/whatsapp`; deep-link sends are recorded as `delivered: unknown` (owner confirmed).

## 6. Idempotent send

- **Decision**: `idempotency_key` table `key unique`, storing response; send runs in
  a transaction that locks the order row (`SELECT … FOR UPDATE`), checks status = draft, renders
  and snapshots the message, sets Sent, inserts `send_attempt`, then enqueues delivery.
- **Rationale**: prevents duplicate messages under double taps, retries and offline replays.

## 7. PWA, offline and push

- **Decision**: `@serwist/next` for the service worker (precache shell, stale-while-revalidate for
  GET lists); Dexie outbox storing mutations `{id, method, url, body, idempotencyKey}` replayed in
  order on `online`; Web Push with VAPID keys via `web-push`; manifest via `app/manifest.ts`.
- **Rationale**: standard, well-supported approach; iOS 16.4+ supports Web Push for installed PWAs.
- **Conflict rule**: counts are absolute (last write wins by `counted_at` client timestamp);
  receipts are per line and idempotent; draft edits are rejected with 409 if the order was sent
  meanwhile, and the client shows a notice.

## 8. No sign-in, one business per installation, PIN access

- **Decision**: no authentication and no user accounts (owner decision, 2026-11-07). One
  **Superseded by issue #1 (admin panel): one deployment now serves several businesses, every business-owned table carries `business_id`, and there is no `/setup` wizard or `PANTRY_PIN`; see `docs/admin-panel.md`.** Originally: installation serves one business: the first migration inserts a single `business` row with
  defaults (empty names, `Europe/Berlin`, 06:15, `de`), and `getBusiness()` returns it. Tables
  have no `business_id`. Setup (from the updated design, 2026-11-08) runs after the first unlock:
  `business.setup_completed_at` is null until `POST /setup/complete` validates the fields, and the
  middleware redirects pages to `/setup` until then.
- **Rationale**: the owner runs one café and asked for no sign-in; dropping auth removes
  the auth library, user tables, sign-in emails and tenant scoping.
- **PIN access (owner decision, 2026-11-08)**: one PIN (4–8 digits) per installation. The first
  PIN comes from the `PANTRY_PIN` environment variable: on start, if `business.pin_hash` is empty,
  it is hashed and stored; if both are empty the app refuses to start. Hashing uses Node's built-in
  `crypto.scrypt` with a random salt (no extra dependency). The right PIN creates a `device_unlock`
  row and sets an httpOnly, Secure, SameSite=Strict cookie holding a random token (only its SHA-256
  is stored), valid 30 days. `middleware.ts` checks the cookie on every page and API route except
  the PIN screen, `/api/unlock`, `/api/i18n/*`, `/api/webhooks/*` and static PWA assets; pages
  redirect to `/unlock?next=…`, API calls return 401 `locked`. Changing the PIN deletes every other
  `device_unlock`. Forgotten PIN: `docker compose exec app npm run pin:reset` prompts for a new
  PIN on the server.
- **Lockout**: `unlock_attempt` rows keyed by device cookie and by client IP; 5 failures in a row
  on either key block attempts for 15 minutes (HTTP 429 with `retry_after`). Per-key rather than
  global so a stranger can't lock the owner out.
- **Offline and push**: the service worker keeps working while the cookie is valid; the outbox
  pauses on 401 and resumes after unlocking. Notification clicks open `/unlock?next=/brief` when
  locked.
- **Consequence**: anyone who knows the PIN has full access; there is no per-person audit. Webhooks
  stay public but signed. Web Push needs HTTPS, so the deployment terminates TLS.
- **Alternatives**: magic-link sign-in with better-auth (previous plan; removed at the owner's
  request); deployment-only access restriction (previous assumption; replaced by the PIN, though
  a private network is still a sensible extra layer); WebAuthn passkeys (stronger, but more setup
  than the owner wants).

## 8a. Owner alerts

- **Decision** (revised 2026-11-08: the morning brief is no longer an alert; it is shown only in the
  app, so only send-failure alerts remain): an `alerts` service sends send-failure alerts to `business.alert_channel`
  through the same `Channel` interface as supplier orders: email via Nodemailer, WhatsApp via the
  Cloud API template `owner_alert_de` / `owner_alert_en` (WhatsApp needs a template for
  business-initiated messages; approval tracked in `business.whatsapp_cloud.templates.owner_alert`). If WhatsApp is chosen but not connected or the template is not
  approved, it falls back to email when `alert_email` is set, else push only; the fallback is
  shown in Settings (`alert_fallback`). Web Push is sent in addition.
- **Rationale**: the updated design asks "how to reach you" (email or WhatsApp); push alone is unreliable on iPhone without installing the app.
- **Alternatives**: push only (previous plan); WhatsApp deep link to the owner (impossible: deep
  links need a person to tap send).

## 9. Encryption at rest for contacts

- **Decision**: AES-256-GCM application-level encryption of `supplier.whatsapp`,
  `supplier.email` and `business.whatsapp` with a key from `PANTRY_DATA_KEY`; store ciphertext + IV; no search on them.

## 10. Internationalisation (German default, English)

- **Decision**: next-intl on the App Router with locales `de` (default) and `en`, no locale in the
  URL. The active locale is `business.locale` (default `de`), changed through the Settings switch;
  the client keeps the last known value so a switch made offline applies at once and syncs later.
  The browser's `Accept-Language` is deliberately ignored (FR-023). Messages use ICU syntax for
  plurals ("1 Artikel" / "3 Artikel") and are kept in `messages/de.json` and `messages/en.json`;
  German is the source of truth and a script `i18n:check` compares key sets and ICU placeholders
  in CI. It also fails when a German value equals its English value unless the key is listed in
  `messages/same-in-both.json`, so untranslated copies cannot pass (SC-008). An ESLint rule bans
  string literals in JSX text.
- **Server-side text**: the order message, email subject, brief summary and push text are produced
  by the same catalogue through a `getTranslator(locale)` helper usable outside React, so the worker
  and the API render text exactly as the UI does. Order messages use `supplier.language`; brief,
  push and failure alerts use `business.locale`.
- **Formatting**: dates, times and numbers use `Intl` with the active locale (`de-DE`: `06.11.2026`,
  24 h, `1,5`; `en-GB`: `06/11/2026`, 24 h, `1.5`), as in FR-024. The order message and subject use
  the supplier's language for formatting. Quantity input accepts `,` and `.`; the API always
  exchanges decimals as strings with a point (`"1.5"`), so locale only affects display and input.
- **PWA**: the manifest is generated per locale (`name`, `short_name`, `description`, `lang`) and
  the service worker caches both catalogues so a language switch works offline.
- **WhatsApp Cloud API**: one approved template per language (`supplier_order_de`,
  `supplier_order_en`), chosen by `supplier.language`; approval status per language is stored in
  `business.whatsapp_cloud.templates`, and an unapproved language uses the deep link, whose text is
  rendered from the catalogue.
- **E2E tests in both languages**: Playwright's browser `locale` cannot select the app language
  (it is ignored by design). The language setting (`PATCH /settings` and the switch) is built in
  the foundational phase, and a fixture sets `de` or `en` through that route; the browser locale stays `en-US` in every project so the tests also prove it is ignored.
- **Alternatives**: i18next (more moving parts for server rendering); locale-prefixed URLs
  (`/de/...`) (unneeded for a single-business app and complicates offline replay); browser-language
  detection (rejected: the owner wants German by default).

## 11. Design system

**Superseded by the redesign: the app now uses the warm, organic system in `DESIGN.md` (forest green,
ivory, terracotta) and six tabs including Ask.** Originally:

- **Decision**: Tailwind CSS 4 with tokens from the Classical system (Cormorant Garamond, Lora,
  accent #b68235, hairline rules, outlined buttons), tabular numerals for quantities, five-tab
  bottom navigation as in the prototype.

## 9a. Opening on the Brief every time (FR-014a)

- **Decision**: the PWA `start_url` and the app root `/` go to `/brief`; the PIN screen sends the
  owner to `/brief` unless it was reached from an explicit `next` link (send-failure alert, order
  link). A small client component in the app layout remembers when the page was hidden and, when it
  becomes visible again after more than 5 minutes, navigates to `/brief` unless the current screen
  was opened from an explicit link or has unsaved input (count pad, order edit).
- **Rationale**: iOS and Android restore the last screen when a PWA is resumed, so `start_url` alone
  does not guarantee the Brief; a short grace period avoids yanking the owner away when they switch
  to WhatsApp to copy a number and come straight back.
- **Alternatives**: redirect on every visibility change (loses the owner's place mid-task); only on
  cold start (misses resumes, the common case on a phone).
