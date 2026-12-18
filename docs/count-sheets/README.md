# Handwritten count sheet samples

Photos of handwritten count sheets, in English and German, for trying the planned
"photograph a count sheet" flow: OCR, then LLM matching to products, then review, then save.
The set is kept small on purpose (MVP): four variants, each testing one thing.

```
count-sheets/
  en/  clean.png  quantity-first.png  messy.png
  de/  clean.png  crossed-out.png
```

| File | What it tests |
| --- | --- |
| `en/clean.png`, `de/clean.png` | Baseline in both languages: numbered `Product - quantity unit` lines. Decimal point in English, decimal comma in German. |
| `en/quantity-first.png` | Quantity first (`12 kg Tomatoes`), no numbering. Includes a written `0`. |
| `de/crossed-out.png` | A struck-out quantity with a correction, in German. |
| `en/messy.png` | Misspelling, a German name on an English sheet, a duplicate product, a missing quantity and an unknown item (table below). |

The earlier smudged variants and the other-language copies of the crossed-out and
quantity-first sheets were removed: smudging only tests photo quality, and the language is
already covered by the two clean sheets.

## Expected results

Read from the images, so check them against the photos before using them as test fixtures.
The sheets do not all show the same values.

| Product | `en/clean` | `de/clean` | `en/quantity-first` | `de/crossed-out` |
| --- | --- | --- | --- | --- |
| Tomatoes / Tomaten | 12 kg | 12 kg | 12 kg | 12 kg |
| Flour / Mehl | 3.5 kg | 3,5 kg | 3.5 kg | 3,5 kg |
| Olive oil / Olivenöl | 2 bottles | 2 Flaschen | 2 bottles | 2 Flaschen |
| Onions / Zwiebeln | 8 kg | 8 kg | 8 kg | 8 kg |
| Rice / Reis | 4.5 kg | 4,5 kg | 4.5 kg | **5 kg** (4,5 struck out) |
| Eggs / Eier | 2 trays | 2 Trays | 2 trays | 2 Trays |
| Butter | **2 packs** | **2 Packungen** | **0 packs** | **2 Packungen** |
| Milk / Milch | 6 L | 6 L | 6 L | 6 L |

Notes:

- **`de/crossed-out`:** the corrected `5 kg` is written next to the struck-out line, and the
  line is then repeated below as `5. Reis - 5 kg`. There are two Rice lines with the same
  quantity; the pipeline should save one count, not two.
- **Clean sheets:** the Eggs line has a note, `(30 each)` / `(30 Stück)`. The count is 2 trays,
  not 30 or 60.
- **`en/quantity-first`:** `0 packs Butter` must save as a real count of 0, not be skipped.
- **Dates:** the clean sheets say `3.12.2026` / `03.12.2026`, the others `3.12`. Counts are
  saved with the time of the count, so the sheet's date is not needed.
- Units are written as words (`bottles`, `trays`, `Flaschen`, `Packungen`) and have to be
  compared with each product's stored unit.

## `en/messy.png`

The only sheet that tests the "no match" and "needs checking" behaviour, which is what stops a
wrong count from being saved silently. It was photographed with this content (date 3.12.2026):

| Line | Written | Expected |
| --- | --- | --- |
| 1 | `Tomatos - 12 kg` | Matches Tomatoes, 12 kg (misspelling) |
| 2 | `Flour - 3,5 kg` | Matches Flour, 3.5 kg (decimal comma on an English sheet) |
| 3 | `Zwiebeln - 8 kg` | Matches Onions, 8 kg (German name on an English sheet) |
| 4 | `Onions - 8 kg` | Matches Onions, 8 kg. Same product and same quantity as line 3: one count, not two |
| 5 | `Rice -` | Matches Rice but has no quantity: flagged "needs checking", not saved |
| 6 | `Flippy ice cream scoops - 2` | No match (not a stock item): shown as unmatched, not saved |
| 7 | `Butter - 2 packs` | Matches Butter, 2 packs |
| 8 | `Milk - 6 L` | Matches Milk, 6 L |
