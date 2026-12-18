# Count from photo (OCR + AI)

The owner photographs a handwritten count sheet (Stock tab, **Count from photo**, `/stock/scan`).
The app reads each line and proposes counts. **Nothing is saved until the owner confirms.**
Test sheets and expected results: [count-sheets/](count-sheets/README.md).

## Flow

```
photo -> POST /api/count-sheets/parse -> review screen -> POST /api/products/:id/counts (per line)
         1. OCR (Google Cloud Vision): image -> text rows, rebuilt from word positions
         2. O-to-0 fix on rows (src/domain/count-sheet.ts: fixLookalikeZero)
         3. AI model (OpenAI): photo + rows + this business's products -> matched lines
         4. Code checks (validateLines)
         (nothing is written here)
```

- The browser shrinks the photo to at most 2400 px before upload. The server accepts up to 8 MB.
- The photo is processed in memory and **not stored**. It is sent to Google Cloud Vision and OpenAI;
  the screen says so.
- Confirm saves each ticked line through the normal count endpoint, so it is an ordinary `count`
  movement with the reorder re-check. Each line has its own `client_mutation_id`, so a retry or a
  replay from the offline queue never counts twice.

## What the model does and what code does

| Model (fuzzy)                                                                                                                                                                                                                         | Code (strict, `validateLines`)                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Maps `Zwiebeln`, `Flur`, `Tomatos` to a product id from this business's list. Reads `12 kg Tomatoes` and `Tomatoes - 12kg` alike. Sees strike-through in the photo and uses a corrected figure. Returns no match instead of guessing. | An id not in the list is "no match". A missing or malformed quantity, a unit that cannot fit, or a letter O read as 0 needs checking. The same product twice with the same count collapses to one; with different counts both need checking. |

## Review screen

| Status                     | On screen                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------ |
| Matched                    | Ticked. Product and quantity editable.                                               |
| Needs checking             | **Not ticked**, with the reason. The owner fixes the number or product and ticks it. |
| No match                   | Greyed, cannot be saved (for example `Flippy ice cream scoops`).                     |
| Crossed out, repeated line | Greyed, not saved.                                                                   |

A zero read from the letter O (`O packs Butter`) always needs checking, because saving a false 0
sets stock to zero and can trigger a reorder.

## Configuration (server only)

| Variable                | Purpose                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `GOOGLE_VISION_API_KEY` | OCR. Create an API key restricted to the Cloud Vision API.                    |
| `OPENAI_API_KEY`        | Matching model.                                                               |
| `OPENAI_MODEL`          | Optional. Default `gpt-4.1-mini`. Must accept images and schema-checked JSON. |

Without the two keys the route answers `503 count_sheet_not_configured`.

## Evals (call the real APIs, cost a little)

```bash
npm run eval:count-sheets        # OCR only, against docs/count-sheets/expected.json
npm run eval:count-sheet-match   # OCR + model + checks; add -- --verbose for every line
```

Results on the five sheets in `docs/count-sheets/` (40 lines): OCR alone 40/40; with the model
`gpt-5.2` 40/40, `gpt-4.1` 40/40, `gpt-4.1-mini` 40/40 (three runs), `gpt-4o-mini` 37/40. The
default is `gpt-4.1-mini`, the cheapest that scored perfectly. The OCR alone cannot see
strike-through (`de/crossed-out` is read as `4,5kg 5kg`); the model does, from the photo.

## Limits

- Five sheets, all written by one person; the prompt and checks were tuned on them. Add sheets
  (and `expected.json` entries) before trusting a new handwriting style.
- A zero glued to its unit (`Opacks`) is not caught by the O-to-0 rule.
- Parsing needs a connection. Saving a confirmed line reuses the offline queue.
- Entry point is the Stock tab only; the Ask tab does not use it.
