# Quickstart: validate spec 001

> **Shipped, no longer updated.** Parts of this are out of date (one business per installation,
> setup screens, `PANTRY_PIN`, the Classical design). See the note at the top of [spec.md](./spec.md),
> and `docs/` and `docs/adr/` for how things work now.

## Prerequisites

- Docker with Compose v2
- Node.js 22 (only for running tests outside containers)

## Run

```bash
cp .env.example .env            # set PANTRY_DATA_KEY and VAPID keys (PINs are set per business in the admin panel, see docs/admin-panel.md)
docker compose -f docker/compose.yaml up --build
# app:     http://localhost:3000
# mailpit: http://localhost:8025  (catches supplier emails)
npm run db:seed                 # optional: the prototype's 4 suppliers and 13 products
```

## Automated checks

```bash
npm run typecheck && npm run lint
npm run i18n:check              # de/en catalogues: identical keys and placeholders, no untranslated German
npm run test:unit               # domain rules + acceptance criteria AC1–AC8
npm run test:integration        # API against Postgres (contracts/openapi.yaml)
npm run test:e2e                # Playwright, iPhone viewport, each journey in de and en
```

## Manual validation scenarios

1. **First open (German)**: open the app with the browser set to English → the German PIN screen
   ("PIN eingeben") shows; enter a wrong PIN → "Falsche PIN"; enter `PANTRY_PIN` → no sign-in and
   setup step 1 "Ihr Betrieb": tap Weiter with empty fields → each is marked Pflichtfeld; fill business
   name, Deutsch, Europe/Berlin, 06:15, alerts by email (Mailpit address), contact person and delivery
   address → step 2 "Ihre Lieferanten": add one email and one WhatsApp supplier (asks for the business
   WhatsApp number) → Start → German Brief with an empty state → add a product → it shows on Stock.
1a. **PIN lockout and lock**: in a private window enter five wrong PINs → "Zu viele Versuche…"
   with the wait time; Settings → Sperren (Lock) → PIN screen; Settings → change PIN → the other
   browser is locked. Forgotten PIN: `docker compose -f docker/compose.yaml exec app npm run pin:reset`.
2. **Auto draft (AC1)**: product min 10, max 20; save count 9 → Orders shows the supplier ready
   with a line of 20; Stock → At minimum lists it.
3. **Removal sticks (AC2)**: remove that line with × → save count 8 → line stays off.
4. **Email send (AC4 variant)**: tap Send by email → exactly one email in Mailpit with the
   documented text; order shows Sent and lines are read-only. Double-tap does not send twice.
5. **WhatsApp link**: supplier on WhatsApp → Send opens `wa.me/…` with the message; confirm →
   order Sent.
6. **Receive (AC5, AC6)**: receive a 36 L line at 30 → on hand +30, line shows −6; receive the
   rest → order Received, supplier has no draft.
7. **Morning brief (in app only)**: set brief time to two minutes from now → after it passes, Mailpit
   has no brief email and no push or WhatsApp was sent; the Brief shows low items, ready orders and
   on the way. With nothing low and no draft ready, the Brief reads "Heute ist nichts zu bestellen."
   (English: "Nothing to order today."). Open Stock, close and reopen the app (or return after more
   than 5 minutes) → the Brief shows first. Force a send failure → the failure alert still arrives
   by email/push and opens the order.
8. **Language**: Settings → Sprache → English → every screen is English at once; open the app in a
   second browser → also English. Enter `1,5` and `1.5` on the count keypad in both languages →
   both read as 1.5, shown as `1,5` (de) and `1.5` (en).
9. **Supplier order language**: app in German, supplier language English → order review is German,
   the message preview and the sent email are English; the subject reads "Order from … – …".
   Switch the supplier to German → the preview reads "Hallo …, Bestellung von …" with `1,5`, and the
   subject reads "Bestellung von … – 06.11.2026".
10. **Offline**: go offline in devtools → save a count and receive a line → reconnect → both
   synced, one stock movement each.

Data model: [data-model.md](./data-model.md). API: [contracts/openapi.yaml](./contracts/openapi.yaml).
