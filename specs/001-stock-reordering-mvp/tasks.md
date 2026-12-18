---
description: "Task list for spec 001: minimum-stock re-ordering MVP (German default, English)"
---

# Tasks: Minimum-Stock Re-ordering MVP

**Input**: Design documents from `/specs/001-stock-reordering-mvp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/openapi.yaml

**Tests**: Required. Constitution principle IV makes tests for business rules and acceptance
criteria mandatory and written before implementation. Principle VI requires the i18n parity check
to run in CI from the first screen onward.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: US1–US9 from spec.md; US9 (PIN access) is built in Phase 2 without a story tag because every screen depends on it
- Every UI task uses catalogue keys from `messages/de.json` (source) and `messages/en.json`; no
  literal text in components.

---

## Phase 1: Setup

- [X] T001 Scaffold Next.js 16 + TypeScript strict app at repo root (`package.json`, `tsconfig.json`, `src/app/`)
- [X] T002 [P] Configure ESLint, Prettier and `npm run typecheck|lint` scripts
- [X] T003 [P] Add Tailwind CSS 4 with Classical tokens and fonts in `src/app/globals.css`
- [X] T004 [P] Add Vitest config with unit and integration projects in `vitest.config.ts`
- [X] T005 [P] Add Playwright config with iPhone viewport and an app-language project matrix (de, en) in `playwright.config.ts`, plus a fixture in `tests/e2e/fixtures/locale.ts` that unlocks with the test PIN through `POST /unlock` (T031), seeds a completed setup straight into the business row (so story tests do not depend on the setup UI; only T044 starts from a fresh installation) and sets the project's language through `PATCH /settings` (T024) before each test; browser `locale` stays `en-US` in both projects because the app ignores it
- [X] T006 Create `docker/Dockerfile` (multi-stage, app + worker targets) and `docker/compose.yaml` (app, worker, postgres:16, mailpit)
- [X] T007 [P] Add `.env.example` (`DATABASE_URL`, `PANTRY_PIN`, `PANTRY_DATA_KEY`, VAPID keys, SMTP, webhook secrets) and typed env loader in `src/server/env.ts`
- [X] T008 [P] Add GitHub Actions CI running typecheck, lint, `i18n:check`, unit, integration (Postgres service) and e2e in `.github/workflows/ci.yml`
- [X] T009 [P] Set up next-intl: `src/i18n/config.ts` (locales `de`,`en`, default `de`), `src/i18n/request.ts`, empty `messages/de.json` and `messages/en.json`
- [X] T010 [P] `scripts/i18n-check.ts` comparing keys and ICU placeholders of both catalogues and failing on German values identical to English unless listed in `messages/same-in-both.json` (`npm run i18n:check`), with tests in `tests/unit/i18n-check.test.ts`
- [X] T011 [P] ESLint rule/config banning literal text in JSX outside catalogue calls

## Phase 2: Foundational (blocks all stories)

- [X] T012 Drizzle schema for all entities in `src/server/db/schema.ts` per data-model.md (single `business` row incl. `locale`, `pin_hash`, alert channel/email, encrypted `whatsapp`, `contact_person`, `delivery_address`, `setup_completed_at`; `brief.alerted_at/alert_via`; `device_unlock`, `unlock_attempt`; no `business_id` columns and no user tables; `supplier.language`, `order.message_locale`, `brief.facts/locale`, language-neutral `brief.payload`, `business.whatsapp_cloud.templates`); first migration inserts the business row with defaults (empty names, `Europe/Berlin`, 06:15, `de`)
- [X] T013 [P] Decimal helper (parse, add, compare, round 1 dp) in `src/domain/decimal.ts` with tests in `tests/unit/decimal.test.ts`
- [X] T014 [P] Locale-aware number, quantity and date/time formatting and parsing (accepts `,` and `.`; de `1,5`, 24 h, `06.11.2026`; en (en-GB) `1.5`, 24 h, `06/11/2026`) in `src/i18n/format.ts` with tests in `tests/unit/format.test.ts`
- [X] T015 [P] AES-GCM field encryption in `src/server/crypto/fields.ts` with tests
- [X] T016 Locale resolution: `business.locale` → `de`, ignoring `Accept-Language`, in `src/i18n/resolve.ts` with tests in `tests/unit/locale-resolve.test.ts`
- [X] T017 `getBusiness()` returning the installation's single business row, used by every service, route handler and the worker, with tests, in `src/server/business.ts`
- [X] T018 [P] Error envelope with stable `code` and `message` rendered in `business.locale`, plus Zod validation helpers, in `src/server/http.ts`
- [X] T019 `getTranslator(locale)` helper usable in route handlers and the worker, in `src/server/messages/translator.ts`
- [X] T020 `applyStockChange()` writing product.on_hand and stock_movement in one transaction in `src/server/services/stock.ts`
- [X] T021 [P] App shell: 5-tab bottom nav (Brief, Stock, Orders, Suppliers, Settings; the design's Ask tab is deferred), headers, Classical components (Button, Stepper, ListRow, Tag, Keypad with decimal comma/point) in `src/client/components/`, all text via catalogue
- [X] T022 [P] Integration test harness creating a fresh schema per test file, with helpers for an unlocked device cookie and a completed-setup business row, in `tests/integration/setup.ts`
- [X] T023 [P] Integration tests for `GET`/`PATCH /settings` locale (only `de`/`en`, stored on the business so every client sees it) and `GET /i18n/:locale` in `tests/integration/locale.test.ts`
- [X] T024 `GET /settings` and `PATCH /settings` route handlers (locale for now; other fields added in T076) updating `business.locale` in `src/app/api/settings/`
- [X] T025 [P] `GET /i18n/:locale` catalogue endpoint with cache headers and version in `src/app/api/i18n/[locale]/`
- [X] T026 Language switch component (applies without reload) on a first Settings screen in `src/app/(app)/settings/`, all text via catalogue
- [X] T027 [P] Unit tests for PIN rules (4–8 digits, scrypt hash and verify, 5 failures → 15 min lockout per device and per IP, 30-day unlock expiry, PIN change locks other devices) in `tests/unit/access.test.ts`
- [X] T028 Access service: scrypt PIN hashing, `device_unlock` tokens (random token in httpOnly Secure SameSite=Strict `pantry_device` cookie, SHA-256 stored), `unlock_attempt` lockout, Lock and PIN change, in `src/server/access/`
- [X] T029 Startup PIN check (hash `PANTRY_PIN` into `business.pin_hash` when empty; refuse to start with neither) and `npm run pin:reset` in `scripts/pin-reset.ts`
- [X] T030 PIN gate in `src/middleware.ts`: every page and API route needs a valid device unlock except `/unlock`, `/api/unlock`, `/api/i18n/*`, `/api/webhooks/*` and static PWA assets; pages redirect to `/unlock?next=…`, API returns 401 `locked`
- [X] T031 `POST /unlock`, `POST /lock` and `PUT /settings/pin` with integration tests (wrong PIN 401 with attempts left, 429 with `retry_after`, cookie set and cleared, other devices locked after a change, every other route 401 when locked) in `tests/integration/access.test.ts`
- [X] T032 [P] PIN screen in `src/app/unlock/`: number pad with masked dots, "PIN eingeben"/"Enter PIN", "Falsche PIN"/"Wrong PIN", lockout message with minutes, all from the catalogue in `business.locale`, returns to `next` after unlocking
- [X] T033 E2E PIN journey in de and en (German PIN screen with browser in English, wrong PIN, lockout, unlock lands on the requested screen, Lock) in `tests/e2e/pin.spec.ts`

**Checkpoint**: a locked device sees the German PIN screen; the right PIN opens the German app (no sign-in); nothing is reachable without the PIN; the language can be switched to English and back in Settings, schema migrated, app shell renders, `i18n:check` passes in CI.

## Phase 3: US1 Set up the business, suppliers and products (P1) 🎯 MVP

**Independent test**: fresh installation → PIN → setup (business, suppliers) → Start → add product → visible on Stock.

- [X] T034 [P] [US1] Integration tests for `/suppliers` (contact required per channel, E.164, email, `language` default `de`) in `tests/integration/suppliers.test.ts`
- [X] T035 [P] [US1] Integration tests for `/products` CRUD, validation and soft delete in `tests/integration/products.test.ts`
- [X] T036 [US1] Supplier service and routes `src/server/services/suppliers.ts`, `src/app/api/suppliers/**`
- [X] T037 [US1] Product service and routes `src/server/services/products.ts`, `src/app/api/products/**`
- [X] T038 [P] [US1] Suppliers tab, Supplier screen, Supplier form (incl. order language picker) in `src/app/(app)/suppliers/`
- [X] T039 [P] [US1] Product form and Item screen with steppers in `src/app/(app)/stock/`
- [X] T040 [P] [US1] Integration tests for `POST /setup/complete` and `PATCH /settings` validation (each required field, alert email when alerts by email, E.164 WhatsApp number when alerts by WhatsApp or any WhatsApp supplier, re-run keeps values) in `tests/integration/setup-flow.test.ts`
- [X] T041 [US1] Setup service and `POST /setup/complete`; setup fields in `GET`/`PATCH /settings`; supplier save asks for the business WhatsApp number when switching to WhatsApp without one, in `src/server/services/setup.ts`, `src/app/api/setup/`
- [X] T042 [US1] Extend the gate (T030) so unlocked pages redirect to `/setup` while `setup_completed_at` is null, and build the setup page in `src/app/setup/` per the updated design (language choice applies at once; re-run saves only on Continue/Start; "Optional" listed in `messages/same-in-both.json`): progress bars and "Schritt 1 von 2"/"Step 1 of 2"; step 1 "Ihr Betrieb"/"Your business" (business name, Deutsch/English, time zone, brief time, "So erreichen wir Sie"/"How to reach you" Email/WhatsApp with email and WhatsApp number, contact person, delivery address; Required/Optional tags, missing fields marked); step 2 "Ihre Lieferanten"/"Your suppliers" with Email/WhatsApp toggle per supplier and Add a supplier; Weiter/Continue and Start; all text from the catalogue
- [X] T043 [US1] Empty states on Brief, Stock and Suppliers with actions to add the first supplier and product, in `src/app/(app)/`
- [X] T044 [US1] E2E first-open journey in de and en (PIN → setup with validation errors → step 2 suppliers → Start → empty states → product → Stock; run setup again from Settings) in `tests/e2e/first-open.spec.ts`

## Phase 4: US2 Count stock and see what is low (P1)

**Independent test**: save a count below minimum → product first in Stock, under At minimum.

- [X] T045 [P] [US2] Unit tests for low, days_left and sort ratio in `tests/unit/stock-rules.test.ts`
- [X] T046 [US2] Implement `src/domain/stock.ts` (low, daysLeft, sortKey)
- [X] T047 [US2] `POST /products/:id/counts` returning variance, with tests in `tests/integration/counts.test.ts`
- [X] T048 [P] [US2] Stock list with filters and On order tag in `src/app/(app)/stock/page.tsx`
- [X] T049 [P] [US2] Count screen with decimal keypad (comma or point) and variance in `src/app/(app)/stock/[id]/count/`

## Phase 5: US3 Auto drafts (P1)

**Independent test**: count below minimum → line at max order on supplier draft.

- [X] T050 [P] [US3] Unit tests for rules 2, 3, 4, 5, 11, 12 and max-order sync, plus AC1, AC2, AC3, AC8 in `tests/unit/reorder-rules.test.ts`
- [X] T051 [US3] Implement `src/domain/reorder.ts` (evaluateProduct → actions on drafts)
- [X] T052 [US3] Order service applying domain actions inside stock/product transactions in `src/server/services/orders.ts`
- [X] T053 [US3] Routes `GET /orders`, `GET /orders/:id`, `POST /orders/:id/lines`, `PATCH /orders/:id/lines/:lineId` with tests in `tests/integration/orders-draft.test.ts`
- [X] T054 [P] [US3] Orders tab and Order review screen (−/+, ×, Add from supplier) in `src/app/(app)/orders/`

## Phase 6: US4 One-tap send (P1)

**Independent test**: send an email draft → one email in Mailpit, order Sent and locked.

- [X] T055 [P] [US4] Unit tests for message rendering in de ("Hallo …, Bestellung von … zur Lieferung …: • … Lieferadresse: … Danke, {contact person}", `1,5`) and en ("Hi …, order from … for delivery …: • … Deliver to: … Thanks, {contact person}", `1.5`) per FR-009 (bullet list, units and delivery text as typed), email subject per FR-011 in both languages, and send guard (rule 8, plus setup complete) in `tests/unit/message.test.ts`
- [X] T056 [US4] `src/domain/message.ts` and `Channel` interface in `src/server/channels/types.ts`; message text from the catalogue in `supplier.language`
- [X] T057 [P] [US4] Email channel (Nodemailer, reply-to the business alert email when set, subject "Bestellung von … – 06.11.2026" / "Order from … – 06/11/2026" by `supplier.language`) in `src/server/channels/email.ts`
- [X] T058 [P] [US4] WhatsApp deep-link channel in `src/server/channels/whatsapp-link.ts`
- [X] T059 [US4] Idempotency store and `POST /orders/:id/send` (row lock, snapshot incl. `message_locale`, send_attempt, enqueue) with tests incl. AC4, double-submit and 409 when setup is not complete in `tests/integration/send.test.ts`
- [X] T060 [US4] Send buttons on Orders list and Order review with message preview in the supplier's language, disabled while sending/offline; Change link to the supplier's channel settings, as in the design
- [X] T061 [US4] E2E daily ordering journey in de and en in `tests/e2e/send.spec.ts`

## Phase 7: US5 Receive (P1)

**Independent test**: receive a line at a different quantity → stock rises, difference shown.

- [X] T062 [P] [US5] Unit tests for rule 9, AC5, AC6 in `tests/unit/receive.test.ts`
- [X] T063 [US5] `src/domain/receive.ts` and receive service using `applyStockChange()`
- [X] T064 [US5] `POST /orders/:id/lines/:lineId/receive` and `POST /orders/:id/receive` with tests in `tests/integration/receive.test.ts`
- [X] T065 [P] [US5] Receive screen (per line −/+, Receive, Receive all/remaining) in `src/app/(app)/orders/[id]/receive/`

## Phase 8: US8 German and English, complete and verify (P1)

**Independent test**: fresh installation is German; switching to English changes every screen at once and
persists across devices; a German app can send an English order.

- [X] T066 [P] [US8] Translate all screens and messages: complete `messages/de.json` and `messages/en.json` for every key used so far; fix any key reported by `i18n:check`
- [X] T067 [P] [US8] Per-locale manifest (`name`, `short_name`, `description`, `lang`) in `src/app/manifest.ts`
- [X] T068 [US8] E2E: browser set to English still starts German; switch to English; a second browser also opens in English; `1,5` and `1.5` both parse, in `tests/e2e/language.spec.ts`
- [X] T069 [US8] E2E: German app with English supplier previews and sends the English message, in `tests/e2e/order-language.spec.ts`

## Phase 9: US6 Morning brief, alerts and push (P1)

**Independent test**: one low product and one sent order → trigger brief → alert email (or WhatsApp) and push sent, lists shown, in
the owner's language.

- [X] T070 [P] [US6] Unit tests for brief facts, reason codes, summary and reason rendering in de and en, and derived usage in `tests/unit/brief.test.ts`
- [X] T071 [US6] `src/domain/brief.ts` (facts, three lists with language-neutral reason codes and parameters) and `src/domain/usage.ts`; summary, reasons and push text rendered by `src/server/messages/brief.ts` from the catalogue
- [X] T072 [US6] pg-boss worker with `brief:tick` (5 min, per-business local time, unique per local date) in `src/worker/`
- [X] T073 [US6] Web Push: VAPID config, `POST /push/subscriptions`, sender in `src/server/push/` (brief push body = `brief.summary` built in `business.locale` in the same job; other pushes rendered at send time in the current `business.locale`)
- [X] T074 [US6] Alerts service in `src/server/alerts/`: brief and send-failure alerts to `alert_channel` (email via Nodemailer with subject "Morgenbericht …"/"Morning brief …" and failure text per FR-034; WhatsApp via Cloud API template `owner_alert_de`/`owner_alert_en` when `templates.owner_alert[locale]` is approved), fallback to email then push-only with `brief.alert_via` and a Settings notice, push in addition; with tests in `tests/unit/alerts.test.ts`
- [X] T075 [US6] `GET /brief/today` and Brief tab with At or below minimum (See all with reasons), Ready to send, On the way; summary and reasons re-rendered from `facts`/`payload` in the current locale
- [X] T076 [P] [US6] Settings (extends the screen from T026 and `PATCH /settings` from T024): business name heading, "How ordering works" text, all setup fields (business name, time zone, brief time, alert channel with email and WhatsApp number, contact person and delivery address under "Supplier orders"), alert fallback notice, nightly estimate toggle, enable notifications, "Run setup again", change PIN (current PIN first, via T031) and Lock this device
- [X] T077 [US6] Nightly estimate job (off by default) writing `estimate` movements and re-running rule 2
- [X] T078 [US6] Integration test for brief tick timing across time zones, alert channel and fallback, and alert/push language in `tests/integration/brief.test.ts`

## Phase 10: PWA and offline (cross-story, P1 per FR-017/FR-018)

- [X] T079 Serwist service worker (precache shell, PIN screen and both catalogues; no cached data served once locked), icons, install hint for iOS, notification click opens `/unlock?next=/brief` when locked, in `src/app/sw.ts`
- [X] T080 Dexie outbox with client mutation IDs for counts, receipts, line edits and language change; replay on reconnect, pausing on 401 `locked` until the PIN is entered, in `src/client/outbox/`
- [X] T081 Server dedupe on `client_mutation_id` and 409 handling for edits to sent orders
- [X] T082 E2E offline count, receive and language switch in `tests/e2e/offline.spec.ts`

## Phase 11: US7 Delivery status and history (P2)

- [X] T083 [P] [US7] Email webhook (signed) updating send_attempt and order.delivery_status in `src/app/api/webhooks/email/`
- [X] T084 [US7] Failure banner with Retry and Send another way; alert on failure through the alerts service (T074) in the owner's language; `POST /orders/:id/send/retry`
- [X] T085 [P] [US7] Supplier history with ordered vs received in `src/app/(app)/suppliers/[id]/history/`
- [X] T086 [US7] WhatsApp Cloud API channel and webhook, choosing template `supplier_order_de` or `supplier_order_en` by supplier language and falling back to the deep link when `business.whatsapp_cloud.templates[language]` is not approved, with tests, in `src/server/channels/whatsapp-cloud.ts`

## Phase 12: Polish

- [X] T087 [P] Accessibility pass in both languages: 44 px targets, contrast, stepper labels (de "Eins mehr"/"Eins weniger", en "One more"/"One fewer"), `lang` attribute follows locale, screen reader checks
- [X] T088 [P] Check long German strings do not overflow buttons, tabs or list rows at 320 px width
- [X] T089 [P] Seed script with the prototype's sample suppliers and products in `scripts/seed.ts`
- [X] T090 Performance check: lists < 1 s on throttled 4G in Playwright; PIN unlock < 5 s (SC-009)
- [X] T091 Run quickstart.md scenarios end to end and update README (both languages' usage notes, setting `PANTRY_PIN`, resetting a forgotten PIN with `pin:reset`, and serving over HTTPS)

## Phase 13: Revision 2026-11-08, brief in the app only (US6)

Owner decision: the morning brief is shown only in the app and is never sent by email, WhatsApp or
push; the app opens on the Brief every time (FR-014, FR-014a). Send-failure alerts are unchanged.
T070–T078 describe the earlier alerting design; these tasks supersede the alert parts of T073, T074, T076 and T078.

- [X] T092 [US6] Tests first: `brief:tick` still builds one snapshot per local date but sends no email, WhatsApp or push (Mailpit empty, no alert or push call); `nothing_to_order` is true only when nothing is at minimum and no order is ready; brief tick timing tests kept, alert-channel and brief-alert-language assertions removed, in `tests/integration/brief.test.ts` and `tests/unit/brief.test.ts`
- [X] T093 [US6] Stop sending the brief: remove `sendBriefAlert`, `shouldAlert` and the alert/push call from `runBriefTick`; drop `brief.alerted_at`, `alert_via`, `pushed_at` with a Drizzle migration; remove brief email/push renderers and the catalogue keys `briefText.pushTitle`, `emailSubject`, `emailLink`; keep `deliverOwnerAlert` for send-failure alerts only
- [X] T094 [US6] "Nothing to order today." / "Heute ist nichts zu bestellen.": catalogue key `brief.nothingToOrder` in both languages, `nothing_to_order` flag on `GET /brief/today`, Brief screen shows it in place of the At minimum and Ready to send lists (On the way unchanged); E2E in both languages in `tests/e2e/brief.spec.ts`
- [X] T095 [US6] Open on the Brief every time (FR-014a): `/`, `start_url` and the unlock default go to `/brief`; explicit `next` links (send-failure alert order link) keep their target; `ResumeToBrief` client component in the app layout returns to `/brief` after more than 5 minutes hidden, except on screens opened from an explicit link or with unsaved input; unit test for the timing rule and E2E for launch and resume, in `tests/e2e/brief.spec.ts`
- [X] T096 [P] [US6] Copy and settings: alert settings and the WhatsApp fallback note refer to send-failure alerts only (no mention of the brief being sent); remove "brief" from notification explanations; `i18n:check` passes
- [X] T097 [P] [US6] Update README usage notes (both languages) and re-run quickstart scenario 7

## Dependencies

- Setup → Foundational → US1 → US2 → US3 → US4 and US5 (parallel) → US8 → US6 → PWA/offline → US7 → Polish.
- i18n plumbing (T009–T011, T014, T016, T019) and the language setting (T023–T026) are foundational, so every story is built and tested in both languages from the start: every later UI task adds its keys to
  both catalogues as it goes, and US8 (Phase 8) completes and verifies them rather than doing
  all the translation at the end.
- US3 depends on US2's count route; US4 and US5 depend on US3's order service; US6 uses the
  foundational translator (T019) and the catalogue entries completed in US8 (T066).
- PIN access (T027–T033) is foundational: every later route and screen sits behind the gate from the start.
- Setup (T040–T042) uses the supplier service (T036) for step 2; T042 adds the `/setup` redirect to the PIN gate, so Phase 2 opens the app straight after the PIN.
- Owner alerts (T074) now cover send failures only (Phase 13); they reuse the email channel (T057); WhatsApp alerts only work once the WhatsApp Cloud API channel (T086) is in, and fall back to email or push before that.
- E2E tasks run in both languages from Phase 3 on (T044, T061) through the locale fixture (T005),
  which uses the foundational settings route (T024).
- The domain test tasks marked [P] in each story can be written in parallel with that story's UI tasks.

## Parallel examples

- US1: T034, T035, T038, T039 together after T036/T037 interfaces are agreed.
- US4: T057 and T058 alongside T055.
- Foundational: T023 and T025 together; T027 and T032 alongside T028; US8: T066 and T067 together.

## Implementation strategy

1. **MVP**: Phases 1–10 = F1–F10 with email and WhatsApp deep link, setup, the morning brief with email alerts and push
   (pulled forward from the PRD's beta because the owner wants re-order alerts in the brief),
   German default with English, all eight acceptance criteria green and `i18n:check` green.
2. **Next**: Phase 11 (send status, history, WhatsApp Cloud API) once the WhatsApp Business
   account and German and English templates are approved.
3. Each phase ends with a demoable checkpoint and its own pull request.
