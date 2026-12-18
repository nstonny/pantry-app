# Pantry App

Minimum-stock ordering for independent cafés and restaurants, as a progressive web app.
Built spec-first with [Spec Kit](https://github.com/github/spec-kit).

- Constitution: `.specify/memory/constitution.md`
- Feature specs: `specs/` (the Ask tab, read-aloud and count from photo are documented in `docs/`)

## Screenshots

Made for a phone, shown here at 390 px wide with sample data.

| Brief                                                | Stock                                                | Order review                                                | Count                                                |
| ---------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| <img src="docs/screenshots/brief.png" width="200" /> | <img src="docs/screenshots/stock.png" width="200" /> | <img src="docs/screenshots/order-review.png" width="200" /> | <img src="docs/screenshots/count.png" width="200" /> |

## Run it

```bash
cp .env.example .env     # then fill in the values below
docker compose -f docker/compose.yaml up --build
# app:     http://localhost:3000
# mailpit: http://localhost:8025   (catches supplier and alert emails in development)
npm run db:seed -- <business id>   # optional: 4 sample suppliers and 13 products for one business
```

Required settings in `.env`:

| Variable                                | What it is                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `PANTRY_DATA_KEY`                       | Key that encrypts phone numbers and emails at rest and keys the PIN lookup. Keep it safe; losing it loses those fields and every PIN. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push keys (`npx web-push generate-vapid-keys`).                                                                                   |
| `SMTP_*`, `PANTRY_PUBLIC_URL`           | Outgoing email and the address the app is served at.                                                                                  |

WhatsApp Cloud API and email-delivery webhooks are optional (`WHATSAPP_*`, `EMAIL_WEBHOOK_SECRET`).

Two features switch on with their own keys and stay unavailable without them (the rest of the app
works either way):

| Variable                                    | Feature                                                                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_VISION_API_KEY`, `OPENAI_API_KEY`   | Count from photo. `OPENAI_MODEL` is optional (default `gpt-4.1-mini`). See [`docs/count-sheet-ocr.md`](docs/count-sheet-ocr.md). |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID` | The Ask tab. The agent is set up in the ElevenLabs dashboard, see [`docs/ask-agent.md`](docs/ask-agent.md).                      |

Keys stay on the server. Reading the brief aloud uses the browser's own voices and needs no key
([`docs/brief-read-aloud.md`](docs/brief-read-aloud.md)).

## Using it

**English.** The app opens in German. Your provider sets up your business and gives you a 6-digit PIN; the PIN alone opens your account (there is no setup step in the app). Count stock under Stock (tap a product, then Count); anything at or below its minimum goes into a
draft order per supplier. Review it under Orders and send by email or WhatsApp; when goods arrive,
receive each line. The app always opens on the Brief, which shows what is low, ready to send and on
the way (or "Nothing to order today."); it is shown only in the app and never sent by email,
WhatsApp or push. You are alerted only when an order is not delivered. Settings → Language switches the whole app between German and English
(a supplier's order language is set separately on the supplier). Tapping the Brief tab reads the brief aloud
(Settings → Read aloud turns that off on this device). To count many products at once, photograph a
handwritten count sheet under Stock → Count from photo: the app reads the lines, you check them and
tick the ones to save, and nothing is saved before you confirm. The Ask tab answers questions about
your stock, by voice or text, and proposes count changes that you confirm. Add it to your home screen to
install it; counts and receipts made offline sync when you are back online.

**Deutsch.** Die App startet auf Deutsch. Ihr Anbieter richtet Ihren Betrieb ein und gibt Ihnen eine 6-stellige PIN; die PIN allein öffnet Ihr Konto (die App hat keinen Einrichtungsschritt). Bestände zählen Sie unter „Bestand“ (Artikel antippen, dann „Zählen“); alles am
oder unter dem Minimum landet je Lieferant in einem Bestellentwurf. Prüfen Sie ihn unter
„Bestellungen“ und senden Sie per E-Mail oder WhatsApp; bei Lieferung buchen Sie jede Position ein.
Die App öffnet immer den „Bericht“: was knapp ist, was versandbereit ist und was unterwegs ist
(oder „Heute ist nichts zu bestellen.“). Er erscheint nur in der App und wird nie per E-Mail,
WhatsApp oder Push gesendet; nur wenn eine Bestellung nicht ankommt, erhalten Sie einen Hinweis. Unter „Einstellungen“ → „Sprache“ wechseln Sie zwischen Deutsch
und Englisch (die Bestellsprache pro Lieferant stellen Sie beim Lieferanten ein). Ein Tipp auf „Bericht“ liest den Bericht vor
(„Einstellungen“ → „Vorlesen“ schaltet das auf diesem Gerät ab). Viele Artikel auf einmal zählen Sie
mit einem Foto Ihrer handgeschriebenen Zählliste unter „Bestand“ → „Zählen per Foto“: die App liest
die Zeilen, Sie prüfen sie und haken an, was gespeichert werden soll; vor Ihrer Bestätigung wird
nichts gespeichert. Der Reiter „Fragen“ beantwortet Fragen zu Ihrem Bestand, per Sprache oder Text,
und schlägt Zählungen vor, die Sie bestätigen. Zum Installieren
zum Home-Bildschirm hinzufügen; Offline-Zählungen und -Wareneingänge werden später synchronisiert.

## Admin panel

One deployment serves several customers. The operator manages them at `/admin` (own sign-in, own
cookie; the customer PIN never opens it and admin credentials never unlock the customer app):
create and edit businesses, set or generate a customer's 6-digit PIN, deactivate or delete a
business, upload or update products from Excel/CSV, and read the audit log. See
[`docs/admin-panel.md`](docs/admin-panel.md).

There is no admin sign-up. Create the first admin directly in the database:

```bash
npm run admin:hash -- <username>      # prompts for a password, prints an INSERT statement
# run the printed INSERT against the Pantry database
```

Needs Node 24.7 or newer (argon2id password hashing is built into Node).

## Forgotten PIN

The admin resets it under Businesses → the business → Customer PIN (every device of that business is
locked and must enter the new PIN). On the server, as a fallback:

```bash
docker compose -f docker/compose.yaml exec app npm run pin:reset -- <business id>
```

## HTTPS

Installing the PWA, Web Push and the service worker need HTTPS (except on `localhost`). Put the app
behind a TLS-terminating reverse proxy (Caddy, nginx, Traefik) and set `PANTRY_PUBLIC_URL` to the
`https://` address. Leave `PANTRY_INSECURE_COOKIES` empty in production; it exists only so tests can
run over plain HTTP.

## Checks

```bash
npm run typecheck && npm run lint && npm run i18n:check
npm run test:unit && npm run test:integration && npm run test:e2e
```

More: [quickstart](specs/001-stock-reordering-mvp/quickstart.md).

## License

[MIT](LICENSE)
