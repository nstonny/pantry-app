# Admin panel (issue #1)

Setup and the PIN moved out of the customer app into an operator-only admin panel. One deployment
serves many customers; each customer is a business with its own data, PIN, suppliers and products.

## Areas

| Area                              | Where                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| Sign-in (username + password)     | `/admin/sign-in`, `src/app/api/admin/sign-in`                                               |
| Businesses: list, create, edit    | `/admin`, `/admin/businesses/*`, `src/server/admin/businesses.ts`                           |
| PIN: set, generate, reset         | business page → Customer PIN; `PUT /api/admin/businesses/:id/pin`                           |
| Deactivate, reactivate, delete    | business page; `POST …/deactivate`, `POST …/reactivate`, `DELETE /api/admin/businesses/:id` |
| Product upload and update         | `/admin/products`, `src/server/admin/product-import.ts`                                     |
| PIN & devices overview, audit log | `/admin/pins`, `/admin/audit`                                                               |

## Multiple businesses

- `business` has one row per customer. `supplier`, `product`, `order`, `brief`, `push_subscription`,
  `device_unlock` and `job_run` carry `business_id` (cascade delete); order lines, stock movements
  and send attempts belong to a business through their order or product.
- The business of a request comes from the device cookie (`device_unlock.business_id`), set when the
  PIN is entered. Route handlers run in `withBusiness(id, …)` (`src/server/tenant.ts`), pages resolve
  it from the cookie, the worker iterates active businesses. Services read it through
  `getBusiness()` and filter every root query by it, so a device can only reach its own business.
- Migration `0003` puts every existing row under the one existing business (no data loss).

## PIN

- Exactly 6 digits, permanent (not consumed by use). The admin enters one or has a random one
  generated; a generated PIN is shown once and never stored in plain text.
- Stored as `pin_lookup`: HMAC-SHA-256 of the PIN with a key derived from `PANTRY_DATA_KEY`, with a
  unique index. The PIN alone finds the business, so a PIN can only be held by one business, also
  when the customer changes it (the rejection says "choose a different PIN", never who holds it).
- Unlock attempts are limited per device and per IP (5 wrong → 15-minute lockout, logged); "no such
  PIN" and "wrong PIN" are the same answer.
- Changing or resetting a PIN locks every other device of that business; the device that changed it
  in Settings stays unlocked. Other businesses are not affected.
- Installs that predate this keep their 4–8 digit scrypt PIN (`pin_hash`) working until the admin
  sets a 6-digit one.

## Admin authentication (ported from gildepilot)

Ported to TypeScript from gildepilot, another project by the same author (not public):

| gildepilot                                                                                               | Pantry                                                  |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `services/api/internal/auth/auth.go` (session cookie, 12 h lifetime, SHA-256 token hash, `SafeReturnTo`) | `src/server/admin/auth.ts`                              |
| `apps/web/src/lib/session.ts` (`X-Requested-With` guard)                                                 | `src/server/admin/auth.ts`, `src/client/admin/api.ts`   |
| `DESIGN.md`, `apps/web/src/app/globals.css` (Leitstand tokens)                                           | `src/app/admin/admin.css`, “Admin panel” in `DESIGN.md` |

Differences: username + password in Pantry's database (argon2id, Node's built-in) instead of
Keycloak/OIDC; no Go API. Sessions are server-side; the cookie (`pantry_admin`) is HttpOnly,
SameSite=Lax, Secure in production and holds only an opaque token. State-changing admin requests
need the `X-Requested-With: pantry-admin` header. Admin pages redirect to sign-in; admin APIs answer
401 without saying anything about the resource. 5 wrong attempts per username or IP lock sign-in
for 15 minutes. Actions are written to `admin_audit`.

## Product upload

Two templates (create, update), each downloadable and uploadable as `.xlsx` or UTF-8 `.csv`
(comma or semicolon, decimal comma or point). Limits: 2 MB, 5000 rows. Validation runs first and
reports row number, column and reason; a preview shows rows to create, update and reject; with
errors nothing is imported unless the admin ticks “import the valid rows only”.

Decisions taken with the admin (the issue left them open):

- **Product ID** is stored as `product.code`, unique per business among live products.
- Uploaded products sit under an auto-created supplier “Unassigned” / “Nicht zugeordnet” (no
  contact, unit “pcs”/“Stk”) until the customer assigns a real supplier; sending an order to it
  fails until then.
- On create, empty Minimum stock / Daily usage / Maximum order become 0 / 1 / 1.
- Opening stock is recorded as a count (`stock_movement` kind `count`), so it shows in Stock.
- Update: only columns present are touched; an empty cell never overwrites.

## Deactivate and delete

Deactivating locks devices at once (the unlock screen says the account is deactivated), keeps data
and reserves the PIN, and stops the worker, alerts, email and push for that business. Reactivating
restores access with the same PIN. Delete needs the business name typed, is permanent and removes
everything (cascade); the PIN becomes free. Open question from the issue: whether deletion should be
a soft delete with a retention window — not decided, so delete is immediate.

## Not done / known gaps

- Offline counts and receipts waiting on a locked device are kept by the existing outbox and sync
  after unlocking again; this was not re-verified end to end for the new lock reasons.
- Rate limiting uses a fixed 15-minute lockout, not increasing delays.
- Suppliers are not set in the admin create form (the customer adds them in the app).
