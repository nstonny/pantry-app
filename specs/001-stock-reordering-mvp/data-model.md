# Data Model: Minimum-Stock Re-ordering MVP

> **Shipped, no longer updated.** Parts of this are out of date (one business per installation,
> setup screens, `PANTRY_PIN`, the Classical design). See the note at the top of [spec.md](./spec.md),
> and `docs/` and `docs/adr/` for how things work now.

All tables have `id uuid pk`, `created_at`, `updated_at`. One installation serves one business, so
there is no `business_id` column and no user or session tables. Quantities are `numeric(12,3)`.

## business (exactly one row, inserted by the first migration)
| Field | Type | Rules |
|---|---|---|
| name | text | default empty; required in setup; used in messages |
| time_zone | text | IANA zone, default `Europe/Berlin`; required in setup |
| alert_channel | enum `email`,`whatsapp` | default `email`; where send-failure alerts go (FR-034); the brief is in-app only |
| alert_email | text null | required when `alert_channel = email`; valid email; reply-to for supplier emails |
| whatsapp_enc | bytea null | business WhatsApp number, E.164 validated before encrypt; required when `alert_channel = whatsapp` or any supplier has `channel = whatsapp` |
| contact_person | text | default empty; required in setup; signs every supplier order |
| delivery_address | text | default empty; required in setup; printed on every supplier order |
| setup_completed_at | timestamptz null | null after the first unlock shows setup before the tabs (FR-001) |
| brief_time | time | default 06:15; required in setup |
| nightly_estimate | bool | default true (FR-021) |
| locale | enum `de`,`en` | default `de`; chosen in setup step 1; the app language: drives UI, brief summary, push text and failure alerts; changed in Settings via `PATCH /settings` |
| pin_lookup | text null, unique | keyed HMAC-SHA-256 of the 6-digit PIN (key derived from `PANTRY_DATA_KEY`); the PIN alone resolves the business, so it is unique across businesses (issue #1; supersedes `PANTRY_PIN`) |
| pin_hash | text | legacy scrypt hash of a pre-multi-business 4–8 digit PIN; cleared when a 6-digit PIN is set |
| deactivated_at | timestamptz null | set by the admin; devices are locked at once, data and PIN are kept |
| pin_changed_at | timestamptz | changing the PIN deletes every other `device_unlock` |
| whatsapp_cloud | jsonb null | phone number id + token ref when connected, plus `templates: { supplier_order: { de: 'approved'\|'pending', en: … }, owner_alert: { de: …, en: … } }`; a supplier-order language without an approved template falls back to the deep link (FR-012), an owner-alert language without one falls back to email or push (FR-034) |

## supplier
| Field | Type | Rules |
|---|---|---|
| name | text | required |
| lead_days | int ≥ 0, nullable | display only; null = unknown (hidden) |
| cutoff | text | free text, e.g. "3pm" |
| usual_delivery | text | used in message, e.g. "Next day, 7am" |
| channel | enum `whatsapp`/`email` | required |
| language | enum `de`/`en` | default `de`; language of the order message, email subject and WhatsApp template (FR-025) |
| whatsapp_enc | bytea null | E.164 validated before encrypt; required if channel = whatsapp |
| email_enc | bytea null | valid email; required if channel = email |
| archived_at | timestamptz null | only when no active products linked |

## product
| Field | Type | Rules |
|---|---|---|
| name, unit | text | required; duplicate name per supplier = warning |
| supplier_id | fk supplier | required |
| on_hand | numeric ≥ 0 | written only via stock service |
| daily_use | numeric > 0 | |
| min_stock | numeric ≥ 0 | |
| max_order | numeric > 0 | |
| step | numeric > 0 | default 1 |
| last_counted_at | timestamptz null | |
| deleted_at | timestamptz null | soft delete |

Derived: `low = on_hand <= min_stock`; `days_left = round(on_hand / daily_use, 1)`;
`ratio = on_hand / min_stock` (min 0 → treat as +∞ unless on_hand = 0) for sorting.

## order
| Field | Type | Rules |
|---|---|---|
| supplier_id | fk | partial unique index: one `draft` per supplier |
| status | enum `draft`,`sent`,`partially_received`,`received` | |
| sent_at, sent_via, sent_to | timestamptz, enum, text (encrypted) | snapshot at send |
| message_body | text | exact text sent |
| message_locale | enum `de`/`en` | language the message and subject were rendered and formatted in (snapshot of `supplier.language` at send) |
| delivery_status | enum `queued`,`delivered`,`failed`,`unknown` null | latest attempt |
| received_at | timestamptz null | when last line received |

State transitions: `draft → sent` (send, ≥1 line qty > 0 and not removed) →
`partially_received` (first line receipt) → `received` (all included lines received). A single-line
order goes `sent → received` directly. No transitions backwards.

## order_line
| Field | Type | Rules |
|---|---|---|
| order_id, product_id | fk | unique pair |
| source | enum `auto`,`manual` | |
| quantity | numeric ≥ 0 | editable only while draft |
| quantity_edited | bool | true once owner changes qty; blocks max_order sync |
| removed | bool | suppresses auto re-add on this draft |
| received_qty, received_at | numeric, timestamptz null | set once |

On send, lines with removed = true or quantity = 0 are excluded from the message and from
receiving.

## stock_movement (append-only)
| Field | Type | Rules |
|---|---|---|
| product_id | fk | |
| kind | enum `count`,`receipt`,`edit`,`estimate` | |
| quantity_before, quantity_after | numeric | variance = after − before |
| order_line_id | fk null | set for receipts |
| client_mutation_id | uuid null | offline replay dedupe |
| occurred_at | timestamptz | client time for offline counts |

## send_attempt
| Field | Type | Rules |
|---|---|---|
| order_id | fk | |
| channel | enum `email`,`whatsapp_link`,`whatsapp_cloud` | |
| recipient_enc | bytea | |
| body | text | |
| provider_message_id | text null | |
| status | enum `queued`,`delivered`,`failed`,`unknown` | |
| error | text null | |

## brief
| Field | Type | Rules |
|---|---|---|
| local_date | date | unique |
| facts | jsonb | structured inputs of the summary (counts, supplier names, earliest cutoff, trend items) |
| summary | text | rule-generated from `facts` in `business.locale` at build time; not sent anywhere (the brief is in-app only, FR-014). The Brief screen does not show it: it re-renders from `facts` in the current locale so a language switch applies at once |
| locale | enum `de`/`en` | locale used for `summary` |
| payload | jsonb | the three lists at build time, language-neutral: ids, quantities and reason codes with parameters (e.g. `{code: 'below_min', on_hand: '4', min: '10'}`), never rendered text |

Removed 2026-11-08 with the in-app-only brief: `alerted_at`, `alert_via` and `pushed_at` (migration drops them).

## push_subscription
`endpoint` (unique), `p256dh`, `auth`, `user_agent`. Only send-failure alerts use push
(the morning brief is never pushed); a push is rendered at send time in the current `business.locale`.

## Translation catalogue (not in the database)
`messages/de.json` and `messages/en.json` hold every user-visible string with ICU placeholders; keys and
placeholders must be identical in both files, and a German value identical to its English value must
be listed in `messages/same-in-both.json` (both checked in CI). Owner-typed values (product, supplier and
business names, units, cutoff and usual-delivery text) are stored and shown as typed.

## device_unlock
| Field | Type | Rules |
|---|---|---|
| token_hash | text unique | SHA-256 of the random cookie token; the token itself is never stored |
| user_agent | text | shown nowhere in v1; kept for support |
| last_seen_at | timestamptz | updated at most once per hour |
| expires_at | timestamptz | created_at + 30 days (FR-030); expired rows are deleted daily |

Lock (Settings) deletes the current device's row and clears the cookie.

## unlock_attempt
| Field | Type | Rules |
|---|---|---|
| key | text unique | `device:<cookie id>` or `ip:<address>` |
| failures | int | consecutive wrong PINs; reset to 0 on success |
| locked_until | timestamptz null | set to now + 15 min at the 5th failure (FR-031) |
| last_failed_at | timestamptz null | |

## idempotency_key
`key` unique, `request_hash`, `response jsonb`, `expires_at`.
