# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Café owners and managers who run stock and supplier orders themselves. They use the app mostly on a phone, often in a busy kitchen or storeroom, in short sessions. Job: see what is running low, and re-order it from the right supplier with minimal effort.

## Product Purpose
Pantry is a minimum-stock re-ordering app. The owner sets a minimum level per product, sees what has fallen below it, and sends supplier orders. Success is that nothing runs out and ordering takes a minute, not an evening.

## Positioning
Min-stock re-ordering only: no full inventory management, no POS integration. Low stock leads directly to a ready-to-send order per supplier (email or WhatsApp).

Three helpers exist to cut typing, not to widen the scope: an **Ask** tab (a conversational assistant, by voice or text, that answers stock questions and proposes count changes the owner confirms), **read-aloud** (the morning brief spoken in the app language), and **count from photo** (photograph a handwritten count sheet and review each line before it is saved).

## Operating Context
- Daily rhythm: a morning brief summarises what to order today. It lives in the app only and is never sent by email, WhatsApp or push. The app opens on the Brief on every launch (and after 5+ minutes in the background).
- Failure alerts (an order not delivered) are the only outbound notifications, by email/WhatsApp and push.
- One deployment serves several businesses. Each business is set up by the operator in the admin
  panel and unlocked with its own shared 6-digit PIN; the café app has no user accounts.
- Works offline (outbox syncs later); installable as a PWA.

## Capabilities and Constraints
- Next.js, React, Tailwind, next-intl, Postgres; PWA with service worker.
- Outside services, server-side only and optional: Google Cloud Vision (text from count-sheet photos), OpenAI (matching sheet lines to products) and ElevenLabs (the Ask voice). Without their keys the related feature is unavailable and the rest works. Count-sheet photos are sent for processing and are not stored.
- German is the default language, English is supported. All copy goes through message catalogues with de/en parity; no literal text in JSX.
- Mobile-first: usable at 320px, touch targets at least 44px.
- Empty brief reads "Nothing to order today." / "Heute ist nichts zu bestellen."

## Evidence on Hand
Specs in `specs/001-stock-reordering-mvp/`; feature docs in `docs/` (Ask, read-aloud, count from photo, admin panel). No customer testimonials, metrics or brand assets exist; do not invent them.

## Product Principles
1. Answer "what do I need to order?" before anything else.
2. Fast and thumb-friendly: one-handed, short sessions, little typing.
3. Quiet by default: no notification noise; only real failures interrupt.
4. German and English are equal citizens.
5. Works with bad connectivity.
6. The owner has the last word: nothing read from a photo or suggested by the assistant is saved or sent until the owner has reviewed it.

## Accessibility & Inclusion
Readable at small sizes, large touch targets, labels on all fields, required fields clearly marked, correct `lang` attribute per language.
