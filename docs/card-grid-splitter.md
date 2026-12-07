# Card grid splitter ("Split into grid")

Plan and progress tracker. One uploaded picture becomes a set of cards that combine into one full art.

**Status: M1–M5 done (both creators); owner test print pending.** Plan date: 2026-12-07.

## Decisions (confirmed by the owner)

- Lives inside each creator (Pokémon, Yu-Gi-Oh) as an export option that uses the card's own fields. No fourth
  creator page.
- Columns and rows are each 1–4, at least 2 pieces in total (2x2, 3x3, 4x4, 2x4, 4x2, ...), including long and
  tall "silly" cards such as 4x1 and 1x4.
- Binder gap is a typed field (0–20 mm, decimals allowed), defaulting to the owner's measured **9 mm**.
- Two looks:
  - **Jumbo:** one card over the whole grid, cut into pieces. By default it is "Border only" (the card's own
    outer border around the picture, with an optional title). Uneven Yu-Gi-Oh grids instead default to
    "Full card details".
    - "Full card details" uses the real card frame on square grids (2x2, 3x3, 4x4).
    - Uneven grids keep the border and add name and details in the corners, because the real frame would distort.
  - **Every card:** each piece has its own border, title and bottom details.
- Every card text: copied from the card's fields. Per-piece overrides are opt-in behind a radio button ("Same on
  every card" is the default), since the owner does not expect it to be a main use. Each card can change or hide
  individual fields, or be "Border and picture only". A blank field keeps the card's text; "Hide" removes it.
- Downloads: print-ready PDF and PNGs in one ZIP. (The preview image download was removed at the owner's request.)
- Spacing: "Binder" (picture behind the gaps is hidden) or "Edge to edge" (nothing discarded). Edge to edge has a
  "Preview with gaps between cards" checkbox that spreads the same pieces apart by the gap; downloads do not change.
- Image crop (drag) and zoom, working on desktop and mobile.

## Proposed defaults (not yet confirmed)

- The same gap is used between columns and between rows.
- Pokémon is built first, Yu-Gi-Oh second.
- Edge to edge in the Every card look can turn borders off for a seamless picture.
- Each piece is a standard card: Pokémon 63 x 88 mm, Yu-Gi-Oh 59 x 86 mm. The Pokémon jumbo size setting is
  ignored while splitting.

## Design

### One layout rule for everything

The grid is treated as a table in millimetres: `columns * cardWidth + (columns - 1) * gap` wide, and the same for
height. The picture is placed once on that table (crop and zoom), and every piece samples the area it sits on.
Edge to edge is a gap of 0. The preview, PNGs and PDF all use this one function, so they cannot disagree.

Print bleed benefits: the picture is continuous, so bleed between pieces (and wherever cropped-off picture
continues) is real picture instead of smeared edge pixels. Where the picture ends, and for a card border, the
creator's existing bleed treatment applies.

Because of the gaps, a square grid is up to about 3% wider than a single card (4x4 at 9 mm: 279 x 379 mm). The
plan for M2 is to stretch the real frame by that amount, which should not be noticeable.

### Code layout

| Part | Where | Notes |
|---|---|---|
| Grid geometry, crop limits, effective PPI | `lib/card-split/geometry.ts` | Pure functions, unit checked |
| ZIP writer (store only) | `lib/card-split/zip.ts` | No new dependency; PNGs are already compressed |
| PDF, 9 pieces per page | reuse `lib/card-sheet/` | More than 9 pieces gives several pages |
| Split panel and preview | `app/card-creator/shared/` | Used by both editors |
| Piece rendering | each creator's `render.ts` | Small additions: draw one window of a larger card or picture |

Everything runs in the browser, as today. No new packages are expected.

### User flow

1. Build the card and upload artwork as usual.
2. Open "Split into grid": columns, rows, look, spacing.
3. Drag and zoom the picture on the grid preview (touch: drag and pinch, plus a zoom slider and reset button).
4. Optionally override text on individual pieces by selecting one.
5. Download PDF, ZIP or preview image. Pieces are named by row and column, for example `r2-c3`.

## Known limits and risks

- **Image resolution.** Sharp 300 PPI at 4x4 with no gaps needs about 3295 x 4476 px with 9 mm gaps. The panel shows effective
  PPI and warns when low. The current upload limit (10 MB, 16 megapixels) is enough.
- **Frame resolution in the jumbo look.** Pokémon frames are about 745 x 1040 px, so at 4x4 the frame prints at
  roughly 75 PPI and looks soft. Text and uploaded artwork can still be drawn sharp. Yu-Gi-Oh frames are 813 x
  1185 or smaller; anime frames (421 x 614) will be softest.
- **Mobile memory.** Render and encode one piece at a time rather than one huge canvas. Keep the preview low
  resolution.
- **Renderer changes.** Both editors' normal single-card export must stay pixel-identical.
- Transparent parts of a picture show what the card has beneath its art, as on a single card, except in uneven
  jumbo grids and "Artwork only".
- Yu-Gi-Oh pieces are not corner-squared (their frames are already square); the preview rounds them by 1 mm.

## Milestones

Each one ends with a stop for the owner's review.

- [x] **M1 – Geometry.** `lib/card-split/geometry.ts` with checks: all grid sizes, gaps, crop limits, bleed
  sampling, PPI.
- [x] **M2 – Pokémon split panel and preview.** Grid choice, spacing, crop and zoom, both looks on screen, desktop
  and mobile layouts.
- [x] **M3 – Pokémon downloads.** PNG ZIP, print-ready PDF, preview image. Test print one 2x2 to confirm
  alignment and the binder gap.
- [x] **M4 – Per-piece overrides.**
- [x] **M5 – Yu-Gi-Oh.** Same panel, scale support in the renderer, Yu-Gi-Oh piece size.

## Low-resolution pictures (decided)

The panel shows the effective PPI and never blocks or alters the picture. No sharpening or upscaling (owner's
decision, 2026-12-07).

## Checks

- Existing: `npm run check:card-creators`, `npm run lint`, TypeScript check. Add split checks to the card-creator
  script chain in M1.
- Pieces reassemble to the original picture at gap 0.
- Single-card export unchanged.
- Live check at desktop and phone widths.

## Progress log

- 2026-12-07: Mockups made from `public/me.png` (outside the repo). Plan written.
- 2026-12-07: M1 done: `lib/card-split/geometry.ts` and `scripts/card-split-check.cjs` (11 checks, added to
  `check:card-creators`). All card checks, TypeScript and ESLint on the new files pass. The owner runs the dev
  server on port 3000; use it for the live checks from M2.
- 2026-12-07: M2 done. "Split into a card grid" in the Pokémon creator (`shared/SplitPanel.tsx`,
  `lib/card-split/compose.ts`); `renderPokemon` gained `omitArt` and `pokemonArtLayout`. M3 should draw pieces with
  `drawPiece` so downloads match the preview. Includes an "Artwork only" option for the Every card look.
  Live-checked on port 3000: 3x3 both looks, 4x1, 1x4, gap validation, drag, synthetic pinch, 375 px width. Not
  checked: a real phone, Trainer and Energy cards, other eras. `public/me.png` has transparent corners, which
  show as dark corners when it is the artwork.
- 2026-12-07: M3 done. Looks are now three radio buttons: Jumbo card, Every card, Artwork only. Downloads:
  print PDF (Card Sheet Maker page layout, 1 mm bleed, Letter or A4, multi-page via `pdf-lib`), ZIP of 300 PPI PNGs
  (0/1/2 mm bleed, own store-only writer) and a preview image. Code in `lib/card-split/export.ts` and `zip.ts`.
  Transparent artwork prints white in the PDF and stays transparent in PNGs. Sticker shadow lift is not applied to
  grid downloads. Live-checked by capturing the files in the page: 2x2, 4x4 (2 pages), 2x1, 4x1. Not checked: a
  real print, a phone download, A4 output.
- 2026-12-07: Owner feedback on M3. Pieces go onto real Pokémon cards, so only the standard card corner may show:
  `squareFrameCorners` now squares the enlarged jumbo frame's corners (replaces the flat corner fill, which printed
  lighter than the border). One bleed choice (0, 1 default, 2 mm) covers PDF and PNGs; 2 mm needs A4 for the PDF,
  and 0 mm leaves 2 mm of white between cards. Live-checked corners and PDF image sizes; not printed.

## Where bleed comes from

| Edge | Bleed content |
|---|---|
| Jumbo, between cards | Real continuation of the picture and frame |
| Jumbo, outer edge | Border colour extended |
| Artwork only | Real picture where it continues, else edge pixels extended |
| Every card | That card's own border extended, as on a single card |
- 2026-12-07: The mitred jumbo corner showed a 45° line (the border is a gradient). `squareFrameCorners` now only
  fills outside the frame's own curve, radially, leaving the frame art untouched. Preview image download removed.
- 2026-12-07: M4 done. "Every card" has a Card text picker (or tap a card in the preview) overriding name, HP,
  first attack and damage (name only for Trainer and Energy). Blank keeps the card's text, so a field cannot be
  emptied on one card. Edits stick to their row and column when the grid changes and are lost on closing the panel.
  `lib/card-split/piece-text.ts`. Live-checked: tap select, edits in preview and ZIP, 4x4 picker at 375 px.

- 2026-12-07: M5 done. The Yu-Gi-Oh creator has the same panel. `renderCard` gained an output size and `under` /
  `over` layers (what lies beneath and above the artwork), and `composeCardBleed` is shared with the single-card
  export. Per-card fields: name, ATK, DEF (only those the card prints). `lib/card-creator/split.ts`. Live-checked
  on port 3000: Normal 3x3 jumbo, 4x1, extended art with a per-card name, Grand Master 2x2, anime 2x2, Spell, PDF,
  375 px width, and a Pokémon ZIP afterwards. Not checked: a real print or phone, Link/Xyz/Fusion and god
  templates.
- 2026-12-07: Owner request: hide fields per card, and border-only cards. Hidden Pokémon HP drops the "HP" label,
  a hidden first attack drops its cost and text, and a hidden Yu-Gi-Oh ATK or DEF drops its label. Border-only
  cards keep a ring of the frame (`keepBorderOnly`); on Pokémon the stage badge is covered. Live-checked on 3x1:
  Pokémon standard and full art, Yu-Gi-Oh TCG and anime. Not checked: other Pokémon eras' border width, Grand
  Master and extended border-only cards.
- 2026-12-07: Owner feedback. Border-only means the plain outer border only: Yu-Gi-Oh black and grey (never the
  card-type colour; Grand Master keeps its own), Pokémon per-era widths. Hiding Pokémon HP also paints over the
  type symbol (`coverTypeSymbol`, positions measured per era). Jumbo defaults to border only; the same border
  replaces the silver frame on uneven grids. Live-checked: Yu-Gi-Oh TCG, anime and Grand Master; Pokémon Scarlet &
  Violet standard and full art. Not checked: border and symbol cover on other Pokémon eras.
