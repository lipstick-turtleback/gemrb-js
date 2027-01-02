# GUI fonts law — fonts.2da, LoadFonts, GetFont

[Executable tests](../../test/interface/fonts.test.js) · [The draw shapes as pixels](../../test/interface/fonts.draw.test.js) · [Stock BG2:EE table](../../test/interface/fonts.bg2ee.test.js) · [TooltipFont call site](../../test/interface/fonts.tooltip.test.js) · [BAM font metrics](../../test/interface/fonts.metrics.test.js) · [Window drawing](window-drawing.md) · [Bitmap resources](../resources/bitmap-resources.md)

Ported slice r1015 (`core/Interface.js` — `loadFonts` / `getFont` /
`getTextFont` / `getButtonFont` / `setFontConfigResRefs`, wired in
`boot.js`; pinned by `packages/engine/test/fonts-table.test.js`).
Glyph-layout law (baseline, line height, numeric/state fonts) lives in
[`bitmap-resources.md`](../resources/bitmap-resources.md) § BAMFontManager.

## The table: fonts.2da

`Interface::LoadFonts` (`Interface.cpp:1248–1287`), called from `MainInit`
(`Interface.cpp:549`, after palettes + the `defsound` table and **before**
`PreloadColors` at `Interface.cpp:550`), reads `fonts.2da` and builds the `fonts` map
(Interface.h:406): **RESREF → Font**. The RESREF column is the name every
consumer uses; the FONT_NAME column is the resource actually loaded.

Columns read per row (`QueryFieldUnsigned<ieWord>` / `QueryFieldSigned<int>`):

| column      | meaning                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------- |
| `RESREF`    | map key — what CHU controls and GUIScript hand to `GetFont`                                  |
| `FONT_NAME` | resource to load through a FontManager plugin                                                |
| `PX_SIZE`   | TTF-only; **ignored by BAM fonts** (comment at Interface.cpp:1267)                           |
| `STYLE`     | parsed (`:1268`), passed to `GetFont` (`:1275`) and **ignored by every manager** — see below |
| `BACKGRND`  | nonzero → the font prints with its background glyph box                                      |
| `FLAGS`     | `& 1` → `preferBAM` — picks `IE_BAM_CLASS_ID` vs `IE_TTF_CLASS_ID`                           |

Nothing reads the `STYLE` column, and there is no outline or shadow style anywhere to read it
into: `FontStyle` is `NORMAL (0x00) | BOLD (0x01) | ITALIC (0x02) | UNDERLINE (0x04)`
(`Font.h:30–35`); the BAM plugin takes the argument unnamed
(`BAMFontManager::GetFont(unsigned short, FontStyle /*style*/, bool)`, `BAMFontManager.cpp:34`)
and the TTF plugin does the same (`TTFFontManager.cpp:87`), while the block that would derive a
style from the loaded face is **commented out** (`TTFFont.cpp:59–114`, "font styles are non
functional too" at `:113`). A sweep of `core/GUI/TextSystem` for "shadow" or "outline" finds
nothing (positive control: the same sweep finds "palette" eight times in `Font.cpp`). So a
"shadows the text" or "outlined font" claim has no engine mechanism behind it on any game.

Fatal failures, both of which abort boot:

- no table → `ThrowException("Cannot find fonts.2da.")` (Interface.cpp:1253);
- unresolvable FONT_NAME → `error("Core","Unable to load font resource: {} for ResRef {}
(check fonts.2da)", …)` (the call at Interface.cpp:1278, inside the `if (!fnt)` block at
  `:1277–1279`) — `error()` is `[[noreturn]]` (Logging/Logging.h:36–43: FATAL log, then
  `exit(1)` at `:42`). The JS port **throws** with the same message after the FATAL log
  (a browser has no exit).

## preferredType is a hint, not a forced plugin

`gamedata->GetResourceHolder<FontManager>(font_name, true, preferBAM ?
IE_BAM_CLASS_ID : IE_TTF_CLASS_ID)` — the third argument is only a **lookup-order
hint**: `ResourceManager::GetResource` (`core/ResourceManager.cpp:194–213`)
tries the preferred resource type first and then the other type. BG2:EE ships a
`NORMAL.TTF` as well as a BAM. The authored Records stat name labels use the
font without a color override (GUIREC window 2, justification 0x52;
`CHUImporter.cpp:291–331`, `Label.cpp:25–33`). The engine registers the
preferred TTF through the same ported Font pipeline as every other font.

The web raster driver opens the face asynchronously and returns glyph coverage
and metrics where upstream uses FreeType (`TTFFontManager.cpp:82–151`,
`TTFFont.cpp:24–202`). The engine owns the palette, baseline placement, blank
glyphs, kerning cache, and font registry. Canvas hinting and missing-glyph
fallback can differ from FreeType. A host without a face raster driver uses BAM.

## The consumers: GetFont and the two ini defaults

- `Interface::GetFont(resref)` (`Interface.cpp:1670–1677`) — map lookup,
  **silent nullptr** on miss. CHU control creation resolves each control's font
  field here (`CHUImporter.cpp:240`, :269–270, :305) and GUIScript does the same
  (`GUIScript.cpp:2006`, :2016, :2070, :2564–2570). Our CHUImporter already
  threads `services.getFont`.
- Two `[resources]` ini keys pick engine-wide defaults via `ASSIGN_RESREF`
  (macro at Interface.cpp:1513–1514): **ButtonFont** (:1519) and **TextFont**
  (:1523). `GetTextFont` (:1679–1682) feeds `TextEdit` ctor (TextEdit.cpp:17),
  `GameControl` (GameControl.cpp:613), `View` (View.cpp:286) and the overhead-text
  layer (`OverHeadText.cpp:186,194` — actor names and floating damage/heal text);
  `GetButtonFont` (:1679–1682) is the `Button` ctor default (Button.cpp:23) —
  CHU Buttons carry no font field, so their label draw will use this default.
  TooltipFont (:1519) is the hint's own font: `CreateTooltip` builds it with
  `GetFont(TooltipFontResRef)` instead of the text font (:1973–1980), and MovieFont (:1520)
  is the subtitle font the movie player is constructed with (:2195). Both are live — the
  tooltip call site is pinned in
  [fonts.tooltip.test.js](../../test/interface/fonts.tooltip.test.js).

- **Port deviation (owner request 2026-12-23): text over heads uses `NORMAL`.** The original draws it
  with `FLOATTXT`, which is Tahoma Bold in BG2:EE. The web host passes `OverheadFont: "NORMAL"` to
  `bootEngine`, the font of the message and dialog window. It counts for the Enhanced Editions only.
  Without the option, or with a font the game does not have, it is `GetTextFont` as upstream.
  Everything else that asks for the text font still gets `FLOATTXT`.
- The vendored unhardcoded tables ship `TextFont = FLOATTXT`,
  `ButtonFont = STONESML` (`data/unhardcoded/bg2.js` :76/:79).

## Data census (what actually resolves)

In this checkout **neither root ships a `FONTS.2DA` resource at all** — there is
no `FONTS` entry of any resource type in the classic demo's `chitin.key`, and none
in the BG2:EE one either, so `LoadFonts` reads GemRB's own vendored table, mounted
**below** the game files (`unhardcoded/<GameType>`, `Interface.cpp:388–399`) so a
mod's loose `fonts.2da` still shadows it. Both facts are pinned by
[the BG2:EE test](../../test/interface/fonts.bg2ee.test.js).

The three vendored variants are byte-for-byte the same shape: 15 numbered slots
with `#10 STONESM2` commented out → 14 live rows, `FONT_NAME == RESREF` on every
row (pure BAM — EE's TTF fonts are for its own Lua UI; the CHU GUI draws BAM
glyphs), `PX_SIZE = 14` throughout, `STYLE = 1` on STONEBIG/STONESML/STONSML, and
`BACKGRND = 1` on **NORMAL, FLOATTXT, TOOLFONT, TOOLTIP** (the two-pass glyph
blit). They differ in exactly one column: `unhardcoded/bg2ee` and `unhardcoded/bgee`
set **`FLAGS = 1` on STATES/STATES2** (prefer the BAM plugin), `unhardcoded/bg2`
leaves them at 0. Everything else is the classic mapping.

Because `BG2:EE` ships no TTF for the CHU names and `bg2ee`'s state rows are
BAM-first, every CHU font on the stock install resolves as a BAM font.

Headless verification (r1015 for the demo, re-pinned for the EE root): booting
resolves all 14 rows, `getFont("normal")`/`getFont("STATES")` hit, the commented
`STONESM2` is a miss (null), and `getTextFont()`/`getButtonFont()` resolve
FLOATTXT/STONESML through the ini (line heights 13 and 16 on BG2:EE).

## Plain letters in place of small capitals (PLAINLABEL-1)

`STONESML` and `STONEBIG` have small capitals where other fonts have small letters. **Port deviation (owner request):** in the Enhanced Editions
every label and text box that names one of them is drawn with `NORMAL` at 17 px (`plainFonts` of the profile → the font `LABEL`), and so are the rows of Assign
Keys, Hidden Options and the Help pages. The record of IWD:EE is such a box. Buttons keep `STONESML`, because their captions are all in large capitals, where it has no small ones.

## Larger letters for a page of text (PAGETEXT-1)

Most texts of the Enhanced Editions name `NORMAL`, which is 14 px high. **Port deviation (owner request):** a text box or a field to write in that
is at least as large as `pageFont` of the profile says (270 by 160 pixels) is drawn with `LABEL`, 17 px (`pageFontFor` in `CHUImporter.js`). A smaller box
keeps its letters, because more lines fit so. `TOOLFONT`, the bold italics of the records, shops and item pages, is a font of `plainFonts` since then.

## A line break behind a wrapped word (WRAPBREAK-1)

`Font::StringSize` (`core/GUI/TextSystem/Font.cpp:571–660`) has one flag for a new line. When a word does not fit and a line break comes right behind
it, two lines end but one is counted, so the text is measured a line too low. **Port deviation (rule 25):** both are counted (`stringSize` in `Font.js`).

## Only whole lines in a box that scrolls (WHOLELINES-1)

Upstream draws every line that touches the box, so the first and the last were often cut through the middle of their letters. **Port deviation
(rule 25):** in the Enhanced Editions the visible part ends between two lines (`wholeLinesIn` in `TextContainer.js`, `TextArea.wholeLines`). Three pixels of the
space around the letters may be cut, and a box lower than three lines shows what it can. The entries of a list go by the height of the
list, not by their own. The log of the game keeps its own way.

## BAM font metrics (pinned here)

The long form lives in [`bitmap-resources.md`](../resources/bitmap-resources.md#bam-fonts-and-plain-text-layout);
the four facts a reader needs before touching a font, all from
`plugins/BAMImporter/BAMFontManager.cpp:34–105` and `core/GUI/TextSystem/Font.cpp:193–218`:

- **Baseline and line height are the _magic_ frames, not the glyphs.** A multi-cycle font takes
  `baseLine = GetFrame(0, 0)->Frame.h` — frame 0 **of cycle 0** — and
  `lineHeight = GetFrame(0, 1)->Frame.h` — frame 0 **of cycle 1** (`:65–73`). A one-cycle
  ("numeric") font has `baseLine = 0` and `lineHeight = GetFrame(0)->Frame.h` (`:67–69`).
  Reading them as "cycle 0, frames 0 and 1" is the mistake this sentence exists to prevent.
- **Port deviation (FONTDASH-1): characters beyond U+00FF use the glyph the font has.** The fonts
  keep the dashes, curly quotes and the ellipsis at their Windows-1252 bytes (`0x85`–`0x97`), and the
  text is Unicode. Upstream finds no glyph and draws a blank of no width: BG2:EE has the em dash in
  2,808 texts and the en dash in 668. `loadBamFont` adds an alias for each of them, and for the
  accented letters of U+0100–U+017F the plain letter. The state fonts, which number icons, are left out.
- **The char code is a 256-cell page per cycle**: `chr = ((frame << 8) | (cycle & 0x00ff)) + 1`
  in an `ieWord`, so it wraps at 16 bits and cycle 0 frame 255 is `0xFF01`; the numeric font
  maps frame N to ASCII `'0' + N` instead (`:84–89`). Glyphs sharing one sprite become
  aliases of the first char (`:90–100`), and a `STATES*` resref lifts the first three state
  icons by their X (`:26–28, 47–57`).
- **The cell is the BAM frame, placed at `(0, Baseline − Frame.y)`** (`Font.cpp:193–218`), so a
  sprite authored 4 px above its cell top lands `Baseline + 4` pixels below the pen.
- **A page's height is the highest glyph row, not `LineHeight`**: pages start 1024 ×
  `LineHeight` and `AddGlyph` grows a page to `glyph.h + |pos.y|` (`Font.cpp:68–96`), so an
  11 px font with a 13 px baseline ends up with a 24-row page. Text metrics (`LineHeight`) and
  atlas geometry are therefore two different numbers.

[The metrics test](../../test/interface/fonts.metrics.test.js) builds synthetic BAM fonts for
exactly those four: the 13/16 baseline pair, the numeric font, the `((frame << 8) | cycle) + 1`
table including the 16-bit wrap, cell size and placement, the page grown to 29 rows by a raised
glyph, the 1024 px page break, the `STATES` lift and the shared-sprite alias.

## A word that does not fit the rest of a line (SPANWRAP-1)

`TextSpan::LayoutForPointInRegion` reserves the rest of a line that is too short for the next word and
puts the word on the next line (`TextContainer.cpp:152–202`). Upstream then prints into the reserved
region as well, where `RenderLine` breaks a word that starts a line of its own (`Font.cpp:426–432`),
so a coloured word near the edge appeared in two pieces. **Port deviation:** a region that holds no
characters is not printed.

## Port deviations ([decision log, 2026-11-23](../../../../docs/engine/archive/decisions/rounds-1038-1100.md#2026-11-23--fonts2da-layer-loadfontsgetfont-ported-ttfimporter-gap-ruled-inert))

- the unresolvable-`FONT_NAME` path logs at FATAL and throws instead of upstream's
  `error()` (`Logging/Logging.h:36–43`, `[[noreturn]]` with `exit(1)` at `:42`; a
  browser host has no exit). The missing-table path needs no deviation — upstream is
  `ThrowException` there too (`Interface.cpp:1253`);
- `getFont` miss logs at DEBUG (upstream silent; rule 12 marked addition);
- `pxSize`/`style`/`background`/`preferredType` are passed through the
  `resolveFont` service seam faithfully, and **two** font paths answer it:
  `TTFFontManager` + the platform face driver first, then `BAMFontManager`
  (`boot/fonts.js:71` — `IE_BAM_CLASS_ID` preferred inverts the order). A video
  without `loadFontFace` (every headless one) resolves null for the TTF attempt
  and lands on BAM (`boot.js:1108`), which is why the EE CHU names are all BAM
  here; see the TTF/atlas section below for the rows that really are TTF.
  `loadFonts`' half of that law (`preferredType` is BAM when `FLAGS & 1`, else
  TTF; `Interface.js:3516–3522`) is pinned by
  `packages/engine/test/fonts-table.test.js:72,81`; the TTF-then-BAM **order**
  is the wiring closure's, and has no headless pin (booting an engine with a
  video that has no face driver is what it would take);
- the host's `getFont` resolver in `packages/host/src/windows.js:264` asks the engine
  map first and only then falls back to `cache.peekBamFont` — a **resolver**
  seam, not a draw one: the `Font::Print`/`RenderText` draw port below already
  landed (`core/GUI/TextSystem/Font.js`), so all text is engine-drawn and the
  fallback changes nothing about what a glyph looks like.

**Two corrections to the EE TrueType faces (port deviations, owner directive).** Only a host with a
face driver draws them, so the picture tool, which uses the bitmaps, shows neither fault.

- _The title size (TITLEFONT-1)._ GemRB's `bg2ee/fonts.2da` opens every face at 14 px. The CHU pages
  are laid out around the bitmap fonts. For REALMS, the font of the page titles, the bitmap's letters
  are exactly twice as wide as the face's at 14 px (H 20 to 10, A 18 to 9, x 20 to 10). `EE_FACE_SIZES`
  in `game-profiles/src/ee.js` opens it at 28. The other faces match their bitmaps to within two pixels.
- _Capitals out of their line (FONTTOP-1)._ NORMAL and STONESML state an ascent of 10 px at 14 px, but
  their capitals and digits are 11 px high. Upstream takes the stated ascent as the baseline
  (`TTFFontManager.cpp:115–126`), so the top row lies above the line, and a box one line high cuts it.
  `loadGameFonts` lowers the baseline to the height of the H and makes the line higher by the same
  amount. The bitmap NORMAL has its baseline at 11 too.

**`PrintColors` copies its colours (MWD-2, r2102).** Upstream declares `Color fg; Color bg;` as
**value** members and copies in the constructor (`Font.h:83–89`). The port aliased the caller's
`Color`, so a fading caller wrote through to whatever object it was handed — and `GetColor` hands out
a **reference into** the `colors.2da` map (`GameData.cpp:564–571`). `OverHeadMsg::Draw` fades
(`OverHeadText.cpp:163–166`), so one overhead line permanently dimmed that GUI colour: measured 254
after the first fade, 154 later, and every later floating line for that owner type painted at the
last alpha. `PrintColors` now copies both colours, exactly like the value members; pinned by
`r2102-round12-pins.test.js` (the cache entry keeps its alpha while the printed copy fades). Test
assertions that compared colours with `assert.equal` were asserting the port's aliasing and now
compare with `Color#equals`.

## The draw layer: Print → RenderText → RenderLine → drawGlyph (r1016)

Ported in `core/GUI/TextSystem/Font.js`; pinned by
`packages/formats/test/font-render.test.js`. Call chain (upstream
`Print` Font.cpp:493–539 → `RenderText` :248–402 → `RenderLine` :404–491 →
`GlyphAtlasPage::Draw` :124–167):

- `Print(rgn, string, alignment, colors, video, point)` — bails on an invalid
  region (`Size.isInvalid()`); vertical alignment is applied **here** as a
  y-offset on the working point: text height from `stringSize` (or
  `LineHeight` under `IE_FONT_SINGLE_LINE`), `MIDDLE` → `y += trunc((rgn.h −
h)/2)`, `BOTTOM` → `y += rgn.h − h`. When `NO_CALC` (`IE_FONT_NO_CALC`)
  measured fewer chars than the string, the height is taken as `rgn.h` — the
  BG2 GUIINV quirk (Font.cpp:518–522): a too-tall string scrolls _up_ out of
  the box. A negative result is still applied.
- `RenderText` — one loop iteration per line band of `LineHeight` pixels; a
  physical line ends at `\n` or when `StringSize` (bounded, `forceBreak` on
  input) says no more fits. Horizontal alignment is done via `linePoint.x`
  before rendering (RIGHT → `rgn.w − lineSize.w`, CENTER halves it; negative
  → rewind word by word to ≥ 0). Wrap law: after a consumed `linePos <
line.length−1` the code assigns `linePos =` first non-whitespace **and only
  then** `line = line.substr(linePos)` — the wrapped remainder starts at the
  next word (no leading-space blit); `charCount` counts the skipped
  whitespace. `linePos === 0` breaks (no-progress guard). Offscreen fast-path:
  when `video.screenClip` does not intersect `rgn`, `renderLine` is skipped
  and `linePoint.x = lineSize.w`. Trailing `\n` bumps `point.y` by one more
  `LineHeight` (Font.cpp:392–398) — the returned point is `dp.y − LineHeight`,
  the top of the last _rendered_ line either way.
- **Port deviations (rule 25).** `StringSize` kerns every pair inside a word, as
  `RenderLine` draws it; upstream skips the first word of a line (Font.cpp:592–595),
  and a spread pair there ("na" in BG2:EE's parchment font) pushed the last word off
  the line (LASTWORD-1). A TrueType glyph carries the font's own left offset and
  `advance`, where upstream moves the pen by the ink width (TTFFont.cpp:112,
  LETTERSPACE-1). A BAM glyph's advance is its width, as upstream.
  The browser measures each pair of letters on a canvas. The game's fonts join some pairs into one
  sign (`"s` becomes š, `aa` becomes å), and the narrower joined sign pulled the letters onto each
  other. A letter spacing of 0.001 px turns the joining off (`font-face.js`, LIGATURE-1).
- `RenderLine` — word loop (`" "`-split; a word starting at the pen is a lone
  `" "`): `StringSize` per word (forceBreak on input); at pen 0 with the word
  forced → truncate `word = word.substr(0, numChars)` and end; otherwise
  overflow → abort without drawing the word. Per char: skip `currChar >
atlasIndexSize` (**upstream off-by-one `>` vs `size()` kept verbatim**),
  skip `\r`/`\n` (they break lines, not glyphs), `dp.x -=
getKerningOffset(prev, cur)` **before** the glyph (Font.cpp:456 — the table
  value is subtracted), skip glyphs without pixels, blit via
  `intersectsRegion` of the glyph rect with the line band (rare glyphs can
  overlap lines, Font.cpp:465; non-intersection = done). Returns chars
  consumed; mutates the point in place.
- `drawGlyph` (the `GlyphAtlasPage::Draw` law, three shapes):
  1. font **with background** + palette + bg color → blit the glyph sheet
     `BLENDED|COLOR_MOD` tinted **bg**, then the **inverted sheet**
     `ADD|COLOR_MOD` tinted **fg** (Font.cpp:152–166). The second pass has **two**
     gates, not one (`:156`): fg `ColorBlack` skips it (adding black adds nothing),
     and a font without a palette never has an inverted sheet to add (`:135`
     builds it only `if (font->background && font->palette)`). Either gate alone
     leaves the bg pass as the whole glyph — pixels for both in
     [the draw test](../../test/interface/fonts.draw.test.js): a 128-grey
     glyph with a 127 inverted sheet lands on `(127,0,128)` with bg blue + fg red,
     on `(0,0,128)` when fg is black, and on `(0,0,128)` again for a non-paletted
     background font.
  2. font without background + colors → one `BLENDED|COLOR_MOD` fg blit.
  3. no colors → plain `BLENDED` tinted `ColorWhite` (host proxy shades by
     tint; a white tint is a no-op shade).
     Boot forwards `BACKGRND` to the BAM font manager and caches each
     background variant separately from the shared BAM resource
     (Interface.cpp:1269–1275, BAMFontManager.cpp:34–100).
     Upstream builds that inverted sheet inside `GlyphAtlasPage::Draw` the first
     time the page is drawn: `invertedSheet = Sheet->copy()` and an
     `invertedPalette` with `c.r/g/b = 255 − c` for every index, alpha untouched
     (`Font.cpp:126–149`). The port precomputes the same bytes at load time in
     `BAMFontManager` (`applyPalette` with the flipped palette), and
     `GlyphAtlasPage` only wraps them, so the sheet is identical either way. Both
     sheets are built with the palette's **index 0 as the transparent key**
     (`PixelFormat::Paletted8Bit(palette, true, 0)` upstream; `applyPalette`'s
     `colorKey = 0` here), which zeroes that pixel's alpha and keeps its RGB.

## The container's width comes from the area: `TextArea::SizeChanged` (TXT-01, r2106)

`TextArea` overrides `SizeChanged(const Size&)` with one statement — `UpdateScrollview()`
(`TextArea.h:222`) — and `UpdateScrollview` → `UpdateTextFrame` (`TextArea.cpp:296–317`,
`r.w = cr.w + cr.x`) is the only place a `TextContainer` learns its width. Every frame change
therefore re-wraps the text and re-seats a dialog's options, and `SetScrollbar` is one such change:
it computes `Region::RegionEnclosingRegions(area, bar)` and calls `SetFrame(combined)` (`:677`).

The port had no `sizeChanged` override, and a comment in `setFrame` explained that `TextArea` has no
`SetFrame` override upstream — true, but the resize hook is a different virtual. The result: a resized
area kept wrapping at the old width, and a text area that gained its scrollbar at setup wrapped at the
pre-scrollbar width until the next `SetText`. Pinned by `r2106-round16-pins.test.js`.

Two neighbours on the same page: the list-box palette is `displaymsg->GetColor(GUIColors::TA_LB_*)` at
construction (`TextArea.cpp:225–227`), so it is per game — BG1's selected reply is `0xff6000ff`, not
bg2ee's `0x376400ff` — and `Margin`'s four fields are `ieByte` (`TextContainer.h:116–120`), so the
margins `SetScrollbar` accumulates truncate mod 256.

## The glyph atlas and its upload law (r1755, fixed r1762)

`GlyphAtlasPage` is ported (Font.cpp:59–167): a page is 1024 px wide and starts
`LineHeight` tall, `AddGlyph` packs each glyph to the right of the previous one
(`pageXPos`), grows the page when the glyph needs more rows (`:80–98`), maps its
sheet segment (`:100`) and records the page-local `Glyph`. A glyph that does not
fit the width makes `CreateGlyphForCharSprite` start a new page
(`Font.cpp:205–215`).

Two halves of that machinery are invisible headlessly and each cost a live bug:

1. **The sheet is a driver sprite.** `Sheet = VideoDriver->CreateSprite(SheetRegion,
pageData, fmt)` (`Font.cpp:126–149`, and the inverted copy at `:131–148`). A bare
   engine `Sprite2D` handed to the SDL driver is _adopted_: the driver copies it into a
   texture on first use (`SDLTextureSprite2D.forSprite`, SDLSurfaceSprite2D.cpp:14–36)
   and can never see later writes into `pageData`.
2. **`AddGlyph` re-uploads it.** Before the copy upstream locks the sheet and asserts the
   lock returns the page buffer itself — `const void* pixels = Sheet->LockSprite();
assert(pixels == pageData)` (`:88–91`) — and after it `Sheet->UnlockSprite()` (`:110–112`),
   which in the SDL driver is `Invalidate()` → re-upload on the next `GetTexture`
   (SDLSurfaceSprite2D.cpp:82–91, :320–336).

Only a lazily built font exercises them: BAM fonts add every glyph before the first draw
(`BAMFontManager`), but `TTFFont::GetGlyph` rasterizes on demand (`TTFFont.cpp:141–152`),
so pages keep growing after the driver already copied them. Drop either half and every
later glyph draws as a blank advance — the "missing letters" seen in the web host, where
BG2:EE's `FLAGS=0` rows (NORMAL, FLOATTXT, REALMS, STONEBIG, TOOLTIP, …) really do load as
TTF. The headless harness has no face driver (`video.loadFontFace` is absent outside the
web driver), so there it loads BAM fonts for the same rows and never reproduced the bug.

Pins: `packages/formats/test/font-atlas-upload.test.js` (sheet comes from `createSprite`
over the live buffer, lock/unlock around a late glyph, no lock before a sheet exists, the
inverted sheet too, growth rebuilding the sheet).

## Draw-layer deviations ([decision log, 2026-11-23](../../../../docs/engine/archive/decisions/rounds-1038-1100.md#2026-11-23--font-draw-layer-printrendertextrenderline--color-blit-laws-ported))

- **Canvas out-buffer omitted**: `Print`'s `ieByte** canvas` mode (grow +
  memcpy for offscreen text containers) has no caller in our port yet; when
  one appears, the thin seam goes where the caller is.
- **video is a method parameter** (`print(rgn, string, alignment, colors,
video, point)`) instead of the global `VideoDriver->GetScreenClip()` /
  `BlitSpriteRegion` — keeps the engine platform-free (rule 4); the caller
  passes its Video (`Video.blitSpriteRegion`, `core/Video/Video.js:529–532`, the
  ported `BlitSprite` signature, which subtracts `spr.Frame.x/y` from dst —
  hence the glyph sprites carry `Frame.x/y = 0`).
- `PrintColors` is a plain `{fg, bg}` pair; the C++ implicit-bg constructor
  overloads are the caller's business.

## Letters at twice the size (RETINA-TEXT-1)

The platform's font face also draws each TrueType letter at 2×, for **Sharp text and lines**. The letter
keeps its place, its advance and its kerning, so every line breaks where it did. `Font` keeps a second
sheet beside each atlas page and offers it once through `video.setDensePixels`; the
[SDL proxy](../runtime/sdl-compatibility.md#pixel-density) draws from it while the switch is on. Classic BAM fonts are
bitmaps and have no such letters.

**On a plain screen without a filter** the doubled picture has to be shrunk again. The page showed it with hard pixels, which skips every
second row, and a one-row stroke could be the row that was skipped: "Hit Points" lost the crossbar of its H. A canvas with more
pixels than the screen shows is shrunk smoothly now (`fitCanvasToStage`, SHARPSHRINK-1); enlarged pixels stay hard.

A word gap is never narrower than the font's own space. Port deviation (rule 25; WORDGAP-1): upstream
takes a quarter of the font's height (`TTFFont.cpp:198`), which ran words together in some faces.

## Effect icons that are files (STATEICON-1)

**Port deviation (rule 25):** a portrait's effect icon is character state + 66 of STATES2, stored in a byte.
The Enhanced Editions have states up to 206, and `statdesc.2da` names a picture for 188 and above in its
column BAM_FILE. Those states get characters of their own (`stateGlyph`), and the font loader fills them from
the pictures. State 193 has no text, and its picture BDMAREK is not shipped.

## The small numbers of Icewind Dale II (DIGITSTEP-1)

The numbers on a heap of items are pictures 6 pixels wide, and the original sets them 5 apart. Upstream uses their full width. The
Enhanced Editions have pictures of 10 pixels and keep them. [Test](../../../engine/test/bam-font.test.js)

## Outline letters for picture fonts

IWD2 uses the BAM advances and line heights for layout (Font.cpp:541–667). As a presentation extension, the WebGL
driver offers a second atlas at twice the density. The [host mappings](../../../host/src/outline-letters.js) select
outline faces for eight fonts. The [atlas builder](../../../formats/src/core/GUI/TextSystem/OutlineLetters.js) fits
each replacement to the original ink, retaining bitmap glyphs without a replacement. The sharp text switch selects
which atlas to draw. The [filter](../../../screen-filters/docs/how-it-works.md) carries this detail to the display.

The [IWD2 CHU review](../../../../docs/engine/archive/audits/audit-iwd2-display-2026-12-27.md) measures labels before
wrapping. The [profile](../runtime/per-game-corrections.md) replaces the button art used as a font for Pick Script.
