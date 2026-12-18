---
status: accepted
date: 2026-11-07
---

# App language comes from the business, not the browser

The app shows German or English based on the business's setting (`business.locale`, default
German), changed through the switch in Settings. The browser's `Accept-Language` is deliberately
ignored and there is no locale in the URL. The owner wants German by default whatever phone their
staff use, and one setting means the worker, emails and push render in the same language as the
screens.

## Considered options

- **Detect the browser language**: rejected; an English-language phone would show English in a
  German café.
- **Locale-prefixed URLs (`/de/…`)**: no use for a private app, and it complicates offline replay
  of queued requests.
- **i18next instead of next-intl**: more moving parts for server rendering.

## Consequences

- Supplier order messages use the supplier's own language, not the business's.
- E2E tests set the language through the Settings route; the browser locale stays `en-US` to prove
  it is ignored.
- Every string lives in both `messages/de.json` and `messages/en.json`; `i18n:check` enforces it.

Source: `specs/001-stock-reordering-mvp/research.md` §10.
