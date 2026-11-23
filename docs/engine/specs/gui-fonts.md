# GUI fonts law — fonts.2da, LoadFonts, GetFont

Ported slice r1015 (`core/Interface.js` — `loadFonts` / `getFont` /
`getTextFont` / `getButtonFont` / `setFontConfigResRefs`, wired in
`boot.js`; pinned by `packages/engine/test/fonts-table.test.js`).
Glyph-layout law (baseline, line height, numeric/state fonts) lives in
[`bitmap-resources.md`](bitmap-resources.md) § BAMFontManager.

## The table: fonts.2da

`Interface::LoadFonts` (`Interface.cpp:1245–1285`), called from `MainInit`
(`Interface.cpp:549`, after palettes + the `defsound` table and **before**
`PreloadColors` at :551), reads `fonts.2da` and builds the `fonts` map
(Interface.h:404): **RESREF → Font**. The RESREF column is the name every
consumer uses; the FONT_NAME column is the resource actually loaded.

Columns read per row (`QueryFieldUnsigned<ieWord>` / `QueryFieldSigned<int>`):

| column      | meaning                                                            |
| ----------- | ------------------------------------------------------------------ |
| `RESREF`    | map key — what CHU controls and GUIScript hand to `GetFont`        |
| `FONT_NAME` | resource to load through a FontManager plugin                      |
| `PX_SIZE`   | TTF-only; **ignored by BAM fonts** (comment at Interface.cpp:1272) |
| `STYLE`     | TTF-only (bold/italic); likewise ignored by BAM fonts              |
| `BACKGRND`  | nonzero → the font prints with its background glyph box            |
| `FLAGS`     | `& 1` → `preferBAM` — picks `IE_BAM_CLASS_ID` vs `IE_TTF_CLASS_ID` |

Fatal failures, both of which abort boot:

- no table → `ThrowException("Cannot find fonts.2da.")` (:1249);
- unresolvable FONT_NAME → `error("Core","Unable to load font resource: {} for ResRef {}
(check fonts.2da)", …)` — `error()` is `[[noreturn]]` (Logging.h:37–43, FATAL +
  exit(1)). The JS port **throws** with the same message after the FATAL log
  (a browser has no exit).

## preferredType is a hint, not a forced plugin

`gamedata->GetResourceHolder<FontManager>(font_name, true, preferBAM ?
IE_BAM_CLASS_ID : IE_TTF_CLASS_ID)` — the third argument is only a **lookup-order
hint**: `ResourceManager::GetResourceHolder` (`core/ResourceManager.h:48`)
consults every plugin that can open the stream. Consequence (settled r1015): the
unported **TTFImporter is inert for classic/BG2EE data** — every classic
`FONT_NAME` is a BAM, so it resolves through BAMFontManager regardless of the
FLAGS flag. Only a genuinely TTF-backed override (e.g. GemRB's
`demo/override/fonts.2da` pointing at Lato/Eadui) would need the plugin ported.

## The consumers: GetFont and the two ini defaults

- `Interface::GetFont(resref)` (`Interface.cpp:1665–1672`) — map lookup,
  **silent nullptr** on miss. CHU control creation resolves each control's font
  field here (`CHUImporter.cpp:240`, :269–270, :305) and GUIScript does the same
  (`GUIScript.cpp:2005`, :2015, :2069, :2563–2569). Our CHUImporter already
  threads `services.getFont`.
- Two `[resources]` ini keys pick engine-wide defaults via `ASSIGN_RESREF`
  (macro at Interface.cpp:1512–1513): **ButtonFont** (:1518) and **TextFont**
  (:1522). `GetTextFont` (:1674–1677) feeds `TextEdit` ctor (TextEdit.cpp:17),
  `GameControl` (GameControl.cpp:613) and `View` (View.cpp:286);
  `GetButtonFont` (:1679–1682) is the `Button` ctor default (Button.cpp:24) —
  CHU Buttons carry no font field, so their label draw will use this default.
  TooltipFont (:1519) + MovieFont (:1520) deferred until tooltip/movie draw lands.
- The vendored unhardcoded tables ship `TextFont = FLOATTXT`,
  `ButtonFont = STONESML` (`data/unhardcoded/bg2.js` :76/:79).

## Data census (bg2-demo, isEE=false)

`FONTS.2DA` lives inside `data/*.bif` (no loose copy): 14 rows, `FONT_NAME ==
RESREF` for all of them (pure BAM), `PX_SIZE = 14` throughout, `FLAGS = 0` except
**STATES/STATES2 with FLAGS = 1**; one row index absent (commented out in the
table). The EE install keeps the same classic BAM table (EE's TTF fonts are only
for its own Lua UI; the CHU GUI still draws BAM glyphs). GemRB's
`unhardcoded/{bg2,bg2ee,bgee}/fonts.2da` match the classic mapping and add
`BACKGRND = 1` on NORMAL/FLOATTXT/TOOLFONT/TOOLTIP.

Headless verification (r1015): booting the real demo root resolves all 14 rows,
`getFont("normal")`/`getFont("STATES")` hit, a miss returns null, and
`getTextFont()`/`getButtonFont()` resolve FLOATTXT/STONESML through the ini.

## Port deviations (also in decisions.md, 2026-11-23)

- throw instead of `exit(1)` on the two fatal paths (browser has no exit);
- `getFont` miss logs at DEBUG (upstream silent; rule 12 marked addition);
- `pxSize`/`style`/`background`/`preferredType` are passed through the
  `resolveFont` service seam faithfully even though only the BAM plugin exists;
- the host's interim `peekBamFont` seam in `apps/game/gui-window.js` now falls
  back to the BAM cache **after** the engine map, and retires entirely when the
  `Font::Print`/`RenderText` draw port lands (engine-drawn text, no DOM labels).
