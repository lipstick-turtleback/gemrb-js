# S5 — GUI engine, text/fonts, animation & render law, sprite/GUI content plugins

Wave 13 parity audit · 2026-12-05 · scope S5 · auditor report

Oracle: `_blobs_/gemrb-master/gemrb/` (pinned commit `cf82209b9b668ffb3ff888dc64080214044cc304`).
Method: `grb-tmp/audit/BRIEF.md`; project law: `AGENTS.md`; recursion + seven checks:
`docs/engine/parity-recheck-plan.md` §2–§4.

Nothing in this report is inferred from a JS comment alone: every finding quotes either the
oracle line it diverges from or the mechanical evidence (script output, grep count) that
establishes it.

## Scope inventory (oracle ↔ port)

| Oracle                                                                          | Port                                                       | JS loc     | Oracle loc        |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------- | ----------------- |
| `core/GUI/Button.cpp`                                                           | `core/GUI/Button.js`                                       | 880        | 724               |
| `core/GUI/Console.cpp`                                                          | `core/GUI/Console.js`                                      | 220        | 165               |
| `core/GUI/Control.cpp`                                                          | `core/GUI/Control.js`                                      | 491        | 352               |
| `core/GUI/EventMgr.cpp`                                                         | `core/GUI/EventMgr.js`                                     | 522        | 535               |
| `core/GUI/GUIAnimation.cpp`                                                     | `core/GUI/GUIAnimation.js`                                 | 212        | 84                |
| `core/GUI/GUIFactory.cpp`                                                       | `core/GUI/GUIFactory.js`                                   | 70         | 25                |
| `core/GUI/GUIScriptInterface.cpp`                                               | `core/GUI/GUIScriptInterface.js`                           | 182        | 89                |
| `core/GUI/GameControl.cpp`                                                      | `core/GUI/GameControl.js`                                  | 2818       | 2930              |
| `core/GUI/Label.cpp`                                                            | `core/GUI/Label.js`                                        | 101        | 72                |
| `core/GUI/MapControl.cpp`                                                       | `core/GUI/MapControl.js`                                   | 416        | 378               |
| `core/GUI/Progressbar.cpp`                                                      | `core/GUI/Progressbar.js`                                  | 114        | 95                |
| `core/GUI/ScrollBar.cpp`                                                        | `core/GUI/ScrollBar.js`                                    | 308        | 264               |
| `core/GUI/ScrollView.cpp`                                                       | `core/GUI/ScrollView.js`                                   | 390        | 402               |
| `core/GUI/Slider.cpp`                                                           | `core/GUI/Slider.js`                                       | 157        | 158               |
| `core/GUI/TextArea.cpp`                                                         | `core/GUI/TextArea.js`                                     | 838        | 753               |
| `core/GUI/TextEdit.cpp`                                                         | `core/GUI/TextEdit.js`                                     | 189        | 140               |
| `core/GUI/Tooltip.cpp`                                                          | `core/GUI/Tooltip.js`                                      | 199        | 128               |
| `core/GUI/View.cpp`                                                             | `core/GUI/View.js`                                         | 990        | 966               |
| `core/GUI/Window.cpp`                                                           | `core/GUI/Window.js`                                       | 940        | 737               |
| `core/GUI/WindowManager.cpp`                                                    | `core/GUI/WindowManager.js`                                | 1070       | 807               |
| `core/GUI/WorldMapControl.cpp`                                                  | `core/GUI/WorldMapControl.js`                              | 523        | 329               |
| `core/GUI/TextSystem/Font.cpp`                                                  | `core/GUI/TextSystem/Font.js`                              | 471        | 667               |
| `core/GUI/TextSystem/TextContainer.cpp`                                         | `core/GUI/TextSystem/TextContainer.js`                     | 1099       | 1010              |
| `core/GUI/TextSystem/GemMarkup.cpp`                                             | `core/GUI/TextSystem/GemMarkup.js`                         | 191        | 251               |
| `core/GUI/GameControlDefs.h`                                                    | `core/GUI/GameControlDefs.js`                              | 59         | 46                |
| `core/GUI/ViewInterfaces.h`                                                     | `core/GUI/ViewInterfaces.js`                               | 8          | 103 (header only) |
| `core/Animation.cpp`                                                            | `core/Animation.js`                                        | 231        | 194               |
| `core/CharAnimations.cpp`                                                       | `core/CharAnimations.js` + `core/Avatars.js`               | 2598 + 376 | 3030              |
| `core/ScriptedAnimation.cpp`                                                    | `core/ScriptedAnimation.js`                                | 711        | 746               |
| `core/Particles.cpp`                                                            | `core/Particles.js`                                        | 428        | 330               |
| `core/VEFObject.cpp`                                                            | `core/VEFObject.js`                                        | 281        | 290               |
| `core/AreaAnimation.cpp`                                                        | `core/AreaAnimation.js`                                    | 247        | 185               |
| `core/FogRenderer.cpp`                                                          | `core/FogRenderer.js`                                      | 575        | 429               |
| `core/Palette.cpp`                                                              | `core/Palette.js`                                          | 254        | 107               |
| `plugins/CHUImporter/CHUImporter.cpp`                                           | `plugins/CHUImporter/CHUImporter.js`                       | 724        | 503               |
| `plugins/BAMImporter/BAMImporter.cpp`                                           | `plugins/BAMImporter/BAMImporter.js`                       | 442        | 297               |
| `plugins/BAMImporter/BAMFontManager.cpp`                                        | `plugins/BAMImporter/BAMFontManager.js`                    | 77         | 105               |
| `plugins/PLTImporter/PLTImporter.cpp`                                           | `plugins/PLTImporter/PLTImporter.js`                       | 122        | 80                |
| `plugins/TTFImporter/{Freetype,TTFFont,TTFFontManager}.cpp`                     | `plugins/TTFImporter/{Freetype,TTFFont,TTFFontManager}.js` | 217        | 400               |
| `plugins/GUIScript/GUIScript.cpp` (+`PythonConversions.cpp`,`PythonErrors.cpp`) | `plugins/GUIScript/GUIScript.js` (+3 stubs)                | 2318       | 13836             |
| — (**no oracle counterpart**)                                                   | `plugins/TTFImporter/FNT.js`                               | 135        | —                 |
| `core/CharAnimations.cpp` (fold)                                                | `core/Avatars.js`                                          | 376        | — (same file)     |

No oracle file in scope lacks a JS home. The one JS file with no oracle counterpart is
`FNT.js` — see S5-04.

## Mechanical census (whole scope)

- **Cite check.** `node --max-old-space-size=1024 scripts/check-oracle-cites.mjs` →
  `16303 cite(s) in packages/engine/src + packages/engine/test + apps` /
  `no stale cites`. Every `File.cpp:NNNN` in scope resolves inside its file. Cite _content_ was
  re-read wherever a function was deep-read — that is, for every deep-read file in the coverage
  table below, plus a spot sample of the mechanically-scanned ones. **One content mismatch**
  found (S5-19 — a cite that resolves but names the wrong limb, exactly the class the checker
  cannot catch) and one precision slip (S5-18). Everything else sampled points at the limb it
  claims.
- **Method census.** `grb-tmp/audit/S5/census.mjs` (output `grb-tmp/audit/S5/census.md`)
  extracts `Class::method(` from each oracle `.cpp` **plus** method names from the paired `.h`,
  then matches the paired `.js` by exact name or lowerCamel form.
  1 848 oracle method names → 1 773 name-present, 75 unmatched. Of the 75, **61 are STL/compiler
  noise** (`move`, `make_pair`, `format`, `find`, `find_if`, `fill`, `abs`, `copy`, `copy_n`,
  `swap`, `cbegin`, `cend`, `to_string`, `back_inserter`, `transform`, `distance`, `advance`,
  `iswspace`, `pregenerated`, `copy`) or `Class::Class` constructors — excluded. The remaining
  **14 are real** and appear below (S5-05 … S5-12, plus the three "declared but never defined
  upstream" exonerations in §Census false positives).
- **Trap-family sweep** over all 39 scope files:
  - `catch` blocks: 2 — `CHUImporter.js:695`, `BAMImporter.js:225`; both log (rule 12 OK).
  - `while (true)` / `for (;;)`: 3 — `TextContainer.js:176`, `TextContainer.js:672`,
    `ScriptedAnimation.js:534`. All three are upstream `do…while` / `goto retry` shapes; each has
    a provable progress argument (§Loop analysis).
  - Unbounded caches: `Font.js` keeps `glyphs`/`kerning` Maps keyed by char code / char pair —
    bounded by the Unicode range actually seen (BAM fonts: 0–255; TTF: treated as unbounded but
    bounded in practice by printable code points). No eviction, matches upstream's dense
    `AtlasIndex` vector. Not a finding.
  - Host vocabulary (rule 14): **zero** hits for `document.`/`navigator.`/`innerHTML`/
    `elementFromPoint`/`title=` in any scope file.
- **Registered-name diff.** Python-facing `GemRB.*` binding table extracted mechanically from
  `GUIScript.cpp:12811–13033` (`METHOD(Name, …)` → 218 public) and `:13034–13136`
  (218 → 60 internal control/save/table bindings), then diffed against the port. Result: S5-01.

## Findings

| ID    | Sev | Kind                          | Port                                                                                                                              | Oracle                                               | Finding                                                                                                                                                                             | Confidence |
| ----- | --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| S5-01 | P2  | MISSING-FEATURE               | `plugins/GUIScript/GUIScript.js`, `boot.js:5177–5495` (`guiScriptSvc`), `boot.js:5712+` (`guiScript`)                             | `plugins/GUIScript/GUIScript.cpp:12811–13136`        | 95 of the 278 Python-facing `GemRB` bindings have no counterpart anywhere in the port                                                                                               | high       |
| S5-02 | P2  | DEVIATION-UNDOCUMENTED        | same as S5-01                                                                                                                     | same                                                 | The Python-module replacement and its equivalence contract are recorded only in `AGENTS.md:72` and the file header; no `decisions.md` entry                                         | high       |
| S5-03 | P2  | STALE                         | `port-manifest.done.json` GUIScript entry (`"loc":13588,"functions":13,"kind":"replaced","status":"not-started","portPercent":0`) | —                                                    | Ledger row understates the port (70 exported entry points) and self-contradicts (`kind: replaced` + `status: not-started`)                                                          | high       |
| S5-04 | P3  | STALE                         | `plugins/TTFImporter/FNT.js:1–6`                                                                                                  | _(none)_                                             | Invented module with a false `Upstream:` claim and no oracle counterpart, no consumer, no ledger row                                                                                | high       |
| S5-05 | P3  | MISSING-METHOD                | `plugins/TTFImporter/TTFFontManager.js`                                                                                           | `TTFFontManager.cpp:37,79,87`                        | `Import`, `Close`, `GetFont(pxSize, style, background)` unported                                                                                                                    | high       |
| S5-06 | P3  | MISSING-METHOD                | `core/GUI/TextSystem/Font.js`                                                                                                     | `Font.cpp:68,114,124,169,182`                        | `GlyphAtlasPage` (Add/GlyphForChr/Draw/DumpToScreen) + `CreateGlyphIndex` unported; glyphs kept per-char and blitted individually                                                   | high       |
| S5-07 | P3  | BUG                           | `core/GUI/TextSystem/Font.js:123–128`                                                                                             | `Font.cpp:235–244`                                   | `getGlyph` fallback returns the _first inserted_ glyph; upstream returns the _lowest registered char code_                                                                          | high       |
| S5-08 | P2  | DEVIATION-UNDOCUMENTED        | `core/GUI/TextSystem/TextContainer.js:205–212`                                                                                    | `TextContainer.cpp:199–214`                          | Exclusion handling jumps the layout cursor past a full excluded row; upstream advances one line and then _stops_ at 2 empty prints                                                  | high       |
| S5-09 | P3  | DEVIATION-UNDOCUMENTED        | `core/GUI/TextSystem/TextContainer.js:183–187`                                                                                    | `TextContainer.cpp:135–145`                          | Early `return` on a non-positive exclusion intersect; upstream never returns early                                                                                                  | high       |
| S5-10 | P3  | BUG                           | `core/GUI/Label.js:96–100`                                                                                                        | `Label.cpp:39,61`                                    | `LOWER_LABEL_TEXT` read through `this.window?.manager?.services`, so inert in the constructor and for unparented labels                                                             | high       |
| S5-11 | P3  | SILENT-FAILURE                | `core/GUI/EventMgr.js:362`                                                                                                        | `EventMgr.cpp:328–332`                               | `registerHotKeyCallback` refuses `key < 0x20` with no log line (rule 12)                                                                                                            | high       |
| S5-12 | P3  | STALE                         | `plugins/BAMImporter/BAMImporter.js:210–257`                                                                                      | `BAMImporter.cpp:143–175,279`; `BAMImporter.h:47,52` | Deferred-RLE (`RLESprite`/`RLE8Bit`/`FindRLEPos`) branch, `GetPalette`, `GetCycleCount` unported; `allowCompression` has no equivalent                                              | high       |
| S5-13 | P3  | STALE (contest, code correct) | `plugins/CHUImporter/CHUImporter.js:176–235`                                                                                      | `CHUImporter.cpp:283,345`                            | Linked-control id read as dword (IESDP) where GemRB reads a word; outcome identical because of the `0xffff` mask                                                                    | high       |
| S5-14 | P3  | STALE (contest, code correct) | `plugins/CHUImporter/CHUImporter.js:172–173`                                                                                      | `CHUImporter.cpp:267–281`                            | CHU textarea font order: port follows GemRB (0x0e = main), IESDP disagrees                                                                                                          | high       |
| S5-15 | P3  | BUG (dead branch)             | `core/GUI/View.js:838–841`                                                                                                        | `View.cpp:237–252`                                   | `willDraw() === false` short-circuit is a return protocol upstream does not have and no subclass uses                                                                               | high       |
| S5-16 | P3  | (placement)                   | `core/GUI/ViewInterfaces.js`                                                                                                      | `core/GUI/ViewInterfaces.h`                          | Metadata-only; `Scrollable`/`ActionResponder` folded into View/Control/Window (verified present) — no ledger/decisions note                                                         | high       |
| S5-17 | P3  | TEST-GAP                      | `plugins/GUIScript/GUIScript.js`                                                                                                  | —                                                    | No test pins the binding-name surface, so S5-01 cannot regress loudly                                                                                                               | medium     |
| S5-18 | P3  | STALE                         | `core/GUI/WindowManager.js:461–487` doc block                                                                                     | `WindowManager.cpp:476–497`                          | Cite range is right, but the comment calls `:492–495` "the only DrawCursor call site"; `:492–495` is the `if` body, not the call site — precision slips by 3 lines, content correct | medium     |
| S5-19 | P3  | STALE                         | `core/GUI/Console.js:51`                                                                                                          | `Console.cpp:14` (ctor at `:13`)                     | Cite `Console.cpp:98` for `TextEdit(frame, -1, Point(3, 3))`; line 98 is inside `HistoryBack`, the call is at `:14`                                                                 | high       |

### S5-01 — 95 of 278 Python-facing bindings have no counterpart (P2, MISSING-FEATURE)

**Evidence.** Mechanical extraction of the two upstream name tables:
`sed -n '12811,13033p' GUIScript.cpp | grep -oE 'METHOD\([A-Za-z_]+'` → **218 public** names;
`sed -n '13034,13136p'` → **60 internal** (`Button_*`, `Control_*`, `View_*`, `Window_*`,
`Table_*`, `SaveGame_*`, `Scrollable_Scroll`, `Symbol_GetValue`, …). Each of the 278 was then
looked for, case-adjusted, in **all** the places the port can supply it —
`packages/engine/src/boot.js`, `plugins/GUIScript/GUIScript.js`, and `GUIScripts/*.js`
(82 modules). **95 names occur nowhere** (`grb-tmp/audit/S5/py-missing.txt`).

The absent set is not random; it clusters:

| cluster               | count   | examples                                                                                                                                                                                          |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `control_*` internals | 41 / 60 | `Button_SetPicture`, `Button_SetItemIcon`, `Control_SetText`, `Control_SetValue`, `Control_QueryText`, `View_SetFrame`, `View_Focus`, `Window_ShowModal`, `Table_GetRowCount`, `SaveGame_GetName` |
| party / selection     | 18      | `GameGetPartyGold`, `GameSetPartyGold`, `GameSetPartySize`, `GameGetFormation`, `GameGetFirstSelectedActor`, `GameSetProtagonistMode`, `GameIsBeastKnown`                                         |
| player readouts       | 14      | `GetPlayerStates`, `GetPlayerActionRow`, `GetPlayerScript`, `GetPlayerSound`, `GetSpellFailure`, `GetDamageReduction`, `GetMultiClassPenalty`, `GetSelectedActors`                                |
| store / container     | 7       | `EnterStore`, `GetStoreItem`, `GetStoreCure`, `GetStoreDrink`, `FindStoreItem`, `SetPurchasedAmount`                                                                                              |
| quest / maze / ini    | 9       | `GetMazeEntry`, `GetMazeHeader`, `SetMazeData`, `SetupMaze`, `GetINIBeastsKey`, `GetINIPartyCount`, `GetINIPartyKey`, `GetINIQuestsKey`, `CheckFeatCondition`                                     |
| map / worldmap        | 6       | `SetMapDoor`, `SetMapExit`, `SetMapRegion`, `SetMapAnimation`, `ExploreArea`, `WorldMap_GetDestinationArea`                                                                                       |
| effects / misc        | 10      | `RemoveEffects`, `ModifyEffect`, `GetModalState`, `SetModalState`, `CountSpells`, `SetGamma`, `SetMouseScrollSpeed`, `AddGameTypeHint`, `DumpActor`, `SetDefaultActions`                          |

**Why it is P2, not P1.** Every BG2 flow the port actually ships reaches the same state through a
direct object seam, so nothing is broken today:
`GUIScripts/GUIINV.js:203` — `set(0x10000040, svc.gs.getGame().partyGold)` stands in for
`GemRB.GameGetPartyGold()`; `GUIScripts/ActionsWindow.js:474` — `const modalState = pc.Modal.State`
stands in for `GemRB.GetModalState(pc)`; `ActionsWindow.js:227` documents the
`GemRB.SetModalState` force-flag law in-comment. Upstream callers exist for both:
`GUIScripts/bg2/GUIINV.py:180`, `GUIScripts/Container.py:34` (`GameGetPartyGold`),
`GUIScripts/ActionsWindow.py:791,806,824,839` and `Spellbook.py:283`
(`SetModalState`/`GetModalState`).

**Why it is still a finding.** The whole `control_*` family is the substrate the stock BG2
`GUIClasses.py` helpers are built on, and `GemRB.ExecuteString`/`EvaluateString` **are** exported
(`GUIScript.js`), so a console command, a mod `.py`-equivalent, or a future GUIScript port calling
an upstream name gets a `TypeError` at runtime instead of a logged refusal. Per the brief
("Registered names … report invented names and missing names"), a 34 % shortfall in the
Python-facing surface is the finding; the equivalence for shipped flows is the mitigation.

**Suggested fix.** Either (a) add thin `gemRB.<name>` wrappers in `boot.js` for the 95 that
delegate to the existing direct seams and `Log(ERROR, …)` for the genuinely unported ones, or
(b) record the replacement contract (which names are replaced, which are dropped and why) in
`decisions.md` and in `docs/engine/mechanics/gui-script-bridge.md`, and pin it with a test that
asserts the table diff (closes S5-17 too).

### S5-02 — no recorded deviation for the Python-GUI replacement (P2, DEVIATION-UNDOCUMENTED)

The only records are `AGENTS.md:72` ("we knowingly deviate (no Python GUI, …)"), the
`GUIScript.js` header ("Readiness: replaced", a ledger vocabulary word that is not in
`port-manifest`'s own `$comment` list), and an inline note in the header of `boot.js`. Neither
states the _scope_ of equivalence (which bindings are replaced, which dropped) nor links a spec.
`grep -in "Python GUI\|GUIScript.*replace" docs/engine/decisions.md` → **0 hits**; the archived
decision that does exist (`archive/decisions-2026-11-20-drawing-and-parity.md:167–174`) covers
only `spellCast`/`useItem`. Per the brief, ⚠️ DEVIATION is legal only with a `decisions.md` entry.

### S5-03 — ledger row for GUIScript.cpp is stale and self-contradictory (P2, STALE)

`port-manifest.done.json` carries `{"loc":13588,"functions":13,"kind":"replaced","wave":8,
"status":"not-started", … "portPercent":0}` for the `GUIScript.cpp` source and, separately, a
0-function row with `"kind":"replaced","status":"not-started","target":
"packages/engine/src/plugins/GUIScript/GUIScript.js","portPercent":0`.
Both are wrong today: `GUIScript.js` exports **70** entry points
(`grb-tmp/audit/S5/js-guiscript-fns.txt`) and `boot.js` supplies 65 `guiScriptSvc` keys plus the
`guiScript` object. `kind: replaced` together with `status: not-started` is also a violation of
rule 7's single-vocabulary requirement. The row should read something like
`{"kind":"replaced","status":"in-progress","functions":70,"portPercent":<real>}` with the S5-01
gap named in `notes`.

### S5-04 — `FNT.js` is an invented module with a false upstream claim (P3, STALE)

`plugins/TTFImporter/FNT.js:3` claims `Upstream: plugins/TTFImporter/TTFFontManager.cpp (FNT
BAM-font)`. The oracle's TTFImporter contains **no FNT code at all**: its four files
(`Freetype.cpp` 44, `TTFFont.cpp` 198, `TTFFontManager.cpp` 165, `CMakeLists.txt` 12) handle
TrueType only, and a case-insensitive grep of the entire `gemrb/` tree for `fnt` /
`FNTImporter` / `.fnt` finds no parser or class-id registration. GemRB's bitmap-font plugin is
`plugins/BAMImporter/BAMFontManager.cpp`. There is also no consumer:
`grep -rn "FNT\|parseFnt" packages/engine/src` → only `SClassID.js:29`
(`IE_FNT_CLASS_ID`) and the module itself; the only importer is `packages/engine/test/fnt.test.js`,
and there is no `port-manifest*.json` row mentioning FNT.

The format itself is real (IESDP `file_formats/ie_formats/fnt_v1.htm`), so the decoder is not
wrong — but it is an invented module, uncited against any behavior authority, unreachable at
runtime. Either wire it (an EE `.fnt` FontManager path with a `decisions.md` entry and a
manifest row) or move it under `grb-tmp/`/archive.

### S5-05 — `TTFFontManager` is reduced to one function (P3, MISSING-METHOD)

`plugins/TTFImporter/TTFFontManager.js` exports one function, `loadTtfFont(bytes, pxSize,
loadFace, zeroSpace)`. The oracle class has three more members:
`TTFFontManager::Import(DataStream*)` (`:37`, reads the whole stream and stores it),
`TTFFontManager::Close()` (`:79`, drops the buffer) and
`TTFFontManager::GetFont(unsigned short pxSize, FontStyle, bool background)` (`:87`), which is the
size/style dispatch `Interface.cpp:1270–1273` calls
(`fntMgr = gamedata->GetResourceHolder<FontManager>(font_name, true, preferBAM ? IE_BAM_CLASS_ID
: IE_TTF_CLASS_ID); if (fntMgr) fnt = fntMgr->GetFont(font_size, font_style, background);`).
The port's `loadTtfFont` takes the resolved `pxSize` and a host `loadFace`, which is a legitimate
DI seam for FreeType, but the size-dispatch and the background-flag semantics have no equivalent
named anywhere. `Freetype.js` is a metadata header with no body — acceptable as a platform seam
(FreeType is a native library) but rule 1 wants that sentence in the file.

### S5-06 — glyph atlas not ported (P3, MISSING-METHOD; performance + one behavior)

`Font.cpp` implements text glyph storage as packed atlas pages:
`GlyphAtlasPage::AddGlyph` (`:68`), `GlyphForChr` (`:114`), `Draw` (`:124`),
`DumpToScreen` (`:169`), plus `Font::CreateGlyphIndex` (`:182`) and the per-page map in
`CreateAliasForChar` (`:218`). None of these exist in `Font.js`, which keeps
`this.glyphs = new Map()` (`Font.js:89`) and blits each glyph separately
(`font.js:246–260 drawGlyph`).

The _color_ law is faithfully reproduced — compare `GlyphAtlasPage::Draw`
(`Font.cpp:148–166`) with `drawGlyph`: background font → `BLENDED|COLOR_MOD` with `colors->bg`,
then `ADD|COLOR_MOD` with `colors->fg` unless fg is black and the font has a palette; normal font
→ `BLENDED|COLOR_MOD` fg; no colors → `BLENDED` with `ColorWhite`. Exactly matched, including the
`invertedSheet` construction (a per-channel `255 - c` palette copy, `:135–145`).
`DumpToScreen` is a debug-only dump (`DebugMode::FONTS`) and is a legitimate omission.
So the deviation is: a per-glyph blit instead of one atlas-sheet quad, and no `DebugMode::FONTS`
dump. Neither is in `decisions.md`.

### S5-07 — `getGlyph` fallback picks a different glyph (P3, BUG)

```cpp
const Glyph& Font::GetGlyph(ieWord chr) const          // Font.cpp:235–244
{
	const Glyph* g = FindGlyph(chr);
	// potentially fall back to first usable glyph
	for (size_t i = 0; !g; i++) {
		g = AtlasIndex[i].glyph;                        // lowest registered char code
	}
	return *g;
}
```

```js
getGlyph(chr) {                                         // Font.js:123–128
	const g = this.findGlyph(chr);
	if (g) return g;
	for (const [, first] of this.glyphs) return first;  // first *inserted* glyph
	return new Glyph(new Size(0, 0), new Point(0, 0), null, 0, 1);
}
```

`AtlasIndex` is a dense vector indexed by char code, so the C++ fallback is the glyph for the
**lowest code point present**; a `Map`'s iterator yields **insertion order**, which for every
real BAM font is code point 0 or 1, not necessarily the lowest non-empty glyph. Any character
with no glyph therefore renders as a different character than upstream. (On BG2 this only bites
text containing code points the font lacks — accented/EE-specific glyphs — so it is cosmetic.)

The JS also **fixes** an upstream unbounded loop: the C++ `for (size_t i = 0; !g; i++)` reads
`AtlasIndex` past the end when every entry is null, which is UB/hang; the JS returns a blank
`Glyph`. Good rule-21 handling — but it is a silent divergence that should be a marked port
addition in the comment (it currently reads only "fall back to the first usable glyph").

### S5-08 — exclusion zones: port jumps rows upstream leaves blank (P2, DEVIATION-UNDOCUMENTED)

`TextContainer.cpp:100–207` trims each line segment against exclusion rectangles in a `do…while
(excluded)`; when the trimmed width reaches zero it does

```cpp
lineSegment.x = intersect.x + intersect.w;
lineSegment.w = LINE_REMAINDER;
lineExclusions.push_back(lineSegment);
newline = true;
goto newline;                        // TextContainer.cpp:139–145
```

and the `newline:` label (`:199–217`) only _commits_ the layout region; the **next** outer-loop
iteration advances `lineRgn.y += lineheight` by exactly one line. If the text is still excluded on
that next pass and nothing was printed, `emptyPrints++` and at `emptyPrints == 2` the wrap
**breaks** (`:210–213`) — upstream never searches further down for free space.

The port adds a jump (`TextContainer.js:205–212`):

```js
newline = true;
jumped = true;
// Skip rows fully covered by this existing rectangle. Keep the
// empty-line bound for providers that never make vertical progress.
lineRgn.y = Math.max(lineRgn.y, excluded.y + excluded.h - lineheight);
break; // goto newline (:141–145)
```

so the following `lineRgn.y += lineheight` lands at `excluded.y + excluded.h` and the layout
continues **below** the exclusion. Where upstream stops with blank space, the port fills it.
`grep -in "TextContainer\|exclusion\|empty-line" docs/engine/decisions.md` → no row. The in-code
reason is present (rule 1 satisfied on the code side), so this needs the `decisions.md` half.

### S5-09 — exclusion intersect guard changes control flow (P3, DEVIATION-UNDOCUMENTED)

`TextContainer.js:183–187`:

```js
const intersect = excluded.intersect(lineSegment);
if (!(intersect.w > 0 && intersect.h > 0)) {
  log(LogLevel.ERROR, "TextSpan", "Invalid exclusion rectangle — layout stops");
  return layoutRegions;
}
```

Upstream has no such test (`TextContainer.cpp:135–145`); it goes straight to
`if (intersect.x > lineSegment.x) …`. Returning the partial `layoutRegions` aborts the whole wrap
instead of continuing, so any provider that yields a degenerate exclusion rectangle silently loses
the rest of the text's layout. It logs (rule 12 OK), and it is a defensible rule-21 guard, but it
is a behavior change that must be in `decisions.md` and ideally narrowed to a `continue` instead of
a `return`.

### S5-10 — `LOWER_LABEL_TEXT` is read through a window path (P3, BUG)

`Label.cpp:39` and `:61` both gate on `core->HasFeature(GFFlags::LOWER_LABEL_TEXT)` — a live
global. `Label.js:96–100`:

```js
#lowerForFeature() {
	if (this.alignment !== IE_FONT_ALIGN_CENTER) return;
	if (!this.window?.manager?.services?.hasFeature?.(GFFlags.LOWER_LABEL_TEXT)) return;
	this.text = this.text.toLowerCase();
}
```

Two paths lose the pass:

1. the **constructor** — `Label.cpp:18–23` calls `SetAlignment` then `SetText` before the control
   has a window, so `this.window` is `undefined` and `??` short-circuits to "feature off".
   Upstream's global is live there.
2. any Label that is created but not yet added to a window (CHUImporter creates all controls
   before `addSubviewInFrontOfView`, `CHUImporter.js:~653`).

The flag is data-driven (`Interface.cpp:1408` registers `"LowerLabelText"`;
`includes/globals.h:44` marks it `//bg2`), so it is not provably dead — a data set that turns it on
silently loses the lowercase pass. Fix: read `hasFeature` from a module-level provider (as
`EventMgr` already does for `mousePos`) rather than from `window.manager`.

### S5-11 — silent hotkey refusal (P3, SILENT-FAILURE)

`EventMgr.js:362`:

```js
registerHotKeyCallback(cb, key, mod = 0) {
	if (key < 0x20) return false;      // no log
```

Upstream is silent too (`EventMgr.cpp:328–332`), but rule 12 requires every refusal to log, with
port additions marked. Every other refusal in this file logs (e.g. `createMouseBtnEvent`'s missing
button, `createTouchEvent`'s finger overflow). Add
`Log(LogLevel.WARNING, "EventMgr", "RegisterHotKeyCallback: key {} below 0x20 refused", key)`.

### S5-12 — BAM importer: three upstream limbs unported (P3, STALE/API surface)

| upstream                                                                                                                                                              | line                      | port                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GetFrameInternal(frame, RLESprite=true)` — `PixelFormat::RLE8Bit(palette, CompressedColorIndex)` + `FindRLEPos` truncation, deferring RLE decode to the video driver | `BAMImporter.cpp:143–160` | absent — `Bam.#decodeV1` always calls `decodeRLEData` eagerly (`BAMImporter.js:161–176`)                                                            |
| `GetAnimationFactory(resref, bool allowCompression = true)`                                                                                                           | `.h:52`, cpp `:250`       | `getAnimationFactory({logger, getMilliseconds, getAnimationFPS})` — no compression flag, so every caller gets the `allowCompression=false` behavior |
| `GetPalette()` (debug: 256 palette indices as a 16×16 sprite) and `GetCycleCount()` (`.h:47`, `cycles.size()`)                                                        | `:279`, `.h:47`           | absent                                                                                                                                              |

The observable result is identical pixels; the difference is that RLE frames are expanded once at
load instead of per blit (memory-for-CPU trade), and two debug/introspection accessors are gone.
`grep -in "RLE8Bit\|allowCompression" docs/engine/decisions.md` → 0 rows.

Everything else in this file is faithful and worth recording: the V1 `RLE` flag polarity
(`rle: (offset & 0x80000000) === 0` matches `frame.RLE = (offset & 0x80000000) == 0;`,
`BAMImporter.cpp:84`), the signed frame origin (`readWordSigned` ↔ `ReadPoint`'s
`ieWordSigned`), the FLT cycle-count law (`(firstFrame + framesCount) & 0xffff`, matching
`index_t` = uint16 in `CacheFLT` `:233–247`), `PVRZ_BLOCK_SIZE` = 28 = `sizeof(BAMV2DataBlock)`,
the V2 header field order (`frameCount, cycleCount, dataBlockCount, framesOffset, cyclesOffset,
dataStart`), and the V1 palette `a ? a : 255` alpha fixup (`:118–121`).

### S5-13 / S5-14 — CHU importer: two contests the docs do not record (code is correct in both)

**S5-13 (id width).** `CHUImporter.js:176–235` reads the TEXTAREA `scrollbarId` and the SCROLLBAR
`textareaId` as **dwords**; `CHUImporter.cpp:283` (`str->ReadWord(scrollbarID)`) and `:345`
(`str->ReadWord(textareaID)`) read a **word**. IESDP `chu_v1.htm` agrees with the port
(type 5: `0x002a 4 (control ID) Control ID of scroll bar attached to this control (0xFFFFFFFF =
none)`; type 7: `0x0024 4 (control ID)`). GemRB's word read still works because the sentinel's low
word is `0xffff`, and `getLinkedControl` masks `(id & 0xffff) === 0xffff`
(`CHUImporter.js:494`), so the outcome is identical on every shipped pack. Record the contest;
behavior already matches.

**S5-14 (font order).** `CHUImporter.cpp:267–270` reads `fontResRef` first and passes it as
`textFont` to `new TextArea(ctrlFrame, textFont, initialsFont)`; IESDP labels `0x000e` as the
_initials_ font and `0x0016` as the _main_ text font. `CHUImporter.js:172–173` reads
`fontMain: readResRef(s)` at 0x0e, i.e. it follows GemRB. Oracle wins — correct as-is, worth a
`decisions.md` note so a later IESDP-driven "fix" does not silently swap the fonts.

The rest of CHUImporter was read line-by-line and is faithful: the 14-byte control prefix, all
seven per-type field orders and record sizes (32/50/44/106/46/36/40), the button
`flagsByte << 8` → `SetFlags` order-independence (all distinct bits), the `guictrl`+frame-0
early return that still returns the button, the `IGNORE_BUTTON_FRAMES` 3/4-frame reset
(`CHUImporter.cpp:99–110`), the label alignment bit decode (`0x10` right, `0x04` center,
`0x08` left, `0x20` top, `0x80` bottom, `&1` → `UseColor`), the `Label::SetColors` opaque-alpha
forced to 255, colour byte order (`new Color(rgb, rgb >>> 8, rgb >>> 16, 255)` reproduces
`str->Read(&fore, 4)` into `struct Color { unsigned char r,g,b,a; }`), the progressbar
`cycle & 0xff` knob selection and the `knobStepsCount ? BAM : MOS` branch, the slider's
always-cycle-0 knob frames, the textedit `GetFrame(curCycle, curFrame)` field-swap quirk
(`CHUImporter.cpp:245`, kept verbatim with a comment), and the linked-control add/register
asymmetry (a linked scrollbar is registered but **not** added as a subview; a linked textarea is
added). The `[Pa]` 36-byte panel-record variant (`WORLD.CHU`) is a documented deviation from
GemRB's hardcoded `0x1c` stride, needed for a real BG2:EE pack — verified consistent with
`decisions.md` round 1511 as the comment claims.

### S5-15 — `willDraw() === false` dead branch (P3, BUG)

`View.js:838–841`:

```js
if (this.willDraw(video, drawFrame, intersect) === false) {
  video.setScreenClip(clip);
  return false;
}
```

`View.cpp:252` calls `WillDraw(drawFrame, intersect)` whose return type is `void`; there is no
"cancel the draw" protocol. Every port override (`Button.js:348`, `GameControl.js:2764`,
`MapControl.js:141`, `ScrollView.js:38,237`, `View.js:811`, `Window.js:210`,
`WorldMapControl.js:235`) returns `undefined`, including `ContentView.willDraw`'s early
`return;` on an invalid intersect (`ScrollView.js:48`). The branch is dead today and dangerous
later: a future override that returns `false` would silently skip `DrawSubviews`, `DidDraw` and
the clip restore ordering. Remove it, or document it as a port extension.

### S5-16 — `ViewInterfaces.js` is a metadata header only (P3, placement)

`ViewInterfaces.js` is 8 lines of port metadata; `ViewInterfaces.h` declares `Scrollable`
(`ScrollDelta`/`ScrollTo`) and the whole `ActionResponder<T>` protocol (`Responder`,
`responderStack`, `ActionKey`, `SetAction`/`PerformAction`/`SupportsAction`,
`IsExecutingResponseHandler`). The behavior is genuinely folded and **present**:
`Control.js:319–323` (`responderStack.push/pop` around the handler),
`Control.js:66–84` (`controlActionKey` = `ControlActionKey::BuildKeyValue`'s
`type | mod<<8 | button<<16 | count<<24`, and `ACTION_DEFAULT_KEY` = `ControlActionKey(Click, 0,
GEM_MB_ACTION, 1)` = `Control.h:47`), `Window.js:363–367,383–385` (`Responder` +
`isExecutingResponseHandler` consumption at `Window.cpp:621`), and `ScrollView.js`'s
`contentView` (`canLockFocus() → false`, `ScrollView.h:29`). So: no behavior gap, but the fold has
no ledger row and no `decisions.md` note, and the file itself gives no hint where the interfaces
went.

### S5-19 — `Console.cpp:98` names the wrong limb (P3, STALE)

`core/GUI/Console.js:51`:

```js
// Console.cpp:98 — TextEdit(frame, -1, Point(3, 3)); -1 is the unsigned
// short 65535 (effectively unlimited).
super(frame, -1, new Point(3, 3));
```

The call is at `Console.cpp:14`, in the constructor opened at `:13`:

```
13: Console::Console(const Region& frame, TextArea* ta)
14:     : TextEdit(frame, -1, Point(3, 3))
```

Line 98 is inside `HistoryBack`. Verified with
`grep -n "Console::Console\|TextEdit(frame, -1" Console.cpp` → `13:` / `14:`.
Every other Console cite sampled (`:13–15`, `:18–35`, `:47–58`, `:60–70`, `:73–84`, `:85–95`,
`:97–103`, `:105–108`, `:120–128`, `:130–137`, `:139–152`) is correct — so this is one slipped
number, not a systematic drift.

### S5-17 — no test pins the binding-name surface (P3, TEST-GAP)

`packages/engine/test/guiscript-spellcast.test.js` pins `spellCast`/`useItem`; the other ~68
exported entry points have per-behaviour pins scattered across `gui-*.test.js`, but **nothing**
pins the _name table_ itself. That is why S5-01 could grow to 95 missing names without a red test,
and why it can grow further. `scripts/check-oracle-cites.mjs` checks cites, not names.
Suggested fix: a unit test that holds the 278-name list (generated once from the two `METHOD`
tables) and asserts every name either resolves on the `guiScriptSvc()`/`guiScript` surface or
appears in a checked-in `deviations` allow-list with a reason. That converts S5-01 from a doc claim
into an enforced contract.

### S5-18 — `WindowManager` cursor-comment precision (P3, STALE, medium confidence)

`core/GUI/WindowManager.js:461–487`'s doc block says
"(:492–495 — the only DrawCursor call site; on BG2 the unrolling scroll `TooltipBackground` is the
pointer visual while the hint is up)". `WindowManager.cpp` is:

```
489: void WindowManager::DrawCursor(const Point& pos) const
490: {
491:     if (cursorFeedback & MOUSE_NO_CURSOR) {
492:         return;
493:     }
...
```

i.e. `:492–495` is the `MOUSE_NO_CURSOR` guard, and the "only call site" of `DrawCursor` is
`WindowManager.cpp:492` in `DrawMouse` — which is inside the `if` the comment paraphrases. The
semantic claim (the arrow is suppressed exactly while a hint is up) is **correct**; only the line
window is 3 lines off. Marked medium because I read `:489–495` and `:476–497` and did not
re-enumerate every line of the 47-line block.

### Verified-clean extensions (found while chasing the above, worth recording)

- **`WindowManager::DispatchEvent` outside-frame absorption** (`Window.cpp:541–545` /
  `Window.js` "an outside-frame screen event with no tracking view is ABSORBED (return true), for
  every mouse/touch type — _this can happen if the window is modal since it will absorb all
  events_"). The port keeps the upstream comment and the `return true`, and the note that
  `IgnoreEvents` matters only for `GetFocusWindow` (`WindowManager.cpp:341`) and for the window
  becoming a target — verified against `WindowManager.cpp:458–467`.
- **`ContentView.canLockFocus() → false`** (`ScrollView.h:29`) and its consumption by
  `Window::trySetFocus`/`View.js:142,181–183`.
- **`Console` history write order** — `SaveHistory` emits `Retrieve(size-1)..Retrieve(0)`, i.e.
  oldest first, so `LoadHistory` restores the same order (`Console.cpp:130–137`).
- **`Progressbar` unsigned-product wrap** — `Count = val * size.w / 100` with `val` an `ieDword`
  is a 32-bit multiply; `((val * size.w) >>> 0) / 100` reproduces the wrap.

## Census false positives (exonerated — recorded so the next wave does not re-dig)

| name                                             | why it is not a gap                                                                                                                                             |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EventMgr::PollEvents`, `EventMgr::ProcessEvent` | Not EventMgr members; they are `SDLVideoDriver::PollEvents`/`ProcessEvent` named in EventMgr.cpp's header comment (`:9–38`). Out of scope (`plugins/SDLVideo`). |
| `TextArea::InsertText`                           | The whole body is inside a `/* … */` block (`TextArea.cpp:512–516`, closing `*/` on the following line): `// TODO: actually implement this`. Never compiled.    |
| `GemMarkup::ParseMarkupTag`                      | Declared `GemMarkup.h:39`, **never defined** in `GemMarkup.cpp`. Dead declaration upstream.                                                                     |
| `TextSpan::SetTextColor`                         | Inline header setter (`GemMarkup.h:69`); the port assigns `attributes.color` directly, same effect.                                                             |
| `Control::SetText`                               | Not a `Control` method — `SetText` lives on `TextArea`/`TextEdit`/`Label` (`Control.h:157` declares only `QueryText`). All three are ported.                    |
| `Font::ARGB32Bit` / `Paletted8Bit`               | `PixelFormat::` statics used as arguments; the port calls `PixelFormat.paletted8Bit(...)` / `rgba32Bit()` (`BAMImporter.js:52`, `:236`).                        |
| `ScrollView::MouseButtonState`                   | `EventMgr::MouseButtonState` reached through a `using`; ported as `mouseButtonState` in `EventMgr.js:131`.                                                      |
| `Palette::cbegin`/`cend`/`copy_n`                | STL iteration inside `Palette.cpp`; the port's `applyPalette`/`copyColors` cover the same limbs.                                                                |

## Loop / OOM analysis (rule 21)

| loop                       | shape                                                                                    | progress argument                                                                                                                                                                                                                                                      | verdict                                                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `TextContainer.js:176`     | `for (;;)` = upstream `do…while (excluded)` (`TextContainer.cpp:110`)                    | every iteration either breaks (`!excluded`) or strictly advances `lineSegment.x` rightward past `intersect.x + intersect.w`, or sets `w ≤ 0` and breaks out; the `!(intersect.w > 0 && intersect.h > 0)` guard (S5-09) closes the degenerate case upstream leaves open | bounded ✔                                                                                                                                 |
| `TextContainer.js:672`     | `for (;;)` = upstream `do…while` in `DeleteContentsInRect` (`TextContainer.cpp:584–604`) | each iteration removes one content whose `contentRegionForRect` no longer resolves, so the search set strictly shrinks; `!content` breaks with a log                                                                                                                   | bounded ✔                                                                                                                                 |
| `ScriptedAnimation.js:534` | `for (;;)` = upstream `goto retry` (`ScriptedAnimation.cpp`)                             | every `continue` is preceded by `incrementPhase()`, and the first statement is `if (this.Phase > P_RELEASE) return true;`                                                                                                                                              | bounded ✔ (needs `incrementPhase` to be monotone — read: it advances the phase through the T/P/HOLD/RELEASE sequence and never decreases) |

No unbounded cache was found in scope; the only growing structures are `Font.glyphs` /
`Font.kerning` (bounded by the glyph set, mirroring the upstream dense vector) and
`EventMgr.monitors` / `hotKeys` (unregistered by their owners; `TextArea.js:690` does release its
monitor on teardown).

## Coverage table

Depth legend: **D** = deep read, function-by-function against the oracle with branch comparison;
**S** = function-level export-vs-method scan + cite check + targeted spot checks of the
highest-risk laws; **M** = mechanical only (name scan + cite check).

| Port file                                                               | Deepest check                                                                                                                                                                                                                                                                                                                                                                                               | Verdict                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/WindowManager.js`                                             | **D** — `drawWindows` vs `WindowManager.cpp:624–727`, `drawMouse` vs `:476–497`, `drawCursor` vs `:499–527`, `drawTooltip` vs `:531–585`, `drawWindowFrame` vs `:588–618`, `dispatchEvent` vs `:399–474`, `getScreenshot` vs `:734–762`                                                                                                                                                                     | ✅ PARITY, incl. the `Clamp` quirk (`halfW` as the **y** lower bound, `:580`) kept with a comment; documented deviations for `windows.empty()` + `gameWindowDrawnExternally`. S5-18 (cite precision) only.                                              |
| `core/GUI/EventMgr.js`                                                  | **D** — whole file vs `EventMgr.cpp:47–535`                                                                                                                                                                                                                                                                                                                                                                 | ✅ PARITY (event types/masks, `mouseEventFromTouch/Controller`, `createKeyEvent`'s printable-`towupper` law, touch averaging with `Math.trunc`, DCDelay/DPDelay repeat counters, `hotKeys`/`monitors` order, `modKeys`). S5-11 only.                    |
| `core/GUI/Console.js`                                                   | **D** — vs `Console.cpp:1–165`                                                                                                                                                                                                                                                                                                                                                                              | ✅ PARITY (history buffer, `size_t` wrap in `historyForward`, `Clamp` on `HistorySetPos`, `SaveHistory` order, ALT-recalls-execute). `TextArea::Action::Select` = `ControlAction.CustomAction` = `ACTION_CUSTOM(0)` verified against `Control.h:48,79`. |
| `core/GUI/Progressbar.js`                                               | **D** — vs `Progressbar.cpp:1–95`                                                                                                                                                                                                                                                                                                                                                                           | ✅ PARITY, incl. `unsigned Count = val * size.w / 100` reproduced as `((val * size.w) >>> 0) / 100` and the `Point()` knob blit quirk (`:62`).                                                                                                          |
| `core/GUI/Label.js`                                                     | **D** — vs `Label.cpp:1–72`                                                                                                                                                                                                                                                                                                                                                                                 | ⚠️ one deviation: S5-10. The `SetAlignment` `newAlignment == IE_FONT_ALIGN_CENTER` quirk (comparing the _modified_ value) is preserved.                                                                                                                 |
| `core/GUI/View.js`                                                      | **D** for `draw`/`drawBackground`/`drawSubviews`/`willDraw`/`invalidateSubviews`/`setScreenClip` ordering vs `View.cpp:187–308`; **S** for the 204-name remainder (convert*, hit-test, subview list, flags, mouse/touch/controller entry points)                                                                                                                                                            | ✅ PARITY; S5-15                                                                                                                                                                                                                                        |
| `core/GUI/Window.js`                                                    | **D** for `dispatchEvent` vs `Window.cpp:489–611`, `dispatchMouseMotion/Down/Up` vs `:359–419`, `onKeyPress` vs `:673–695`, `tooltipText` vs `:226–231`; **S** remainder                                                                                                                                                                                                                                    | ✅ PARITY (the outside-frame "absorb" law, the `IgnoreEvents`-only-for-focus law, `MOUSE_DRAG_RADIUS` = `EventMgr::mouseDragRadius`)                                                                                                                    |
| `core/GUI/TextSystem/Font.js`                                           | **D** — `stringSize` vs `Font.cpp:569–665` (every `WILL_WRAP`/`APPEND_TO_LINE` expansion, the `ieWord` masks, the `forceBreak` `charCount--`, the `(w==0 && wordW==0)                                                                                                                                                                                                                                       |                                                                                                                                                                                                                                                         | !newline`space add),`stringSizeWidth`vs`:539–567`, `drawGlyph`vs`:148–166`, glyph index vs `:182–244` | ✅ PARITY on metrics/layout; S5-06, S5-07 |
| `core/GUI/TextSystem/TextContainer.js`                                  | **D** for `layoutContentsFrom` vs `TextContainer.cpp:96–218`; **S** for the cursor/edit laws (`:612–1008`)                                                                                                                                                                                                                                                                                                  | ⚠️ S5-08, S5-09                                                                                                                                                                                                                                         |
| `core/GUI/TextSystem/GemMarkup.js`                                      | **D** — `parseMarkupStringIntoContainer` vs `GemMarkup.cpp:113–247`, `parseColor` vs `:13–91`                                                                                                                                                                                                                                                                                                               | ✅ PARITY (state machine, `[+` concatenation, `[cap]`/`[color]`/`[p]`/`[int]`, `String::npos` handling). Two safe port guards noted in-session (no-'[' input; `context.length > 1` on color pop).                                                       |
| `core/GUI/GameControlDefs.js`                                           | **D** — all four blocks                                                                                                                                                                                                                                                                                                                                                                                     | ✅ PARITY byte-for-byte (DF_* 1…256, SK_* 1/2/4/8, ScreenFlags 0/1/2/count=3, TargetMode None…Pick)                                                                                                                                                     |
| `plugins/CHUImporter/CHUImporter.js`                                    | **D** — `parseChu` + all seven `get*` builders + `getWindow` + `loadWindowPack` vs `CHUImporter.cpp:27–495`                                                                                                                                                                                                                                                                                                 | ✅ PARITY; S5-13, S5-14 (contests)                                                                                                                                                                                                                      |
| `plugins/BAMImporter/BAMImporter.js`                                    | **D** — header/frame/cycle/FLT/palette parse, `#decodeV1`, `#decodeV2`, `getAnimationFactory` vs `BAMImporter.cpp:20–290`                                                                                                                                                                                                                                                                                   | ✅ PARITY; S5-12                                                                                                                                                                                                                                        |
| `core/GUI/Control.js`                                                   | **D** for the action-key protocol (`controlActionKey`, `ACTION_DEFAULT_KEY`, `toActionKey`, `setAction`/`supportsAction`/`performAction`, `onMouseUp`/`onMouseDown`/`onTouchDown`/`handleTouchActionTimer`, `startActionTimer`/`clearActionTimer`) vs `Control.cpp:34–345` + `Control.h:47,175–191`; **S** for the value/range/dict/var-assoc block                                                         | ✅ PARITY                                                                                                                                                                                                                                               |
| `core/GUI/Button.js`                                                    | **S** — 90 oracle names, 89 present (`format` = STL); spot-read `performAction`/`supportsAction` sites, the `EndReached` `ACTION_CUSTOM(0)` key, the `DragDropDest` gates at `:747,770–771`                                                                                                                                                                                                                 | ✅ no gap found (not deep-read; see Could-not-verify)                                                                                                                                                                                                   |
| `core/GUI/TextArea.js`                                                  | **S** — 70 names, 61 present; the 9 unmatched are 4 STL + `InsertText` (dead, see exonerations) + `SelectionIdx` (a `SelectOption` method) + `CanLockFocus`/`SetSelectable` (header/base) + `KeyEvent` (present as `SpanSelector`'s handler, verified `TextArea.js:52,72,135`); `Select`=`CustomAction` verified                                                                                            | ✅ no gap found (not deep-read)                                                                                                                                                                                                                         |
| `core/GUI/TextEdit.js`                                                  | **S** — 27 names, 26 present (`move` = STL)                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/ScrollBar.js`                                                 | **S** — 22/22 names present                                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/ScrollView.js`                                                | **S** — 60 names, 59 present (`MouseButtonState` = `EventMgr`); read `ContentView` clip law, `contentRegion` edge-bar law, animated `willDraw`/`didDraw` vs `ScrollView.cpp:219–233,235–258`                                                                                                                                                                                                                | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/Slider.js`                                                    | **S** — 11/11 names present                                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/Tooltip.js`                                                   | **S** — 16 names, 15 present (`move`); `drawTooltip` consumer read via WindowManager                                                                                                                                                                                                                                                                                                                        | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/MapControl.js`                                                | **S** — 40/40 names present                                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/WorldMapControl.js`                                           | **S** — 28 names, 27 present (`format` = STL)                                                                                                                                                                                                                                                                                                                                                               | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/GUIAnimation.js`                                              | **S** — 25 names, 24 present (`move`)                                                                                                                                                                                                                                                                                                                                                                       | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/GUIFactory.js`                                                | **S** — 6/6 names present                                                                                                                                                                                                                                                                                                                                                                                   | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/GUIScriptInterface.js`                                        | **S** — 15 names, 14 present (`cls` = a local); `registerScriptableControl` consumer verified from CHUImporter                                                                                                                                                                                                                                                                                              | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/GUI/ViewInterfaces.js`                                            | **M** + read of the oracle header                                                                                                                                                                                                                                                                                                                                                                           | S5-16 (placement only)                                                                                                                                                                                                                                  |
| `core/GUI/GameControl.js`                                               | **S** — 206 names, 202 present; the 4 unmatched are `RegisterEventMonitor`/`UnRegisterEventMonitor` (present in `EventMgr.js:383,388`) and `find_if`/`CanLockFocus` (STL / `View.js:182`) — i.e. **zero real gaps**. Read `performActionOn`'s cite and the `CanLockFocus`/`TrySetFocus` interaction from `Window.js:340,414`                                                                                | ✅ no gap found; **not deep-read** (see Could-not-verify)                                                                                                                                                                                               |
| `core/CharAnimations.js`                                                | **S** — 129 names, 125 present (4 unmatched are `AvatarTableLoader`/`InitAvatarsTable` — folded into `Avatars.js` — and `to_string`); the four stance tables verified **element-for-element** against `CharAnimations.cpp:456–458` (`StancePrefix` `3,2,5,5,4,4,2,2,5,4,1,3,3,3,4,1,4,4,4`; `CyclePrefix` `0,0,1,1,1,1,0,0,1,1,0,0,0,0,1,1,1,1,1`; `CycleOffset` `0,0,0,0,0,9,0,0,0,18,0,0,9,18,0,0,0,0,0`) | ✅ tables PARITY; rest mechanical                                                                                                                                                                                                                       |
| `core/Avatars.js`                                                       | **S** — legitimate fold of `CharAnimations::LoadTable("avatars")`/`AvatarTableLoader` + `GetAnimResRef`; header documents the split                                                                                                                                                                                                                                                                         | ✅ fold justified                                                                                                                                                                                                                                       |
| `core/Animation.js`                                                     | **S** — 25 names, 24 present (`move`)                                                                                                                                                                                                                                                                                                                                                                       | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/ScriptedAnimation.js`                                             | **S** — 56 names, 55 present (`move`); read the `goto retry` loop and the `IE_VVC` phase machine                                                                                                                                                                                                                                                                                                            | ✅ bounded; loop verified                                                                                                                                                                                                                               |
| `core/Particles.js`                                                     | **S** — 25/25 names present                                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/VEFObject.js`                                                     | **S** — 27/27 names present                                                                                                                                                                                                                                                                                                                                                                                 | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/AreaAnimation.js`                                                 | **S** — 17 names, 16 present (`move`); method set matches 1:1 (`initAnimation`/`setPalette`/`schedule`/`getHeight`/`drawingRegion`/`draw`/`update`)                                                                                                                                                                                                                                                         | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/FogRenderer.js`                                                   | **S** — 35 names, 34 present (`DrawFogCellByDirectionVertices` → the port's `drawFogCellVertices`); `drawFogCellByDirection`/`…BAMs`/`drawFogCellVertices`/`drawRawGeometry` present                                                                                                                                                                                                                        | ✅ no gap found                                                                                                                                                                                                                                         |
| `core/Palette.js`                                                       | **S** — 25 names, 20 present (5 = STL `cbegin`/`cend`/`copy_n`)                                                                                                                                                                                                                                                                                                                                             | ✅ no gap found                                                                                                                                                                                                                                         |
| `plugins/PLTImporter/PLTImporter.js`                                    | **S** — 2/2 oracle methods; both `Import` and `GetSprite2D(type, paletteIndex[8])` have equivalents (`parsePlt`, `GamePalette`), plus `parsePal`                                                                                                                                                                                                                                                            | ✅ no gap found                                                                                                                                                                                                                                         |
| `plugins/BAMImporter/BAMFontManager.js`                                 | **S** — 6 names, 5 present (`move`)                                                                                                                                                                                                                                                                                                                                                                         | ✅ no gap found                                                                                                                                                                                                                                         |
| `plugins/TTFImporter/TTFFont.js`                                        | **S** — vs `TTFFont.cpp:24–192` (whitespace glyphs 0/32/9 with `space = LineHeight/4` or 1 when `zeroSpace`, lazy raster via `face.getGlyph`, kerning cache)                                                                                                                                                                                                                                                | ✅ no gap found                                                                                                                                                                                                                                         |
| `plugins/TTFImporter/TTFFontManager.js`                                 | **S**                                                                                                                                                                                                                                                                                                                                                                                                       | S5-05                                                                                                                                                                                                                                                   |
| `plugins/TTFImporter/Freetype.js`                                       | **M** — metadata only                                                                                                                                                                                                                                                                                                                                                                                       | platform seam (FreeType is native) — should say so                                                                                                                                                                                                      |
| `plugins/TTFImporter/FNT.js`                                            | **M** + oracle census                                                                                                                                                                                                                                                                                                                                                                                       | S5-04                                                                                                                                                                                                                                                   |
| `plugins/GUIScript/GUIScript.js`                                        | **S** — 70 exports vs 278 Python-facing names; 3 differing-argument-shape spot checks (`createPlayer` vs `GemRB_CreatePlayer` `:5305–5345`, `spellCast` vs `:11194–11290`, `addNewArea`)                                                                                                                                                                                                                    | S5-01, S5-02, S5-03                                                                                                                                                                                                                                     |
| `plugins/GUIScript/{PythonCallbacks,PythonConversions,PythonErrors}.js` | **M** — 8-line metadata stubs                                                                                                                                                                                                                                                                                                                                                                               | acceptable (no Python runtime) but unrecorded                                                                                                                                                                                                           |

## Verified clean

These were re-checked against the oracle in this session and are correct; listed so later rounds do
not re-derive them.

- **Draw chain / cursor / tooltip** (`WindowManager.cpp:476–585` ↔ `WindowManager.js:461–700`):
  full law, including the upstream `Clamp` bug where the **y** lower bound is `halfW` not `halfH`
  (`WindowManager.cpp:580`), the `trackingWin` delay reset, the `tooltip.reset` cacophony guard,
  the delayed-first-draw rule (`delay = currentText.empty() ? ToolTipDelay : 0`), and the
  `MOUSE_NO_CURSOR` / `MOUSE_NO_TOOLTIPS` bits. `DrawWindows` z-order, the
  front-window-occlusion-only rule, `drawFrame` accumulation, the modal shadow flags and the
  `DebugMode::WINDOWS` outset rects (5/10, `Region::ExpandAllSides`) all match.
- **Event dispatch** (`EventMgr.cpp:175–334` ↔ `EventMgr.js:403–470`): the touch filter, the
  `TextInput` empty guard, `AllKeyMask` hotkey-first with early return, `controllerButtonStates`
  mirroring into `mouseButtonFlags`, the shared mouse/touch repeat counter with
  `mouseClickRadius` = 5, `modKeys`, the tap loop over a copy (return values discarded), and the
  non-screen `StopTextInput` limb.
- **Control action-key packing** (`Control.h:175–191`, `Control.cpp:34–96,270–294` ↔
  `Control.js:66–110,285–330,415–470`).
- **CharAnimations stance/cycle tables** (`CharAnimations.cpp:456–458`).
- **Font `StringSize` / `StringSizeWidth`** (`Font.cpp:539–665` ↔ `Font.js:138–244`), every
  branch, including the `metrics`-possible-null dead limb.
- **Glyph color blit law** (`Font.cpp:148–166` ↔ `Font.js:246–260`).
- **CHU control layouts** (all seven types, prefix + per-type offsets, record sizes).
- **BAM V1/V2 header + frame + cycle + FLT + palette parse** (`BAMImporter.cpp:20–290`).
- **`GameControlDefs`** (all four blocks).
- **GemMarkup parser + `ParseColor`** (`GemMarkup.cpp:13–247`).
- **Console** (`Console.cpp:1–165`).
- **Progressbar** (`Progressbar.cpp:1–95`).
- **`View::Draw`** (`View.cpp:237–308`) apart from S5-15.

## Could not verify

Honest limits of this pass. Each of these is a file I scanned mechanically (name census + cite
check + targeted spot checks) but did **not** read line-by-line against the oracle, so a
branch-level divergence inside them would not have been caught. They are the correct next targets.

| File                                                                                                                               | Why not deep-read                                                                                              | Highest-risk unread limb                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/GameControl.js` (2818 loc)                                                                                               | budget — the largest file in scope; 206 oracle names with **zero** real gaps, but the branch bodies are unread | form-selection rectangle + `SelectGroup` loop, the target-mode state machine, `OnKeyPress` hotkey table, `PerformActionOn`'s per-type action construction           |
| `core/CharAnimations.js` (2598 loc)                                                                                                | budget — tables verified, 125/129 names present                                                                | the animation-type → cycle selection, per-stance palette/`ninePalette` application, `AddVHR2Suffix`/`AddLRSuffix`/`AddLR3Suffix`, the paperdoll part z-order tables |
| `core/GUI/Button.js` (880 loc)                                                                                                     | budget                                                                                                         | `SetEvent`/`OnAction` per-button-type law, `Button::DrawSelf` state selection, the `IE_GUI_BUTTON_*` flag matrix                                                    |
| `core/GUI/TextArea.js` (838 loc)                                                                                                   | budget                                                                                                         | `SpanSelector` scroll/selection law, `UpdateState` option handling, the `scrollview`/`selectOptions` layout coupling                                                |
| `core/GUI/Window.js` (940 loc)                                                                                                     | partial — dispatch read, the rest scanned                                                                      | `ResizeSubviews` autoresize matrix, `ScrollView` reparenting, `Window::DrawSelf` background                                                                         |
| `core/ScriptedAnimation.js` (711 loc)                                                                                              | partial — the `retry` loop read                                                                                | per-phase sequence tables, `IE_VVC` flag matrix, tint/fade                                                                                                          |
| `core/FogRenderer.js` (575 loc)                                                                                                    | scanned                                                                                                        | the lit/explored cell law (`drawFogCell*`), `fogVertices` geometry                                                                                                  |
| `core/Particles.js`, `core/VEFObject.js`, `core/Animation.js`, `core/AreaAnimation.js`, `core/Palette.js`                          | scanned (full name parity)                                                                                     | `Animation` cycle/frame selection arithmetic; `Palette` `applyPalette` rounding                                                                                     |
| `core/GUI/{ScrollBar,ScrollView,Slider,TextEdit,Tooltip,MapControl,WorldMapControl,GUIAnimation,GUIFactory,GUIScriptInterface}.js` | scanned (full name parity)                                                                                     | `ScrollBar` trough/slider hit-testing; `MapControl` note/marker law; `WorldMapControl` link geometry; `GUIAnimation` frame timing                                   |
| `plugins/GUIScript/GUIScript.js` (2318 loc)                                                                                        | surface-diffed, 3 functions spot-read                                                                          | the ~67 implemented binding bodies                                                                                                                                  |
| `plugins/BAMImporter/BAMFontManager.js`, `plugins/PLTImporter/PLTImporter.js`, `plugins/TTFImporter/TTFFont.js`                    | scanned                                                                                                        | `BAMFontManager` per-style `GetFont` dispatch; `PLT` per-type (1/2/3) decode; `TTFFont` `zeroSpace` interaction with `Font.StringSize`                              |
| `core/GUI/View.js` mouse/touch/controller entry points (204 names)                                                                 | scanned                                                                                                        | `OnControllerButtonDown/Up`'s DPad/START/GUIDE/Y/X mapping (`View.cpp:846–899`)                                                                                     |

Three oracle limbs were read but the **JS side** of the same law was only spot-checked, so they are
_unverified_ rather than clean: `View::ResizeSubviews` (`View.cpp:567–602`, the autoresize matrix),
`TextArea::UpdateState` option indexing, and `CharAnimations`' per-stance palette copy
(`CharAnimations.cpp:1204,1235–1238`).

## ID index

P0: none. P1: none. **P2: S5-01, S5-02, S5-03, S5-08.** P3: S5-04 … S5-07, S5-09 … S5-19.

Nothing in this slice breaks boot or makes the game unplayable, and nothing found so far produces
a wrong _gameplay_ result on the BG2:EE path — the shipped GUI flows all reach the right state
through direct object seams (S5-01's mitigation). The P2 items are surface fidelity, an
undocumented deviation in text layout, and ledger/doc drift.

Counts by kind (19 findings): MISSING-FEATURE 1 · MISSING-METHOD 2 · BUG 3 ·
DEVIATION-UNDOCUMENTED 3 · STALE 6 · SILENT-FAILURE 1 · TEST-GAP 1 · placement 1.
