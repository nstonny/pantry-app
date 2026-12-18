@AGENTS.md

# Pantry

Stock and re-ordering app for café owners, used mostly on a phone. Next.js 16 (App Router), Postgres
with Drizzle, next-intl (German and English), offline outbox (Dexie), pg-boss worker.
Who it is for and how it should look: `PRODUCT.md`, `DESIGN.md`. Words and what they mean:
`GLOSSARY.md`. Feature docs: `docs/`. Decisions: `docs/adr/`. The original spec:
`specs/001-stock-reordering-mvp/`. Project principles: `.specify/memory/constitution.md`.

## Commands

```bash
npm run typecheck && npm run lint && npm run i18n:check
npm run test:unit
npm run test:integration   # needs the dev database and the env, see below
npm run test:e2e           # builds the app, uses its own pantry_e2e database
npm run eval:count-sheets  # OCR eval, needs GOOGLE_VISION_API_KEY
npm run eval:count-sheet-match  # model eval, needs OPENAI_API_KEY (costs a little)
```

- Database and mail catcher: `docker compose -f docker/compose.yaml up` (Postgres on port 54329,
  Mailpit on 8025). Run migrations with `npx tsx --env-file=.env scripts/migrate.ts` (the
  `db:migrate` script does not load `.env`). Sample data: `npm run db:seed -- <business id>`.
- Integration tests need the env loaded: `(set -a; . ./.env; set +a; npm run test:integration)`.
- Run `typecheck`, `lint`, `i18n:check` and `test:unit` before every commit. CI runs all of them
  plus integration and e2e on every pull request.

## Gotchas

- `npm install` fails with a peer-dependency conflict (esbuild, vite, drizzle-kit). Use
  `npm install --force`. Do not use `--legacy-peer-deps`: it drops `vite` from the lockfile.
  CI uses plain `npm ci`.
- Node 24.7 or newer (built-in argon2). CI runs Node 24.
- This Next.js has breaking changes. Read the guide in `node_modules/next/dist/docs/` before writing
  Next.js code (see `AGENTS.md`).
- `AGENTS.md` is rewritten by `next dev`. Put project notes here, not there.
- Keys and secrets live in `.env` only (see `.env.example`). Never print them, commit them or paste
  them into chat. Keys are used server-side or in scripts, never in client code.
- Every user-facing string goes in both `messages/en.json` and `messages/de.json`. `i18n:check`
  fails when they differ. Error codes need an entry under `errors.<code>`.
- Tap targets are at least 44 px (an e2e test enforces it, at 390 px wide). Keep header actions
  short: a long one squeezes the page title to nothing on a phone.
- The browser's Next.js dev badge covers the middle of the Brief tab in dev mode. Click its right
  edge when testing by hand.

## Structure

- `src/domain/`: pure logic, no I/O (stock, reorder, brief, count-sheet validation).
- `src/server/services/`: business logic that talks to the database. `src/server/http.ts`: the
  `route()` wrapper (PIN gate, error envelope). `src/server/env.ts`: the env schema.
- `src/app/(app)/`: the signed-in screens. `src/app/api/`: route handlers. `src/client/`: client-only
  code (outbox, speech, Ask).
- Tests: `tests/unit`, `tests/integration`, `tests/e2e`.

## Working here

- Commit and push only when asked. Commit messages end with the `Co-Authored-By` trailer for the
  model that wrote them.
- Branch names follow `NNN-short-name` (for example `003-count-from-photo`).
- Docs for a feature live in `docs/<feature>.md`; update them when behaviour changes.
- Specs in `specs/NNN-*/` record what was planned for that feature and stop changing once it ships.
  They may be out of date: for how things work now, trust `docs/`, `docs/adr/` and the code. When a
  later change makes part of a spec misleading, add a one-line "Superseded by …" pointer there
  instead of rewriting it. Do not write specs for features already built: describe them in
  `docs/<feature>.md` and record their decisions as ADRs.
- Use the terms in `GLOSSARY.md` (English and German) in code, copy and docs, not the words it
  lists under _Avoid_. When a new term comes up or one changes meaning, update the glossary in the
  same change. It holds definitions only, no implementation details.
- Architecture decisions live in `docs/adr/` (see its README for when one is needed). Read them
  before changing something they cover. When a change makes a decision that is hard to reverse,
  surprising without context and a real trade-off, draft an ADR in the same change and add it to
  the index. Never rewrite an accepted ADR; supersede it with a new one.
