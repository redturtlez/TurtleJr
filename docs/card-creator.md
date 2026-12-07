# Card creator — Phases 4 and 5

The route has been verified in the real Next.js development runtime and with
`npm run build`. Stop `next dev` before running a production build; both commands
write to `.next`, so running them together can temporarily remove the development
server's generated CSS.

The public `/card-creator/yugioh` page requires no login. `/card-creator` is now the
shared creator chooser. Existing Clerk proxy still protects `/todo`, `/budget`,
and `/health`; no authentication infrastructure was changed.

The page uses the site's shared CSS color variables and is linked from primary
navigation. Navigation switches to its accessible hamburger layout below 1280px.

The Normal Monster editor uses React controls and one Canvas 2D drawing path.
It supports nine text fields, seven attributes, levels 1–12, optional sticker,
local artwork, reset and layout guides. Text shrinks/wraps within inferred regions;
text that cannot fit is omitted with an explicit field error rather than clipped.
Substitute system serif fonts are labelled in the UI. Original-font fidelity,
Photoshop text justification and cross-platform identical glyphs are not claimed.

PNG/JPEG inputs are limited to 10 MiB, 8192 pixels per side and 16 million pixels.
Header signatures/dimensions are checked before decoding and decoded dimensions
are checked again. Artwork is center-cropped. ImageBitmaps are closed on replacement,
removal and unmount; stale asynchronous uploads are discarded. No uploaded images,
drafts or field values are sent to a server or persisted in browser storage.

## Files and verification

- [Page](../app/card-creator/yugioh/page.tsx) and [editor](../app/card-creator/yugioh/CardEditor.tsx).
- [Rendering](../lib/card-creator/render.ts), [text/crop layout](../lib/card-creator/layout.ts),
  [upload validation](../lib/card-creator/artwork.ts) and [model](../lib/card-creator/model.ts).
- [Prepared manifest](../lib/card-creator/normal.json), 63 selected PNGs in
  [public graphics](../public/card-creator/normal/), and five licensed TTFs in
  [public fonts](../public/card-creator/fonts/). No source PSD, source artwork,
  cached dynamic text, parser or Python dependency is deployed with this feature.
- [Preparation script](../scripts/prepare-card-template.cjs) bridges the approved
  Phase 3 output locally and checks hashes; it refuses to overwrite differing assets.

Run from this repository:

```powershell
node scripts/card-creator-check.cjs
node scripts/card-creator-check.cjs --serve
```

The second command serves the actual editor component in a credential-free local
harness at http://127.0.0.1:4173, with only local React and template resources.
It does not exercise Next routing or the shared Clerk layout. Six automated checks
cover public-route configuration, values, asset checksums/order, crop geometry,
wrapping and upload headers. Strict targeted TypeScript and ESLint checks passed.
Browser checks covered overflow reporting, invalid stats, reset, PNG upload,
malformed image rejection, removal and a 390px viewport without horizontal overflow.
Full Next app integration/build was not run because it loads existing environment
configuration; production/runtime route verification remains outstanding.

No deployment or asset publication was performed. Source artwork and all alternative
templates remain private in the independent extractor.

## PNG export and bleed

The Yu-Gi-Oh editor also offers a digital-use export with transparent 1 mm
rounded corners (12 px at 300 PPI). Rounded mode uses the 59 × 86 mm trim canvas
without bleed. Print exports remain square so the printer or physical corner die
can perform the cut.

[Print module](../lib/card-creator/print.ts) uses the same draw path as preview.
At 300 PPI, dimensions are rounded from millimetres using 25.4 mm/inch:

| Bleed per edge | Physical output | PNG pixels |
| --- | --- | --- |
| 0 mm | 59 × 86 mm | 697 × 1016 |
| 1 mm | 61 × 88 mm | 720 × 1039 |
| 2 mm | 63 × 90 mm | 744 × 1063 |

The trim is always 697 × 1016. Source-coordinate rendering (813 × 1185) is mapped
to that rounded trim rectangle with high-quality resampling. The tiny ratio change
is explicit: source and rounded print rectangles are not mathematically identical
ratios. This mapping is constant across all bleed choices. Integer centering may
allocate one more pixel to bottom/right, avoiding fractional-offset resampling of
the trim. Changing bleed never scales internal content.

Bleed repeats the separate outer border asset's edge pixels and corners only.
This is a limited edge-extension fallback, not recovered source material outside
the PSD. It may streak; the UI reports the limitation. An authored extended border
or a print shop's preferred margin treatment remains an alternative.

Preview shows the same export geometry. Download rerenders without guides, refuses
invalid/unfitted text, awaits fonts and embeds pHYs at 11811 pixels/metre (approximately
300 PPI). Print software may ignore this hint: print at the stated physical size,
without fit-to-page. File creation and download stay local; object URLs are released.
Names are fixed safe filenames and do not use user text.

## Supplied TCG fonts

The root archive was inspected and six TTFs were extracted locally with the already
installed UnRAR tool. No system-font changes were made. The original archive remains
unchanged and ignored. It has no accompanying license file and its OS/2 metadata has
restrictive embedding flags. On 2026-10-11, the user explicitly confirmed that their
license permits public web embedding and redistribution of these supplied files.

[Font loader](../lib/card-creator/fonts.ts) now loads five self-hosted TTF assets
automatically from [public fonts](../public/card-creator/fonts/). Matrix Small Caps 2
is used for names, Stone Serif italic for lore, Stone Serif small-caps bold for type,
Matrix Book for effect/card text, and Stone Semibold for editions. FontFaces are
released on unmount. No upload or system-font installation is required. The archive
still lacks the PSD's exact MatrixBoldSmallCaps and Stone Serif Medium faces, so
numeric/footer substitutions remain documented approximations.

Phase 5 checks: eight automated tests, strict targeted TypeScript and lint passed.
Browser loaded all four font roles and decoded exported PNGs at all three sizes.
The trim pixels were identical across bleed choices; preview matched decoded PNG
pixels exactly with guides off. Output was opaque; the download button prepared
the PNG. The integrated browser did not emit a download event, so an on-disk browser
download is not verified. These checks use the credential-free harness, not the full Next runtime.
# Typography and edition adjustments

## Template options (2026-10-11)

Normal, Effect, Fusion, Ritual, Synchro, Xyz and Link Monster, plus Spell and Trap Cards, are available. Switching preserves entered text/artwork
and all finishing options. Effect adds / EFFECT to the rendered type once, uses
upright Matrix Book for description, and has its original PSD frame. The font loads
automatically with the editor. Normal retains its approved
parameters. Export filenames identify the chosen template.

The Effect and Fusion recipes are in ../psd-extractor/recipes/ relative to the
website root; run `node scripts/prepare-card-variants.cjs` to verify/copy their
frames and generate compact manifests. Fusion includes a dedicated materials line
above its effect text and automatically renders / FUSION / EFFECT in the type line.
Ritual uses its blue PSD frame, Matrix Book effect text and automatically renders
/ RITUAL / EFFECT in the type line.
Token, Obelisk, Slifer and Ra (added 2026-11-21; listed by those short names) use their own hidden PSD frames
(same 813 x 1185 geometry as Normal/Effect) with the Effect text style. Token
appends / TOKEN to the type line; the three Egyptian God templates append / EFFECT.
Those suffixes follow printed-card convention and are inferred, not read from the
PSD; set Monster type to e.g. DIVINE-BEAST and Attribute to Divine for the gods.
## Rarity foils removed (2026-12-03)

The Yu-Gi-Oh Rarity dropdown (Secret, Mosaic, Shatterfoil) and its foil images were removed at the owner's
request because they did not print well. The corner sticker is unaffected.

## Anime style (2026-11-21)

A Style dropdown (TCG / Anime) sits under Card template. Anime is available for Normal, Effect, Ritual,
Fusion, Synchro, Xyz, Token, Link, Spell and Trap; the Obelisk/Slifer/Ra templates have no anime frame, so
the Anime option is disabled there and switching to them falls back to TCG.

Anime cards carry no name, type, effect or footer text: they show the artwork (a much larger window), the
frame, attribute (or Spell/Trap symbol), stars along the bottom, ATK and DEF in the frame's boxes, and for Link
the glowing arrow markers with "L-n" in the DEF box. The editor hides the text fields in this mode (entries are
kept if you switch back) and `validateCard` ignores them, so hidden text can never block a download.
Artwork crop and export options work as for TCG cards.

- The anime frame is the whole card: it is stretched over the entire canvas with no separate black border, and
  there is no corner sticker (the sticker option is hidden in anime mode).
- Corners are part of the Print bleed menu (both creators, `lib/card-creator/bleed-choice.ts`): None (rounded,
  transparent corners), 0 mm (square, trim size), 1 mm and 2 mm (square with bleed). There is no separate
  "Download as" or "Corners" menu. In Yu-Gi-Oh, anime cards default to 0 mm (like the show's artwork) and TCG
  cards to None; once the user picks one, it stays across style changes. Pokémon defaults to None, and its 0 mm
  choice makes the card a solid rectangle (`squarePokemonCorners`: soft or transparent outline pixels take the first
  solid colour inward), and 1/2 mm bleed repeats the squared card's edge pixels outward. The Pokémon preview shows the
  chosen corners and bleed (`renderPokemonPreview`, the same compose step as the download). Rounded files end in `-rounded.png`; 0 mm files end in `-0mm-bleed.png`.
- Bleed: for print export the card's own outermost pixel row/column is stretched outward (the TCG path
  stretches the black border graphic instead); the edge is first flattened onto the corner colour so no
  semi-transparent edge pixel (Link) leaves a see-through strip. The anime edges are not one flat colour (grey
  bevel, orange panel), so the bleed is a streak of the edge pixels, which blends naturally. The card sheet maker
  has a "Yu-Gi-Oh Anime" card type (59 x 86 mm, always 2 mm bleed) that uses the same own-edge method; it is a
  manual choice because its proportions are identical to plain Yu-Gi-Oh.
- Code: `lib/card-creator/anime.ts` (layout in a 421 x 614 design space stretched over the full canvas); data in `anime.json`; `animeParts(card)` in
  `model.ts` lists the images a card needs; `renderCard` branches to `drawAnime`.
- Reused PSD art: attribute, Spell/Trap symbol and one star image (scaled 28 design px per star).
- New images: ten anime frames and eight Link markers in `public/card-creator/anime/` (421 x 614 and small
  marker PNGs), stretched about 1.8x, so they are softer than the PSD frames. Provenance: Dueling Nexus card
  maker at the project owner's direction under a fair-use position; no permission obtained; credit undecided
  and deliberately not shown in the UI.
- Not included: anime Pendulum, Dark Synchro and Skill; no anime frames exist for the god templates.

Their recipes are token-, obelisk-, slifer- and ra-monster.json. No assets were
taken from third-party sites; everything comes from the project's own PSD.
Synchro uses its white PSD frame, Matrix Book text, / SYNCHRO / EFFECT, and a
dedicated Synchro-materials line. Fusion and Synchro share the stored materials
value so switching between them does not discard user input. The Synchro suffix is
an evidence-based inference because the PSD has no dedicated Synchro type specimen.
Xyz uses its black PSD frame and the twelve original Rank symbols, aligned from
left to right. Its control is labelled Rank, it shares the summoning-materials
field, and it renders / XYZ / EFFECT. A default black title becomes white on first
selection for legibility; users can still select any title color.
Link uses its original blue PSD frame, fixed LINK label and all eight original
directional arrow overlays. The user selects arrows directly; Link Rating is the
number selected and cannot drift out of sync. Link has no Level stars or DEF field,
renders ATK/LINK, shares the materials/effect layout, and appends / LINK / EFFECT.
Spell and Trap use their original PSD frames and shared Matrix Book card-text
region. Spell supports Normal, Continuous, Equip, Field, Quick-Play and Ritual;
Trap supports Normal, Continuous and Counter. Non-Normal choices use the original
PSD icons inside the type-line brackets. Their original Spell and Trap attribute
emblems render in the top-right nameplate. Card text scales down from the PSD's
29.46431px 1–5-line specimen when needed. These templates hide monster-only Attribute, Level/Rank, materials,
ATK and DEF controls. Invalid subtype values reset to Normal when switching families.
Existing Normal preparation stays independent. Both scripts reject modified outputs rather than silently replacing.
The template registry in lib/card-creator/model.ts holds the variant mechanics and
geometry. Pendulum remains intentionally deferred at the user’s direction.

## Automatic font loading

The five mapped TTFs are self-hosted and loaded through FontFace when the editor
mounts. Preview and export wait while loading; the UI reports success or failure.
The user confirmed public web-embedding and redistribution rights before these
assets were copied into the site. Refreshing now reloads them automatically.

## Positioning and text refinement (2026-10-11)

After upload, horizontal/vertical crop sliders select the visible region; zoom
ranges from 1x to 4x. At minimum zoom, an axis with no spare image area cannot pan.
Reset artwork position restores centered cover; a replacement upload does too.
Crop parameters are validated and shared by preview/export.

This update supersedes the Times stat mapping below: loaded Matrix Small Caps is
used with synthetic bold and up to42px fitting. Exact MatrixBoldSmallCaps remains
missing. Description uses 98% horizontal scale, 1em minimum line advance and
justified lines except paragraph endings, matching the reference layout more
closely. Type letters are 2px lower relative to brackets; field bounds are unchanged.

## PSD typography audit (2026-10-10)

The unchanged source hash matches the cached full inventory. Treat that inventory
as this template's authority, not a universal specification for every printing era.

| Field | PSD evidence | Browser mapping |
| --- | --- | --- |
| Name | MatrixRegularSmallCaps | Supplied Matrix Small Caps |
| Type | StoneSerifITCPro-Bold; initial 48.54531 vs caps 40.96011 | Supplied Stone Small Caps Bold, uppercase runs with PSD size ratio |
| Normal lore | StoneSerifITCPro-MediumItalic; transformed size about 27.6px | Supplied Stone Serif LT Italic, 28px maximum |
| ATK/DEF | MatrixBoldSmallCaps | Times New Roman Bold substitute |
| Serial/set/credit | StoneSerifITCPro-Medium | Times New Roman Regular substitute; credit uppercase |
| Edition | Stone Serif Semibold plus Bold st | Supplied Stone Semibold with smaller raised st |

Font loading remains local to the browser session. Select all supplied TTFs together;
loading another selection replaces the previous selection. Missing description/type
faces are now named in the status message. Register italic/bold faces with matching
FontFace descriptors; do not apply synthetic italic to an already italic face.

Research: the [publisher's Medium Italic listing](https://www.myfonts.com/products/pro-medium-italic-stone-serif-363597)
confirms the face; [Stone's specimen](https://stonetypefoundry.com/Resources/ITC%20Stone%20Specimen%20Book.pdf)
documents the family. These do not certify the archive's modified TTFs as exact
matches to the PSD or establish a universal official Yu-Gi-Oh font specification.

Sticker choices are None, Silver (existing Holo Sticker 3), Gold (visually reviewed
hidden Holo Sticker 4, raw layer 95b63bee4e0f02838c20a5f2). No recoloring. Credit's
right edge is 732 with a sticker and 785 without; guides and export share bounds.
The bridge verifies all 26 assets, including the pinned gold PNG checksum.

Load the supplied local TTFs after refreshing. Matrix Small Caps supplies the name;
Stone Serif Semibold supplies edition, registered at weight 600. Regular Times New
Roman supplies serial, set and credit; bold Times supplies stat numerals, calibrated
against the supplied Dolly examples. The archive has no regular Stone or exact
bold Matrix face; system-serif substitutions remain platform-dependent.

Edition presets: None, 1st Edition (smaller raised st), Limited Edition, Duel
Terminal. Title colors have eight named presets and a custom color picker. Silver
and gold are flat colors, not foil effects. All positions remain unchanged.

Credit automatically receives one copyright symbol when nonempty. Under Edition &
finishing details, choose bottom placement or the set-ID line below artwork.
The alternate region is inferred editor geometry. Preview, guides and PNG export
share the selected placement; the source PSD and raw manifest are unchanged.

## Pokémon eras

The Pokémon editor supports Sword & Shield and Scarlet & Violet as explicit eras.
Sword & Shield retains Basic, Stage 1, Stage 2, V, and VMAX plus the existing
Trainer and Energy families. Scarlet & Violet currently supports the standard
Basic, Stage 1, and Stage 2 Pokémon templates for all eleven selectable types.

Scarlet & Violet uses its native 745 × 1040 frame sources and dedicated layout
coordinates. Its attack, weakness, resistance, and retreat symbols use the local
Scarlet & Violet icon set. Export fits the composed card to the shared trim of
744 × 1039 px (62.99 × 87.97 mm at 300 PPI, matching a measured real card) before optional bleed is added.
It does this by copying whole pixels, never resampling (`trimFit` in `lib/pokemon-card-creator/geometry.ts`): a 745 × 1040 render loses its
last column and row, and a 747 × 1038 render (the other eras) is cropped evenly in width with its one missing row repeating the bottom edge.
Cards exported before this change were resampled by about 0.1 to 0.4% and are unchanged.

Only the 33 frames and 11 type icons required by these templates are deployed.
The complete authorized source mirror remains a local inventory and must not be
copied wholesale into the application's public assets.

### Scarlet & Violet Pokémon ex

Scarlet & Violet also supports Pokémon ex, Stage 1 ex, and Stage 2 ex for all
eleven selectable types. These templates use full-card artwork beneath transparent
745 × 1040 overlays, the local Scarlet & Violet ex name symbol, their dedicated
attack geometry, and the printed two-Prize rule panel. Pokédex statistics and flavor
text are omitted because these frames do not provide those regions.

Only 33 ex frames and the one ex name symbol were copied from the authorized local
inventory. Mega ex, Stellar Tera, Ancient/Future, and full-art ex variants remain separate
future templates because they require different overlays and layout recipes.

Standard Tera ex is now available as an ex-frame style for Basic ex, Stage 1 ex,
and Stage 2 ex across all eleven types. The 33 selected Tera overlays add the crystal
border and printed Tera rule while sharing the verified standard ex typography and
attack geometry. Stellar Tera and Tera full-art/golden variants remain deferred.

The ex overlays make their attack panel partially transparent. The renderer places
the matching type-specific Scarlet & Violet paper texture beneath that panel before
drawing the ex overlay, so Standard and Tera ex retain visible grain even when no
artwork is uploaded. Full-card artwork remains visible outside the textured panel.

Mega ex is available as Basic Mega ex, Stage 1 Mega ex, and Stage 2 Mega ex across
all eleven types. These 33 overlays share the textured ex attack layout and add the
three-Prize Mega Evolution rule. The renderer supplies the yellow outlined “Mega”
name treatment, the dedicated Mega ex symbol, and the top-right Mega-Evolved-form
banner. The Standard/Tera selector is intentionally unavailable on Mega stages.

Standard Pokémon, Pokémon ex, and Mega ex also offer Full Art illustration frames
for Basic, Stage 1, and Stage 2 across all eleven types (99 selected overlays). Full
Art extends uploaded artwork across the entire card and uses outlined dynamic text
for readability. It omits Pokédex/flavor controls and the ex paper-panel texture.
Tera Full Art, golden rarities, and other specialty treatments are not included.

Scarlet & Violet cards use the recovered ability badge and dedicated attack geometry.
The renderer automatically reflows one or two attacks around the optional ability:
two-attack layouts use a divider and shorter description limits so text stays above
the weakness, resistance, and retreat bar. Standard and Full Art cards share this
layout behavior, with outlined text enabled where the artwork treatment requires it.

Canvas rendering explicitly waits for every bundled Pokémon font family it uses.
The first preview therefore uses the same typography as later edits and downloaded
exports instead of briefly drawing and retaining browser fallback fonts.

Stage 1 and Stage 2 cards, including their supported ex and Mega variants, accept an
optional pre-evolution portrait. The portrait has independent horizontal, vertical,
and zoom controls and is clipped to the native Stage window for its era. Omitting the
portrait preserves the source placeholder and the text-only “Evolves from” fallback.

Collector details support optional common, uncommon, and rare symbols plus an optional
era mark. Pokémon cards use the selected Sword & Shield or Scarlet & Violet mark;
Trainer and Energy templates use the Sword & Shield mark that matches their current
frame family. Both symbol controls include a None choice, and all images are bundled
locally with the editor.

The copyright line is editable for every supported card family. Before drawing the
replacement, the renderer reconstructs the affected border pixels from the surrounding
frame; leaving the field blank produces a clean border. Scarlet & Violet uses a wider
repair region to remove the additional pale imprint embedded beside the source text.
This processing happens before collector fields are drawn, so set and regulation data
remain intact.

Scarlet & Violet ex and Full Art artwork is clipped beneath the opaque rounded frame,
preventing fallback or uploaded artwork from showing through its antialiased outer
corners. For bleed output, semitransparent frame-edge pixels inherit the nearest opaque
silver tone, preserving their smooth alpha edge without creating a light or colored
halo against the grayscale extension. The extension samples just inside the opaque
frame so local light and dark silver gradients continue naturally. Bleed exports use a
second copyright-free render only for their edge extension; the centered trim card
retains the user's copyright line without repeating it through the bottom bleed.

Collector and flavor placement follows separate source-derived recipes rather than one
shared footer. Sword & Shield places its set mark at the start of the collector row;
Scarlet & Violet standard places the regulation mark before the set mark, while ex
places the set mark before regulation. The custom set code and bundled era mark share
the native set-icon slot, preventing either from displacing the anchored card numerals.
Regulation marks use the source 26 px height and era-specific shape. Standard Pokemon flavor text is vertically
centered in the era-specific lower-right text box; ex, Mega, and Full Art frames omit it.

### Trainer and Special Energy full-art frames

Trainer cards (Item, Tool, Supporter, Stadium) and Special Energy offer Standard, Full Art and Golden Full Art
frames (`trainerStyle` / `energyStyle`). Basic Energy has no full-art frame. The extra frames are derived locally
from the existing clean frames by `node scripts/prepare-trainer-full-art-frames.cjs` (no network; `--out <dir>`
previews without touching `public/`): the Supporter full-art frame supplies the border, and each type's label, strips
and rules pill come from its standard frame; golden frames are a gold re-tint of the full-art ones. Frames were
rebuilt rather than copied from pokecardmaker.net because its downloads carry a baked-in creator watermark. The full-art Tool band (under the header) comes from `scripts/assets/tool-band-golden.png`, taken from pokecardmaker.net (that area has no watermark); the silver version is derived from it. Standard Tool descriptions start below their band. Dark text over artwork always uses a white outline, never a blurred glow.

## Card Sheet Maker (`/card-creator/sheet`)

Client-only: up to 9 PNG/JPEG card images (validated by `lib/card-creator/artwork.ts`: 10 MB, 8192 px, 16 MP) are
placed in a 3 x 3 grid and exported as a single-page PDF (US Letter or A4). Nothing is uploaded. Every image is
treated as a finished card with no bleed: it is scaled evenly to a Pokémon trim box (63 x 88 mm), then the bleed
and any leftover area (e.g. Yu-Gi-Oh's narrower 59 x 86 mm) are filled by extending the card's own edge pixels, giving
65 x 90 mm cells (1 mm sheet bleed, the default) or 67 x 92 mm cells (2 mm) at 300 PPI (`lib/card-sheet/bleed.ts`). Cells touch; the grid is centered
(`lib/card-sheet/geometry.ts`). The PDF is written by hand with no dependency (`lib/card-sheet/pdf.ts`): JPEG cells
(quality 0.95) plus vector 1 px white cut guides on the outer edge of each cell (the edge of the bleed, never the card) and optional crop marks (A4 only; Letter has
4.7 mm above and below the grid at 1 mm sheet bleed and only 1.7 mm at 2 mm). The same image may be used in several slots (Copy or re-upload). Checks:
`scripts/card-sheet-check.cjs`.
Sheet bleed (1 or 2 mm, default 1) applies to Pokémon cards; Yu-Gi-Oh cards always keep 2 mm (they fit in either cell). At 1 mm three rows are 270 mm tall,
inside Letter's 271.4 mm printable height with a 4 mm printer margin; at 2 mm they are 276 mm and the top and bottom rows are clipped. A Pokémon image with
more bleed than the sheet bleed is cropped evenly to it. Always print at 100% / Actual size, never Fit to page.

### Card Sheet Maker: jumbo layout

A "Sheet layout" radio (inside Page options, so the standard sheet stays the focus) switches from the 3 x 3 standard sheet to a 1 x 2 jumbo sheet: two jumbo Pokémon cards of 133.4 x 187 mm (physical size measured on a real card)
side by side on one landscape page (`SheetMode`, `gridFor`, `CARD_KINDS.pokemonJumbo` in `lib/card-sheet/geometry.ts`). Jumbo cards cannot stack (2 x 187 mm is taller than Letter or A4),
so the page is landscape and the cards stay portrait. The bleed is automatic (`jumboBleedFor`): the most of 2 or 1 mm that keeps the 4 mm printer margin on every side.
On US Letter that is 1 mm (135.4 x 189 mm cells, 4.3 mm side margins; 2 mm would leave 2.3 mm and clip); on A4 it is 2 mm (137.4 x 191 mm cells, 11.1 mm side margins).
Each layout keeps its own cards when you switch (rebuilt for the current bleed); jumbo cards are always the jumbo kind, and their type and bleed are never guessed from
proportions alone because they look almost identical to regular cards (only the bleed is guessed). Files are named `card-sheet-jumbo-<paper>.pdf`. 133.4 mm is 1576 px and 187 mm is 2209 px at 300 PPI.

Resolution warning: every card shows its effective PPI at its real size (`effectivePpi` in `lib/card-sheet/geometry.ts`: image pixels over the card plus its own bleed, lower of the two directions).
Below 270 PPI (`LOW_PPI_THRESHOLD`) the card gets a "Low resolution" note and the sheet a summary line; downloading is still allowed. A standard 744 x 1039 card placed as a jumbo card is about 140 PPI.
Regular exports are about 300 PPI and are not flagged.

### Pokémon creator: jumbo export

Export options → Card size → Jumbo exports the card at 133.4 x 187 mm (1576 x 2209 px at 300 PPI; 1599 x 2232 with 1 mm and 1623 x 2256 with 2 mm bleed, matching the jumbo sheet cells exactly;
`POKEMON_SIZES` and `pokemonPrintGeometry(bleed, size)` in `lib/pokemon-card-creator/geometry.ts`). Files are named `...-jumbo-300ppi-<n>mm-bleed.png`.
Unlike the standard export (which crops the 745 x 1040 render to 744 x 1039), the jumbo export draws the card directly at the larger size: `renderPokemon(..., output)` scales the drawing evenly
to cover the output (the under-1% overflow is cropped evenly), so text, outlines, shapes and uploaded artwork are drawn sharply at 300 PPI. The frame and icon bitmaps are fixed 745 x 1040 / 747 x 1038 assets and are enlarged
about 2.1x, so frame textures and small icons are softer than on a standard card; higher-resolution frame assets would be needed to fix that. The copyright-band repairs read and write device pixels, so they convert their rectangles with the
drawing transform (`deviceRect`; with no transform they behave exactly as before). The preview and the standard export are unchanged.
The "Open full-size preview" dialog draws the sheet at the PDF's 300 PPI; zoom with the buttons, slider, +/-/0 keys or
Ctrl+wheel, and drag to pan.

### Card Sheet Maker: clear sticker shadow lift

Laser printers have no white toner, so on clear sticker stock dark tones fill in and fine shadow detail clogs (plain paper prints fine).
The shadow lift (levels 0 to 3, 0 = off; `lib/card-sheet/shadow.ts`) is driven by each pixel's **brightest channel** (max of red, green, blue) and multiplies all three channels by the same gain, so a pixel is lifted only when
every channel is dark: vivid colors are left exactly as they were and dark colors keep their hue and saturation. Values of 3/255 or less stay as they are (black stays black) and the gain ramps in smoothly above that; it is steepest just above black
(slope up to 3 at level 3, so near-black tones are pushed apart rather than squeezed together) and fades to zero at 30% brightness, so any pixel with a channel above that is exactly unchanged. Above the peak the curve gives back
a little contrast (its slope drops to about 0.33 around 20% brightness at level 3); tones stay in order. Level 3 uses the strength the old level 5 had; levels 1 and 2 are one third and two thirds of it. One level is safe for a sheet with
both dark and bright images. It is applied only to the downloaded PDF (the on-screen preview is unchanged).
The "Download test sheet" button (`lib/card-sheet/shadow-image.ts`) makes a one-page 300 PPI PDF: one of your cards at all four levels (2 x 2), each with a strip of
gray squares (dark ones to judge the lift, then light ones that stay unchanged) and a strip of color squares (vivid ones that must not change, then four dark ones that may lighten), labelled, with every element at least 8 mm from the page edge. Print it on the sticker stock at 100%, pick the lowest level that keeps the
dark detail, then set that level for the sheet download. On browsers with the Web Share API for files (most phones) "Share test sheet…" and "Share PDF…" open the
share sheet (email, print). The PDF combiner has the same setting: it re-encodes every RGB JPEG in the combined file (JPEG quality 0.95, same pixel size);
other image types are left unchanged and counted in the status line. Do not lift sheets that were already downloaded with a lift (it would apply twice).
The Pokémon and Yu-Gi-Oh editors (Export options) have the same "Clear sticker shadow lift" setting plus an "Apply lift to" choice (default **Artwork only**; or **Entire card**).
Artwork only lifts the uploaded art bitmap (and Pokémon's evolution-box art) with `liftBitmap` before the card is drawn, so the frame, text and icons keep their exact colors; the whole-card
choice lifts the finished PNG just before encoding (`lib/card-sheet/shadow-canvas.ts`). Filenames get `-sticker-lift-N` (plus `-art` for artwork only); the preview is unchanged unless "Show the lift in the preview?" is Yes, the default once a level is chosen (a preview-only radio in both editors; `app/card-creator/useLiftedBitmap.ts`, `liftCanvasInPlace`).
The sheet maker and PDF combiner only receive flattened images, so their lift always applies to the entire card/page and shows a warning saying so; for an artwork-only result, re-export the
cards from their creators with Artwork only and leave the sheet lift Off. Apply the lift once only: not again in the sheet maker or combiner. The calibration sheet lifts the whole card image,
so its text looks grayer than an artwork-only print; the levels mean the same for artwork tones.
Tests: `scripts/card-sheet-check.cjs` (tone curve, calibration layout, combiner).

### Card Sheet Maker: card types and input bleed

Each slot has a type (Pokémon 63 x 88 mm or Yu-Gi-Oh 59 x 86 mm) and the bleed already in the image (0, 1 or 2 mm
per side), chosen after upload. Both are guessed from the image's proportions (`lib/card-sheet/detect.ts`: within 0.4% of one of the six shapes, otherwise left unset) and can always be changed; a card with no type blocks the PDF button until you pick one. The image is scaled to its real physical size (card
plus its own bleed), never stretched, and centered in the cell. Every card ends with exactly the sheet bleed (2 mm for Yu-Gi-Oh): missing bleed is extended from the
card's edge pixels, a card already at that bleed gets nothing added, extra bleed is cropped, and a smaller card (Yu-Gi-Oh) is centered with the rest
of the cell left blank. White guides are only the grid lines between cells (a # sign: two vertical, two horizontal), never inside a card or on the grid's outer edge; A4 crop marks follow each card's own trim lines on the grid's outer sides. Originals are
kept in memory only so a card can be rebuilt when its settings change. Measured at 300 PPI in the browser, card
frames printed within one pixel of their expected size and were centered within 0.08 mm.

### Combine sheet PDFs

Below the sheet maker, "Combine sheet PDFs" joins several PDFs (for example sheets downloaded above) into one multi-page
file, `card-sheets-combined.pdf`, so a run of sheets prints from a single file. It uses `pdf-lib` (MIT, added with
approval, loaded only when needed) via `lib/card-sheet/merge.ts`. Pages are copied as-is, so the embedded images are not
re-encoded, and each page keeps its own size: the paper type is read from each PDF's page dimensions (shown as Letter, A4
or a size in mm), so nothing needs selecting and Letter and A4 sheets can be mixed. Limits: 20 files, 25 MB each, 60 pages
in total. Files that are not PDFs, are empty, look cut off (no `%%EOF`), are password-protected or fail to parse are
rejected with a message. Output metadata is blank and timestamps are fixed, so the same inputs give identical bytes.
Everything runs in the browser.

## Performance notes

- **Yu-Gi-Oh layers load on demand.** `loadGraphics(urls)` in `lib/card-creator/render.ts` fetches only the layers a card draws (`requiredGraphicUrls(card)`, which mirrors `renderCard`/`renderPrint`, including the print border) and caches them. A default Normal Monster downloads 11 of the 63 layers (about 0.8 MB, not 5 MB); switching template or options loads the extra layers when needed. The editor renders only once every required layer is present. Keep `requiredGraphicUrls` in step with `graphics()` and the border lookup in `print.ts`.
- **Bundled card fonts load in parallel** (`loadBundledCardFonts`); none is registered unless all five load.
- **Pokémon frames use lossless WebP in five folders** (`ex`, `ex-ecard`, `scarlet-violet`, `sun-and-moon`, `x-and-y-black-white`; 1,025 files, about 137 MB smaller). Each file was verified pixel-identical to its PNG (same dimensions and alpha, same colour wherever a pixel is visible). Frames in the top-level, `trainer` and `energy` folders stay PNG because WebP saved little there and made seven files larger. `framePath` in `lib/pokemon-card-creator/model.ts` and `exTexturePath` in `render.ts` encode this split, so a new frame must use the extension its folder uses. `scripts/prepare-trainer-full-art-frames.cjs` still writes PNGs (trainer folder), which is consistent. Original PNGs were kept outside the repo.
- **Icons** live in `components/icons/` (import from `@/components/icons`), not `public/`, so they are not served as downloadable files.

## Positioning artwork on the preview

Both creators let the artwork be dragged on the card preview (mouse, pen or touch) and pinched to zoom
(`app/card-creator/shared/useArtDrag.ts`, math in `lib/card-creator/art-drag.ts`). Only a press that starts on
artwork is captured, so the page still scrolls elsewhere; on full-art cards that is the whole card. The Pokémon
pre-evolution portrait drags separately. The zoom slider stays visible; horizontal and vertical crop sliders are
behind "Show horizontal and vertical sliders" (also the keyboard route).
