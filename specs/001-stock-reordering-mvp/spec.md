# Feature Specification: Minimum-Stock Re-ordering MVP

**Feature Branch**: `001-stock-reordering-mvp`

**Created**: 2026-11-05

**Status**: Shipped. This spec records the plan for the MVP and is no longer updated.

> **Changed since this spec shipped.** For how things work now, read `docs/` and `docs/adr/`.
>
> - **Several businesses per deployment, operator-only setup** (issue #1): an admin panel creates
>   businesses and sets each one's 6-digit PIN; the customer app has no setup screens and no
>   `PANTRY_PIN`. Supersedes FR-001, FR-019, the one-business rules and the Business entity below.
>   See `docs/admin-panel.md` and [ADR 0004](../../docs/adr/0004-pin-access-not-user-accounts.md).
> - **Ask tab** (branch `002-ask-tab-conversational-ai`): built, so the app has six tabs. See
>   `docs/ask-agent.md`.
> - **Count from photo** (branch `003-count-from-photo`): see `docs/count-sheet-ocr.md`.
> - **Brief read aloud**: see `docs/brief-read-aloud.md`.
> - **Design**: the Classical look was replaced by the warm, organic one in `DESIGN.md`.

**Input**: User description: "Build Pantry, a restaurant stock management and re-ordering system, from
the Pantry PRD v1.0 and Product Documentation v1.0 (Design - Inventory 05112026, PRD - Inventory
05112026) and the clickable prototype. Deliver it as a progressive web app, in German (default) and English. Re-ordering shows the
owner what to order in the morning brief, inside the app, and drafts re-orders per supplier, ready to send on the supplier's
channel, WhatsApp or email."

## Clarifications

### Session 2026-11-07

- Q: Is sign-in needed? → A: No. Sign-in (email magic link) is removed; one installation serves
  one business with no user accounts. (Access control superseded on 2026-11-08 by the PIN.)
- Q: Is the first-run setup needed? → A: No. (Superseded on 2026-11-08: the updated design brings
  back a two-step setup after the first PIN unlock.)

### Session 2026-11-08

- Q: How is access to the app protected? → A: With one PIN for the installation. There are still
  no user accounts and no sign-in. The first PIN is set when the app is installed
  (a deployment setting), each device is unlocked by entering the PIN, and the PIN can be changed
  in Settings.
- Q: The updated design (2026-11-08) brings back a setup page. How does it fit? → A: After the
  first PIN unlock, a two-step setup runs before the tabs: step 1 "Your business" (business name,
  language, time zone, morning brief time, how to reach you: alert email or WhatsApp, WhatsApp
  number, contact person, delivery address) and step 2 "Your suppliers". It can be run again from
  Settings. This replaces the 2026-11-07 "no setup" answer; there is still no sign-in.
- Q: How does the owner get alerts? → A: Only send-failure alerts go out (owner decision,
  2026-11-08, replacing the earlier answer that also covered the morning brief): on the alert
  channel chosen in setup (email or WhatsApp), plus a push notification on devices that allowed
  notifications.
- Q: How does the owner get the morning brief? → A: In the app only (owner decision, 2026-11-08).
  The brief is never sent by email, WhatsApp or push. The Brief screen is the screen the app opens
  on every time it is opened. A daily snapshot is still built at the brief time.
- Q: What does the Brief show when nothing needs ordering? → A: "Heute ist nichts zu bestellen." /
  "Nothing to order today." (owner decision, 2026-11-08).
- Q: What do supplier orders carry? → A: The delivery address and the contact person's name, who
  signs the order (from the design's "Supplier orders" settings).
- Q: The design has an Ask tab. Is it in this spec? → A: No (owner decision, 2026-11-08); it stays
  a separate spec.
- Q: Are contact person and delivery address required in setup? → A: Yes (owner decision,
  2026-11-08), even though the design shows them as optional in Settings.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set up the business, suppliers and products (Priority: P1)

After the first PIN unlock (US9), a two-step setup runs before the tabs. Step 1, "Your business",
asks for the business name, language, time zone, morning brief time, how to reach the owner (alert
email or WhatsApp), the business WhatsApp number when WhatsApp is used, the contact person who
signs orders, and the delivery address. Step 2, "Your suppliers", lists suppliers with an Email or
WhatsApp choice for each and lets the owner add more. Start opens the tabs. The owner then adds
products with a unit, supplier, on-hand amount and the three numbers: daily use, minimum stock and
max order. Setup can be run again from Settings, and every setup field can be edited there.

**Why this priority**: nothing else works without suppliers and products.

**Independent Test**: on a fresh installation, open the app, enter the PIN, complete setup, add a
supplier and a product, and see the product on the Stock list with its days left.

**Acceptance Scenarios**:

1. **Given** a fresh installation, **When** the owner enters the PIN for the first time, **Then**
   setup step 1 ("Ihr Betrieb" / "Your business") shows before the tabs, followed by step 2
   ("Ihre Lieferanten" / "Your suppliers") and Start; after Start the tabs show, and empty Brief,
   Stock and Suppliers screens offer to add the first supplier or product.
   Picking English in step 1 switches the setup screens to English at once.
2. **Given** a new supplier is added with an email, **When** saved, **Then** it appears in the
   Suppliers tab and in the product form's supplier choices.
3. **Given** a supplier set to WhatsApp with no number, **When** the owner saves, **Then** the save
   is refused with a message that a WhatsApp number in international format is required.
4. **Given** a product, **When** the owner taps − or + on daily use, minimum or max order, **Then**
   the value changes by the product's step and never goes below its allowed minimum.
5. **Given** setup step 1 with the business name, time zone, brief time, contact person or delivery
   address empty, or alerts by email without a valid email, or WhatsApp alerts without a WhatsApp
   number, **When** the owner taps Continue, **Then** setup stays on step 1 and each missing field
   is marked Required.
6. **Given** setup step 2, **When** the owner switches a supplier to WhatsApp and no business
   WhatsApp number was given, **Then** the owner is asked for it before Start.
7. **Given** setup is complete, **When** the owner taps "Setup erneut ausführen" / "Run setup
   again" in Settings, **Then** both steps open with the saved values filled in; changes are saved
   only on Continue/Start, and leaving half-way keeps the earlier values and does not block the
   tabs.

---

### User Story 2 - Count stock and see what is low (Priority: P1)

The owner counts a product with a numeric keypad and sees the variance against the previous figure.
The Stock list shows every product sorted lowest first relative to its minimum, with filters All /
At minimum / Above and an "On order" tag.

**Why this priority**: accurate on-hand stock is what triggers re-orders.

**Independent Test**: save a count below minimum and see the product at the top of Stock, filtered
under At minimum.

**Acceptance Scenarios**:

1. **Given** a product with on hand 15, **When** a count of 9 is saved, **Then** on hand is 9, the
   screen shows a variance of −6, last counted time is updated, and a count movement is recorded.
2. **Given** products with different ratios of on hand to minimum, **When** Stock opens, **Then**
   they are sorted by on hand ÷ minimum, lowest first.

---

### User Story 3 - Low items are drafted onto supplier orders automatically (Priority: P1)

When a product's on hand reaches its minimum, Pantry adds it to its supplier's draft order at max
order quantity. There is one draft per supplier. The owner can change quantities, remove lines,
and add any other product from that supplier before sending.

**Why this priority**: this is the core promise: nothing at minimum is forgotten.

**Independent Test**: count a product below minimum and see a line on its supplier's draft.

**Acceptance Scenarios**:

1. **Given** a product with min_stock 10 and max_order 20, **When** a count of 9 is saved,
   **Then** the supplier's draft has a line of 20 and the product appears under At or below minimum.
2. **Given** that line is removed with ×, **When** another count of 8 is saved, **Then** the line
   does not come back on the same draft.
3. **Given** a draft, **When** the owner adds another product from that supplier, **Then** it is
   added at its max order, and only that supplier's products are offered.
4. **Given** a product is on a sent order not yet fully received, **When** its stock drops below
   minimum, **Then** it is not added to a new draft.
5. **Given** a product is moved to another supplier, **Then** it leaves the old draft and, if low,
   joins the new supplier's draft.
6. **Given** an auto line whose quantity the owner has not changed, **When** the product's max order
   is edited, **Then** the line updates to the new max order; if the owner changed it, it stays.

---

### User Story 4 - Send a drafted order in one tap (Priority: P1)

From the Orders list or the order screen, the owner taps "Send on WhatsApp" or "Send by email".
The order screen previews the exact message. Email is sent from the server. WhatsApp is sent
through the WhatsApp Business Platform when the business has connected it, otherwise through a
WhatsApp deep link with the message filled in. After sending, the order is Sent and locked.

**Why this priority**: sending is the time-saving step that makes the product worth using.

**Independent Test**: send a draft for an email supplier and see one email with the expected text
and the order marked Sent.

**Acceptance Scenarios**:

1. **Given** a supplier set to email, **When** Send is tapped once, **Then** exactly one message
   goes to the stored address, the order shows as Sent, and its lines can't be edited.
2. **Given** Send is tapped twice quickly or the request is retried, **Then** only one message is
   sent.
3. **Given** a draft whose lines are all removed or at 0, **Then** Send is unavailable.
4. **Given** a supplier set to WhatsApp and no WhatsApp Business connection, **When** Send is
   tapped, **Then** WhatsApp opens with the supplier's number and the message filled in, and the
   order is marked Sent when the owner confirms they sent it.
5. **Given** a send fails, **Then** the order stays Sent, shows a banner with Retry and Send another
   way, and the owner is alerted on their alert channel and by push.
6. **Given** a business with a delivery address and contact person, **When** the owner previews an
   order, **Then** the message ends with the delivery address and is signed by the contact person.

---

### User Story 5 - Receive a delivery line by line (Priority: P1)

The owner opens an order on the way, checks each line against the delivery note, adjusts the
quantity if needed, and taps Receive per line or Receive all / Receive remaining.

**Why this priority**: receiving closes the loop and keeps stock accurate.

**Independent Test**: receive one line of a sent order at a different quantity and see stock rise.

**Acceptance Scenarios**:

1. **Given** a sent order of 36 L, **When** the owner receives the line at 30 L, **Then** on hand
   rises by 30 and the line shows −6 against the order.
2. **Given** the first line is received, **Then** the order is Partially received.
3. **Given** every line has been received, **Then** the order is Received and the supplier's next
   draft starts empty.

---

### User Story 6 - Morning brief in the app (Priority: P1)

Each morning at the business's brief time (default 6:15 local), Pantry builds a brief snapshot: a
short written summary, then lists: At or below minimum (with the reason for each), Ready to send
(one drafted order per supplier with its channel and cutoff), and On the way. The brief is shown
only in the app, on the Brief screen. It is never sent by email, WhatsApp or push. The app opens on
the Brief screen every time it is opened, so the owner sees what to order first. If nothing is at
minimum and no order is ready to send, the Brief shows "Heute ist nichts zu bestellen." /
"Nothing to order today." Each ready order can be reviewed and sent from the brief.

**Why this priority**: the owner asked for re-ordering to tell them what to order each morning,
without messages leaving the app.

**Independent Test**: with one low product and one sent order, open the app after the brief time
and see both lists populated on the first screen; with nothing low, see "Nothing to order today."
and no email, WhatsApp or push sent.

**Acceptance Scenarios**:

1. **Given** two products at minimum on two suppliers' drafts, **When** the brief time passes and the
   owner opens the app, **Then** the Brief screen is the first screen and lists both products and
   both orders, and no email, WhatsApp message or push notification was sent for the brief.
2. **Given** nothing is at minimum and no order is ready to send, **When** the owner opens the app,
   **Then** the Brief shows "Heute ist nichts zu bestellen." (German) or "Nothing to order today."
   (English) instead of the At minimum and Ready to send lists; On the way still shows any orders
   on the way.
3. **Given** the owner is on another screen (for example Stock), **When** the app is opened again
   (launched, or brought back after more than 5 minutes in the background), **Then** the Brief
   screen shows first.
4. **Given** the owner changes the brief time in Settings, **Then** the next snapshot follows the
   new time in the business's time zone. Before today's snapshot exists the Brief shows the current
   state with a note that today's brief arrives at the brief time.
5. **Given** the owner opens a link to a specific screen (for example the order named in a
   send-failure alert), **Then** that screen opens after the PIN instead of the Brief.

---

### User Story 7 - Delivery status and order history (Priority: P2)

The owner sees whether each sent message was delivered or failed, can retry or switch channel on
failure, and can see each supplier's past orders with ordered against received quantities.

**Why this priority**: improves trust and reveals unreliable suppliers, but the core loop works
without it.

**Independent Test**: simulate a provider failure callback and see the banner; open a supplier and
see a received order with differences.

**Acceptance Scenarios**:

1. **Given** the provider reports a failure, **Then** the order's delivery status is failed and the
   failure banner shows.
2. **Given** a received order with short deliveries, **When** the owner opens supplier history,
   **Then** each line shows ordered, received and the difference.

---

### User Story 8 - Use the app in German or English (Priority: P1)

The whole app is available in German and English, and German is the default. A fresh installation
starts in German. The owner can switch the app language in Settings at any time, and the choice is
saved for the business, so every device shows the same language. Each supplier also has its own order language (German by default) so a
German-speaking owner can send an English order to an English-speaking supplier, or the reverse.

**Why this priority**: the owner needs the app in German from day one, with English available.

**Independent Test**: open a fresh installation and see every screen in German; switch to English
in Settings and see every screen in English without reloading data.

**Acceptance Scenarios**:

1. **Given** a fresh installation, **When** the owner opens the app for the first time, even with
   the phone set to English, **Then** all screens, buttons, validation messages and notifications
   are in German.
2. **Given** the app is in German, **When** the owner switches to English in Settings, **Then**
   every visible text switches to English immediately, and the app also opens in English on
   another device.
3. **Given** the app language is German and a supplier's order language is English, **When** the
   owner opens the order review, **Then** the screen is German and the message preview is English.
4. **Given** the German UI, **When** the owner enters a quantity of "1,5" on the count keypad,
   **Then** it is read as 1.5 and shown as "1,5"; in English it is shown as "1.5".
5. **Given** the brief is built at the brief time, **Then** its summary and the "Nothing to order
   today." text are in the owner's app language; **When** the owner later switches language, **Then**
   the Brief screen, including each item's reason, shows in the new language.
6. **Given** a supplier whose order language is German, **When** the owner previews the order,
   **Then** the message reads "Hallo {supplier}, Bestellung von {business} …" with German number
   formatting (e.g. "1,5 kg"), and the email subject reads "Bestellung von {business} – {date}".

---

### User Story 9 - Unlock the app with a PIN (Priority: P1)

The app is protected by one PIN for the whole installation. On a device that isn't unlocked, the
app shows a PIN screen with a number pad before anything else. The correct PIN unlocks that device
for 30 days, and the owner can lock it again from Settings. There are no user accounts: anyone who
knows the PIN can use the app. The first PIN is set when the app is installed, and the owner can
change it in Settings.

**Why this priority**: without sign-in, the PIN is what stops strangers from seeing stock and
sending orders to suppliers.

**Independent Test**: on an installation whose setup is complete, open the app on a new device, see
the PIN screen in German, enter a wrong PIN and see an error, enter the right PIN and land on the
Brief. (On a fresh installation the right PIN leads to setup instead, US1.)

**Acceptance Scenarios**:

1. **Given** a device that isn't unlocked, **When** the owner opens the app, any screen link or a
   push notification, **Then** the PIN screen shows first ("PIN eingeben" in German, "Enter PIN"
   in English) and, after the right PIN, the screen they were going to opens; when they were
   going nowhere in particular (just opening the app), the Brief opens (FR-014).
2. **Given** the PIN screen, **When** a wrong PIN is entered, **Then** "Falsche PIN" / "Wrong PIN"
   shows and nothing else is revealed.
3. **Given** five wrong PINs in a row from the same device, **Then** further attempts are refused
   for 15 minutes and the screen shows how long to wait ("Zu viele Versuche. Bitte in {minutes}
   Minuten erneut versuchen." / "Too many attempts. Try again in {minutes} minutes.").
4. **Given** an unlocked device, **When** the owner taps Lock in Settings, **Then** the PIN screen
   shows and the device needs the PIN again.
5. **Given** the owner changes the PIN in Settings (entering the current PIN first), **Then** every
   other device is locked and needs the new PIN.
6. **Given** a device unlocked 30 days ago, **When** the owner opens the app, **Then** the PIN is
   asked again.

---

### Edge Cases

- A count, receipt or edit made offline is queued and synced on reconnect, in the order made; a
  send attempted offline says a connection is needed.
- A product deleted while on a draft leaves every draft; sent orders keep their lines.
- A supplier's channel is changed while a draft exists: the change applies to the next send only.
- Over- or under-delivery: received quantity can differ from ordered; the difference is stored.
- A line can be received only once.
- Duplicate product names under the same supplier produce a warning, not an error.
- A language switch while offline applies immediately on the device and syncs when back online.
- A browser or phone set to another language still starts in German, never in a third language.
- Product names, units and supplier names the owner typed are never translated.
- The WhatsApp Business template must exist and be approved in each language the business uses;
  until then the deep link is used for suppliers with that order language (FR-012).
- A supplier's order language changed while a draft exists applies to the next preview and send.
- Push notifications are not permitted or the app is not installed to the home screen: the brief
  shows in the app as always (it never uses push), send-failure alerts still go to the alert
  channel, and Settings explains how to enable notifications.
- Setup is left half-way (app closed on step 2): step 1 values are kept, and the next unlock
  resumes setup; the tabs stay unavailable until Start.
- A supplier is switched to WhatsApp later and no business WhatsApp number is set: the supplier
  save asks for it.
- Setup is run again from Settings and abandoned: the saved values stay, and the tabs stay
  available (setup stays complete).
- An unlocked device works offline as before. If its unlock runs out while offline, changes made
  offline stay queued and are sent once the PIN is entered again.
- A forgotten PIN can't be reset in the app; it is reset on the server where the app is installed.
- The PIN screen follows the business's app language (German by default), never the browser's.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** _(Superseded by issue #1: setup moved to the admin panel, see `docs/admin-panel.md`.)_:
  After the first PIN unlock (FR-028), the app MUST show a two-step setup before the
  tabs until it is completed. Step 1 "Your business" MUST require business name, language (default
  German), time zone (default Europe/Berlin), morning brief time (default 06:15), alert channel
  (email or WhatsApp), alert email (required when alerts go by email), business WhatsApp number in
  E.164 format (required when alerts go by WhatsApp or any supplier takes WhatsApp orders, otherwise
  optional), contact person and delivery address. Step 2 "Your suppliers" MUST list suppliers with
  an Email/WhatsApp choice each and allow adding suppliers; Start completes setup even with no
  suppliers. Setup MUST be re-runnable from Settings, and every setup field MUST be editable in
  Settings. After setup, empty Brief, Stock and Suppliers screens MUST show how to add the first
  supplier and product. The language picked in step 1 MUST apply to the setup screens at once.
  The business WhatsApp number is the number the business sends WhatsApp from: the WhatsApp
  Business Platform number when connected, otherwise the owner's phone used for deep-link sends;
  it is shown to suppliers on the supplier screen as the business's WhatsApp contact and receives
  WhatsApp alerts. There is no sign-in.
- **FR-002**: Owners MUST be able to create and edit suppliers with name, lead time in days,
  cutoff, usual delivery, channel (WhatsApp or email), WhatsApp number and email; the contact for
  the chosen channel is required, WhatsApp numbers use international (E.164) format.
- **FR-003**: Owners MUST be able to create, edit and delete products with name, unit, supplier,
  on hand, daily use (> 0), minimum stock (≥ 0), max order (> 0) and step (> 0, default 1).
  Deletion is soft.
- **FR-004**: The Stock list MUST show all products with on hand, minimum, daily use, days left
  (on hand ÷ daily use, one decimal) and an On order tag; filters All / At minimum / Above;
  sorted by on hand ÷ minimum, lowest first.
- **FR-005**: Saving a count MUST set on hand and last counted time, show variance against the
  previous figure, and record a count movement.
- **FR-006**: Whenever a product's on hand, minimum or supplier changes, the system MUST
  re-evaluate it: if on hand ≤ minimum, the supplier's draft has no line for it, it hasn't been
  removed from that draft, and it is not on a sent or partially received order, add a line with
  source auto and quantity = max order (creating the draft if needed).
- **FR-007**: Each supplier MUST have at most one draft order. A draft with no lines is not shown.
- **FR-008**: On a draft, owners MUST be able to change quantity by step (never below 0), remove a
  line (which suppresses auto re-adding for that draft), and add any product of that supplier at
  its max order.
- **FR-009**: The system MUST render the supplier message in the supplier's order language
  (FR-025) and show it before sending. English: "Hi {supplier}, order from {business} for delivery
  {usual delivery}: • {qty} {unit} {product} … Deliver to: {delivery address} Thanks, {contact
  person}". German: "Hallo {supplier}, Bestellung von {business} zur Lieferung {usual delivery}:
  • {qty} {unit} {product} … Lieferadresse: {delivery address} Danke, {contact person}". One
  bullet line per order line, then the address line, then the sign-off. Quantities and dates in the message
  follow the order language's conventions (FR-024); owner-typed values ({supplier}, {business},
  {usual delivery}, {unit}, {product}, {delivery address}, {contact person}) are inserted as typed.
- **FR-010**: Sending MUST be allowed only for a draft with at least one line above 0 and only once
  setup is complete (FR-001), MUST be
  idempotent per request key, MUST store the exact message, channel and recipient, and MUST lock
  the order as Sent.
- **FR-011**: Email orders MUST be sent from the server with reply-to set to the business's alert email when one is set, and
  a subject in the supplier's order language: English "Order from {business} – {date}", German
  "Bestellung von {business} – {date}", with {date} the send date formatted for that language
  (06/11/2026 or 06.11.2026).
- **FR-012**: WhatsApp orders MUST be sent through the WhatsApp Business Platform when the business
  has it configured and the message template for the supplier's order language is approved, and
  otherwise through a deep link that opens WhatsApp with the message filled in, after which the
  owner confirms the send.
- **FR-013**: Receiving MUST be per line with an adjustable quantity, plus Receive all / remaining;
  each receipt adds to on hand and records a receipt movement; the first receipt sets Partially
  received, the last sets Received.
- **FR-014**: The system MUST build a morning brief snapshot daily at the business's brief time and
  time zone (default 06:15), containing a generated summary and the lists At or below minimum (with
  reason), Ready to send, and On the way. The brief MUST be shown only in the app, on the Brief
  screen, and MUST NOT be sent by email, WhatsApp or push. When nothing is at or below minimum and
  no order is ready to send, the Brief MUST show "Heute ist nichts zu bestellen." / "Nothing to
  order today." in place of those two lists.
- **FR-014a**: The app MUST open on the Brief screen every time it is opened: a launch from the
  home screen or the browser, the app root, the start screen after unlocking, and returning to
  the app after more than 5 minutes in the background. A link to a specific screen (such as the
  order in a send-failure alert) opens that screen instead.
- **FR-015**: The system MUST record provider delivery status per send (queued, delivered, failed)
  and on failure show Retry and Send another way and alert the owner (FR-034).
- **FR-016**: Owners MUST be able to view each supplier's received orders with ordered against
  received quantities.
- **FR-017**: Counts, receipts and draft edits MUST work offline and sync on reconnect.
- **FR-018**: The app MUST be installable to the home screen and usable at phone width.
- **FR-019** _(Superseded by issue #1: one deployment serves several businesses, see
  `docs/admin-panel.md`.)_: One installation MUST serve exactly one business, with no user accounts and no
  sign-in; access is protected by the installation PIN (FR-028 to FR-033); supplier contact
  details MUST be encrypted at rest.
- **FR-020**: Every on-hand change MUST be recorded as a stock movement (count, receipt, edit or
  estimate) with before and after quantities.
- **FR-021**: An optional nightly estimate, on by default and switched off in Settings, MUST lower on
  hand by daily use for every product, whenever it was last counted, then re-evaluate them (FR-006).
- **FR-022**: The app MUST be available in German and English, covering all screens, buttons,
  labels, validation and error messages, notifications, empty states and the installed app's name
  and description. German is the default language.
- **FR-023**: Owners MUST be able to change the app language in Settings; the choice MUST apply
  immediately and be stored on the server for the business, so every device uses it. Browser or
  device language MUST NOT override the German default.
- **FR-024**: Dates, times, numbers and quantities MUST follow the selected language's conventions
  (German: decimal comma, 24-hour time, day.month.year, e.g. 06.11.2026 14:30; English, British
  conventions: decimal point, 24-hour time, day/month/year, e.g. 06/11/2026 14:30). Number entry in
  either language MUST accept both comma and point as the decimal separator.
- **FR-025**: Each supplier MUST have an order language (German or English, default German) that
  controls the language of the message text, email subject and WhatsApp template used for that
  supplier, independent of the app language. The order review MUST preview the message in that
  language.
- **FR-026**: The morning brief summary, the "Nothing to order today." text, the push
  notifications and the send-failure alerts MUST be rendered in the owner's app language. The Brief screen (summary, lists and each item's reason)
  MUST show in the current app language, including after a language switch.
- **FR-027**: Every user-visible string MUST come from a translation catalogue with German and
  English entries, and a build check MUST fail if an entry is missing in either language or if a
  German entry is identical to its English entry without being listed as intentionally the same
  (e.g. "OK", "WhatsApp"). Text the owner typed (names, units) is never translated.
- **FR-028**: The app MUST be protected by one PIN for the installation, 4 to 8 digits. Every
  screen and every API call MUST require an unlocked device, except the PIN screen, the translation
  catalogue and the signed provider webhooks. A locked device MUST see the PIN screen and, after
  the right PIN, return to the screen it asked for.
- **FR-029**: The first PIN MUST be set when the app is installed, through a deployment setting,
  not in the setup page; the app MUST refuse to start if no PIN is set.
- **FR-030**: The right PIN MUST unlock that device for 30 days. Settings MUST offer Lock, which
  locks the current device at once.
- **FR-031**: After 5 wrong PINs in a row from the same device or network address, further attempts
  MUST be refused for 15 minutes, and the PIN screen MUST show how long to wait. Wrong attempts are
  recorded.
- **FR-032**: Owners MUST be able to change the PIN in Settings after entering the current PIN;
  changing it MUST lock every other device. A forgotten PIN is reset with a command on the server
  where the app is installed, not in the app.
- **FR-033**: The PIN MUST be stored only as a salted, slow hash and never logged, shown or sent.
  The PIN screen and its messages MUST be available in German and English and follow the business's
  app language.
- **FR-034**: Send-failure alerts (the morning brief is not an alert, FR-014) MUST go to the alert
  channel chosen in setup: one email to the alert email, or one WhatsApp message to the business
  WhatsApp number through the WhatsApp Business Platform. If WhatsApp alerts are chosen but the
  platform is not connected, the alert MUST go by email when an email is set, otherwise by push
  only, and Settings MUST say so. Devices that allowed notifications MUST also get a push
  notification. A send-failure alert opens the order (behind the PIN) and reads "Bestellung an
  {supplier} nicht zugestellt" / "Order to {supplier} not delivered" with a link to the order.
- **FR-035**: Settings MUST show the business name, a short "How ordering works" explanation, and
  editable business details (all setup fields), alert channel, notifications, nightly estimate,
  language, change PIN, Lock and "Run setup again".

### Key Entities *(include if feature involves data)*

- **Business** _(superseded by issue #1: many per deployment, see `docs/admin-panel.md`)_: the café
  or restaurant, exactly one per installation; name, app language (German
  by default), time zone, brief time, alert channel, alert email, business WhatsApp number,
  contact person, delivery address, whether setup is complete, nightly estimate setting, optional
  WhatsApp Business connection (with which language templates are approved).
- **Supplier**: who sells products; channel and contact, lead time, cutoff, usual delivery,
  order language (German by default).
- **Product**: an item kept in stock; unit, supplier, on hand, daily use, minimum, max order, step,
  last counted time.
- **Order**: one per supplier per cycle; status draft → sent → partially received → received;
  send snapshot (time, channel, recipient, message), delivery status, received time.
- **Order line**: product on an order; source auto or manual, quantity, removed flag, received
  quantity and time.
- **Stock movement**: audit record of an on-hand change; kind, before, after, optional order line.
- **Send attempt**: each attempt to deliver an order message; channel, recipient, provider message
  ID, status, error.
- **Brief**: the daily snapshot shown on the Brief tab (nothing is sent from it); stored as
  language-neutral facts so it can be shown in either language.
- **Push subscription**: a device the owner allowed to receive notifications.
- **Device unlock**: a device that entered the right PIN; when it was unlocked, last seen, when it
  expires (30 days), browser description.
- **Unlock attempt**: wrong PIN entries per device or network address, used for the 15-minute
  lockout.

There are no user accounts. The PIN belongs to the business (stored as a hash).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An owner can go from the first PIN unlock through setup to a first drafted order in under 10 minutes with
  3 suppliers and 10 products.
- **SC-002**: The daily ordering journey (open brief → review → send every ready order) takes under
  two minutes for three suppliers.
- **SC-003**: 100% of products at or below minimum appear on a draft or an order on the way.
- **SC-004**: Zero duplicate supplier messages from repeated taps or retries.
- **SC-005**: Lists load in under 1 second and a send is acknowledged in under 3 seconds on a 4G
  connection.
- **SC-006**: The daily brief snapshot is built within 5 minutes of the configured time, and the app opens on it.
- **SC-007**: All eight acceptance criteria in Product Documentation Part 3 §10 pass as automated
  tests.
- **SC-008**: 100% of user-visible text is available in both German and English, and a fresh
  installation shows no English text before the owner chooses English.
- **SC-009**: Unlocking with the right PIN takes under 5 seconds, and no screen or data is reachable
  without it (verified by automated tests over every route).

## Assumptions

- One installation serves one business with one location in v1. There is no sign-in and there
  are no user accounts; access is protected by one PIN for the installation, shared by everyone
  who uses the app. The app is served over HTTPS (also needed for Web Push). Staff
  accounts, prices, invoices and till integration are out of scope.
- The updated design (2026-11-08) is the screen reference: setup, Settings ("How ordering works",
  "Supplier orders" with contact person and delivery address, "Run setup again") and the order
  message follow it. Its tab bar has six tabs including Ask; this spec ships five (Brief, Stock,
  Orders, Suppliers, Settings).
- "Ask" (plain-language questions, P2 in the PRD, shown in the updated design) is out of scope for
  this feature and will be a separate spec. _(Since built on branch `002-ask-tab-conversational-ai`,
  see `docs/ask-agent.md`.)_
- WhatsApp send-failure alerts to the owner need the WhatsApp Business Platform (a message template
  per language, like supplier orders); until it is connected, they fall back to email or push.
- Cutoff and lead time stay free text for display; cutoff reminders are out of scope.
- WhatsApp starts with the deep-link fallback; the WhatsApp Business Platform channel is built
  behind the same interface and is enabled once the business account and message template are
  approved.
- Supported languages are German and English only; German is the default for every new installation
  regardless of browser language. More languages can be added later by adding a catalogue.
- The owner's usual cutoff and delivery wording (free text) is entered and sent as typed, not
  translated; the fixed parts of the order message are translated.
- Push notifications use Web Push for send-failure alerts only and are an addition to the alert channel, not a replacement. On iPhone this requires the app to be added to the home screen
  (iOS 16.4 or later).
- The brief summary is generated from rules over the business's own data (counts, receipts,
  drafts, orders), not from a language model; usage trends are derived from stock movements.
- Suppliers are archived rather than deleted, and only once no products are linked.
- WhatsApp Business message templates are registered once per language.
- Transactional email uses a provider with a verified sending domain; local development uses a
  mail catcher.
