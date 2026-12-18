---
status: accepted
date: 2026-11-08
---

# Customers unlock with a PIN, no user accounts

The owner asked for no sign-in (2026-11-07), and dropping it removes user tables, sign-in emails
and an auth library. So the customer app has no user accounts. A device is unlocked
with a business PIN, which sets a 30-day httpOnly cookie; the PIN alone identifies the business.
Accounts exist only in the operator's admin panel (username and password).

## Considered options

- **Magic-link sign-in** (the earlier plan): removed at the owner's request.
- **Passkeys (WebAuthn)**: stronger, but more setup than the owner wanted.
- **Restricting access at the network only**: still a sensible extra layer, not enough alone.

## Consequences

- Anyone who knows the PIN has full access to that business, and there is no per-person audit
  trail in the customer app.
- Brute force is limited per device and per IP (5 wrong, 15-minute lockout), not globally, so a
  stranger cannot lock the owner out.
- A PIN can belong to only one business (unique HMAC lookup), so a customer may be told to choose
  a different one.

## History

First built as one business per installation with the PIN from `PANTRY_PIN`. The admin panel
(issue #1) changed that to many businesses per deployment, each with its own 6-digit PIN set by
the operator; the PIN-not-accounts decision stayed. Details: `docs/admin-panel.md`,
`specs/001-stock-reordering-mvp/research.md` §8.
