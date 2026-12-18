# Pantry glossary

The words Pantry uses for its business, with the German word the app shows in brackets. Use these
words in code, docs, UI copy and conversation. When a term changes, change it here first. This
file defines what things are; how they are built belongs in `docs/` and `docs/adr/`.

## People and access

**Owner**:
The person who runs a café and uses the app to count stock and order from suppliers. The app
treats everyone who knows the PIN as the owner.
_Avoid_: user, staff, admin

**Business** (Betrieb):
One café or restaurant, with its own suppliers, products, orders and PIN.
_Avoid_: café, restaurant, tenant, account (see open questions on "customer")

**Operator**:
The person who runs the Pantry deployment and uses the admin panel to create businesses, set
their PINs and upload products. Not the owner.
_Avoid_: admin (fine for the panel, not for the person), provider

**PIN**:
The 6-digit number that unlocks a device for one business. It identifies the business, so no two
businesses share one.
_Avoid_: password, code

## Stock

**Product** (Produkt):
Something the business keeps in stock and orders from exactly one supplier, counted in one unit.
_Avoid_: item, article, SKU

**Unit** (Einheit):
How a product is counted, such as kg, L or pcs.

**On hand** (Bestand):
How much of a product the business has now, in its unit.
_Avoid_: stock level, quantity, inventory

**Minimum stock** (Mindestbestand):
The on-hand amount at or below which a product needs re-ordering.
_Avoid_: reorder point, par level, threshold

**At minimum** (Am Minimum):
A product whose on hand is at or below its minimum stock.
_Avoid_: low, below minimum, out of stock (the brief may still say "empty" when on hand is 0)

**Daily use** (Tagesverbrauch):
How much of a product the business uses on a normal day, set by the owner.
_Avoid_: consumption, burn rate

**Days left** (Reicht noch):
On hand divided by daily use: roughly how long the product lasts.

**Count** (Zählung):
The owner recording how much of a product is on hand after looking. A count replaces the on-hand
amount; it does not add to it.
_Avoid_: stocktake, inventory check, adjustment

**Variance** (Abweichung):
The difference between the on-hand amount before a count and the counted amount.

**Count sheet**:
A handwritten list of products and counted amounts that the owner photographs to count several
products at once ("Count from photo", Zählen per Foto). Every line is reviewed before it is saved.
_Avoid_: scan, inventory list

**Nightly estimate**:
An optional overnight step that lowers each product's on hand by its daily use, for businesses that
do not count every day.

**Stock movement**:
The record of one change to a product's on hand (count, receipt, edit or estimate), with the
amount before and after.
_Avoid_: adjustment, transaction, log entry

## Suppliers and ordering

**Supplier** (Lieferant):
A company the business buys products from.
_Avoid_: vendor, wholesaler

**Order channel** (Bestellweg):
How orders reach a supplier: email or WhatsApp.

**Order language** (Bestellsprache):
The language a supplier's orders are written in. Separate from the app language of the business.

**Lead time** (Lieferzeit):
How many days a supplier usually takes to deliver.

**Cutoff** (Bestellschluss):
The latest time of day an order reaches the supplier for its usual delivery, written as agreed
with the supplier (for example "3pm").
_Avoid_: deadline

**Order** (Bestellung):
What the business orders from one supplier at one time. It moves from draft to sent to (partially)
received.
_Avoid_: purchase order, PO, re-order (as a noun)

**Order line** (Position):
One product and quantity on an order. A line is either **automatic** (Automatisch: added because
the product reached minimum stock) or **added by hand** (Von Hand).
_Avoid_: item, row

**Max order** (Max. Bestellmenge):
The quantity a product is ordered at when it goes on an order.
_Avoid_: order quantity, reorder amount, maximum stock

**Step** (Schrittweite):
How much the − and + buttons change a quantity on a draft.

**Draft** (Entwurf):
An order still being prepared that the owner can change. Products reaching minimum stock are added
to their supplier's draft automatically.

**Ready to send** (Bereit zum Senden):
A draft with at least one line.

**Sent** (Gesendet):
An order the owner has sent to the supplier. It can no longer be changed.

**On the way** (Unterwegs):
Orders that were sent and are not fully received yet.
_Avoid_: pending, open, outstanding

**Delivery status**:
Whether an order message reached the supplier: on its way, delivered, not delivered, or (for
WhatsApp links the owner sends themself) unknown. About the message, not the goods.

**Failure alert**:
The message telling the owner that an order did not reach its supplier. The only thing Pantry
sends to the owner unasked.

## Receiving

**Receive** (Annehmen):
The owner recording how much of an order line arrived, which adds it to on hand. Each line is
received once, at any amount.
_Avoid_: check in, goods in

**Partially received** (Teilweise erhalten):
A sent order where some lines are received and others are not yet.

**Received** (Erhalten):
A sent order whose every line has been received.

**Difference** (Abweichung):
How much the received amount differs from the ordered amount on a line.

## Daily use of the app

**Brief** (Bericht):
The daily summary the app opens on: products at minimum, orders ready to send, orders on the way
and the earliest cutoff. It exists only in the app and is never sent.
_Avoid_: report, digest, dashboard, notification

**Read aloud** (Vorlesen):
The app speaking the brief in the app language.

**Ask** (Fragen):
The assistant tab where the owner asks about stock by voice or text. It can suggest counts, which
the owner confirms before anything is saved.
_Avoid_: chat, chatbot, AI

## Open questions

These are used inconsistently today. Decide each one, then update this file and the code or copy.

1. **Customer or business?** The admin panel says "customer" (Customer PIN, "a customer's product
   catalogue") for what the code and the café app call a business. Is a customer the business, or
   the owner as the operator's client?
2. **"Low" or "at minimum"?** The code says low; the UI says "At minimum". Pick one word for the
   same state.
3. **Bestand means two things in German**: the Stock tab and a product's on hand. Is that fine, or
   should on hand be "Aktueller Bestand"?
4. **Abweichung means two things in German**: count variance and receipt difference (English uses
   two words). Keep one German word or split them?
5. **Bestellt** is both "On order" (stock list) and "Ordered" (receiving). Same meaning, or not?
