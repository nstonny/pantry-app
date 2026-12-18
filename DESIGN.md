---
name: Pantry
description: A warm, organic stock re-ordering app for café owners: forest green, ivory, terracotta and beige, with an editorial serif.
colors:
  paper: "#faf5ec"
  surface: "#fffdf8"
  ink: "#1f2a22"
  ink-muted: "#6a6354"
  rule: "#ece3d2"
  control: "#8f8570"
  accent: "#3b7d5a"
  accent-ink: "#24573f"
  accent-deep: "#17402c"
  accent-soft: "#e4eedf"
  danger: "#a8281f"
  danger-soft: "#fbe4df"
  warn: "#9a4423"
  warn-soft: "#f8e3d6"
typography:
  display:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  caption:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
rounded:
  sm: "12px"
  card: "16px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.accent-ink}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  tag:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  hero-card:
    backgroundColor: "{colors.accent-deep}"
    textColor: "#ffffff"
    rounded: "{rounded.card}"
    padding: "20px"
---

# Design System: Pantry

## Overview

**Creative North Star: "The Warm Café Counter"**

Pantry is a warm, organic counter for a café's daily ordering ("Café Stock: Warm & Organic"): ivory page, cream cards, deep forest green, and terracotta when something needs attention. An editorial serif gives headings a premium, café-menu feel while body text stays in a friendly sans.

The mood is calm, tidy and approachable. Cards float on the page with a gentle shadow, status is carried by small soft-colored pills, and the most important sentence of the day sits in a deep-green hero card.

**Key Characteristics:**

- Warm ivory page (#faf5ec) with cream cards; no hairline boxes.
- Fraunces serif for titles and the daily summary, Figtree sans for everything else.
- Rounded everywhere: 12px controls, 16px cards, full pills for status.
- Forest green is the only brand color; terracotta and red mean status.
- Mobile first with a bottom tab bar.

## Colors

### Primary

- **Forest Green** (#24573f, `accent-ink`): primary buttons, active links, selected toggles and tab.
- **Leaf Green** (#3b7d5a, `accent`): focus ring, hover borders, small accents.
- **Deep Forest** (#17402c, `accent-deep`): hero card, button hover.
- **Sage Wash** (#e4eedf, `accent-soft`): count pills, "on order" tags, active tab pill, hover tint.

### Neutral

- **Ivory Paper** (#faf5ec): page background and theme color.
- **White** (#ffffff, `surface`): cards, inputs, bottom bar.
- **Deep Green Ink** (#1f2a22): text. **Moss Grey** (#6a6354): secondary text.
- **Hairline** (#ece3d2): dividers inside cards. **Latte Stroke** (#8f8570, `control`): outlines of inputs and toggles (3.3:1 on white).

### Status

- **Terracotta** (#9a4423 on #f8e3d6): low stock, not yet ordered.
- **Brick** (#a8281f on #fbe4df): errors and failed orders only.

### Named Rules

**The One Green Rule.** Green is the only brand hue. Terracotta and red are status, never decoration.

**The Light Only Rule.** One theme, no dark mode.

## Typography

**Display:** Fraunces (with Georgia, serif) for titles, section headings and the summary. **Body:** Figtree (with system-ui, sans-serif).

### Hierarchy

- **Title** (700, 1.5rem): screen titles; **Section** (700, 1.125rem): card headings.
- **Body** (400, 1rem), **Label** (500, 0.875rem), **Caption** (600, 0.75rem): tags and the 11px tab labels.

Numbers use tabular figures.

## Layout

Single column on phones (content max 36rem, 16px gutters, cards 16px apart), bottom tab bar with safe-area inset (no sidebar; a tablet layout is deferred). Touch targets are at least 44px; rows at least 56px.

## Elevation & Depth

Soft, low shadows: cards use `0 1px 2px` plus `0 6px 20px` at about 5–6% green-black. The sticky header is translucent paper with a light blur. Hover and selection use sage tints, not heavier shadows.

## Shapes

12px corner on controls, 16px on cards and the hero, full pills for tags and count badges. No sharp corners, no left-border accents.

## Components

- **Buttons:** 44px tall, semibold. Primary is Forest Green with white text; Outline is white with a sage stroke; Danger is white with a brick outline.
- **Inputs:** white, 12px corner, sage stroke, green border and ring on focus.
- **Cards:** white, 16px corner, soft shadow; rows inside are divided by hairlines.
- **Tags:** soft pills: sage (ok/draft), terracotta (low), brick (critical), grey (neutral).
- **Count pill:** sage pill with a tabular number beside a section heading.
- **Hero card:** Deep Forest with white text and a faint leaf sprig in the corner; holds the morning summary in the serif face.
- **Review status tags** (count from photo): sage for matched, terracotta for needs checking, brick for unmatched, grey for struck out and duplicate. Rows that can be saved start ticked only when matched; the reason a row needs checking is written out, not just coloured.
- **Secondary action link:** a full-width outline button (44px) above a list, used for an action that is not the page's main one (for example Count from photo on Stock). Not placed in the header, where it would squeeze the title on a phone.
- **Navigation:** six tabs (Brief, Stock, Orders, Suppliers, Ask, Settings); the active tab has a bold green label and a green tinted icon, inactive tabs are grey outline.

## Do's and Don'ts

### Do:

- **Do** put content on white cards over the sage page.
- **Do** use pills for status and keep red for real failures.
- **Do** keep controls 44px tall and every string in the catalogues (de/en).

### Don't:

- **Don't** add a second brand hue, gradients or heavy shadows.
- **Don't** use sharp corners, cool greys or pure white.
- **Don't** hard-code text in components.

## Admin panel (Leitstand)

The operator's admin panel (`/admin`) is a separate design world, ported from gildepilot's
"Leitstand" (`DESIGN.md` and `apps/web/src/app/globals.css`) and scoped to
`.admin-root` in `src/app/admin/admin.css`. The customer app above is unchanged. Visual parity with
gildepilot is the acceptance bar; there are no deviations in colour, type or shape (customer
branding such as logos and photos is not carried over).

- **Materials:** enamel ground `#e2e5e1`, enamel panel `#f5f6f3`, panel-2 `#eceeea`, graphite ink
  and board `#16181b`; dark theme night ground `#0e1012`, night panel `#171a1d`, night ink `#edebe4`.
- **Signal and lamps:** one amber signal `#ffc629` (focus ring in dark mode, one live emphasis per
  screen). Status is a lamp, dot plus word: ok `#2fbf6b`, warning `#ffb020`, error `#ff4d4f`, idle `#8b9096`.
- **Type:** Archivo (UI, 14px base, headline 22px/600, title 16px/600, uppercase 12px labels with
  0.08em tracking), JetBrains Mono for codes (Product IDs, PINs, action names); every number tabular.
- **Shape and depth:** radii 3px (controls), 4px (panels), 2px (flap cells); 1px hairlines; flat, no
  gradients, glows or soft shadows. Selection inverts (graphite row, enamel text).
- **Shell:** graphite header bar (brand, current business as split-flap cells, theme and language
  switches, user menu with sign-out) and a navigation rail from 1024px (Businesses, Products,
  PIN & devices, Audit log); below that the rail is a horizontal strip. The active item is inverted.
- **Themes:** light and dark follow the system; a manual choice (cookie `pantry_admin_theme`) is
  applied on the server, so there is no flash on load.
- **States:** loading skeletons (`loading.tsx`), empty states, error state with retry
  (`error.tsx`); upload preview and result panels. Sign-in is a single column that works to phone width.
- **Accessibility:** keyboard navigable, visible focus, labelled controls, reduced motion respected
  (flaps and skeletons stop); strings in German and English.
