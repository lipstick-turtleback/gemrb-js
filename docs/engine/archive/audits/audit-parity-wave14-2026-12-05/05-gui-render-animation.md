# S5 — GUI, render, animation (wave-14 parity audit)

Wave-14 · 2026-12-05 · scope S5 · independent verification · oracle `_blobs_/gemrb-master/gemrb/`
(pinned `cf82209b`), port at `12a4416d` (r1747, clean tree).

Method: `grb-tmp/audit/wave14/BRIEF.md`; project law `AGENTS.md`; recursion + seven checks
`docs/engine/parity-recheck-plan.md` §2–§4. **Read-only**: nothing outside this file was written.
Scratch scripts: `grb-tmp/audit/wave14/S5/{census,scan,services}.mjs` (all under
`node --max-old-space-size=1024`).

Focus of this wave: r1744 (CHU contests, view draw branch, BAM accessors) and r1745 (glyph atlas)
verified against their oracle limbs, then the siblings those batches skipped, then a branch-level
read of `GameControl.js` and `CharAnimations.js`, the draw order, and the font metrics/layout.

## 1. Scope inventory (oracle ↔ port)

| Oracle                                    | Port                                                               | JS loc      | Oracle loc |
| ----------------------------------------- | ------------------------------------------------------------------ | ----------- | ---------- |
| `core/GUI/WindowManager.cpp`              | `core/GUI/WindowManager.js`                                        | 1073        | 808        |
| `core/GUI/Window.cpp`                     | `core/GUI/Window.js`                                               | 941         | 738        |
| `core/GUI/Control.cpp`                    | `core/GUI/Control.js`                                              | 492         | 353        |
| `core/GUI/Button.cpp`                     | `core/GUI/Button.js`                                               | 881         | 725        |
| `core/GUI/TextArea.cpp`                   | `core/GUI/TextArea.js`                                             | 839         | 754        |
| `core/GUI/TextEdit.cpp`                   | `core/GUI/TextEdit.js`                                             | 190         | 141        |
| `core/GUI/ScrollBar.cpp`                  | `core/GUI/ScrollBar.js`                                            | 309         | 265        |
| `core/GUI/ScrollView.cpp`                 | `core/GUI/ScrollView.js`                                           | 391         | 403        |
| `core/GUI/Slider.cpp`                     | `core/GUI/Slider.js`                                               | 158         | 159        |
| `core/GUI/Label.cpp`                      | `core/GUI/Label.js`                                                | 108         | 73         |
| `core/GUI/Progressbar.cpp`                | `core/GUI/Progressbar.js`                                          | 115         | 96         |
| `core/GUI/Tooltip.cpp`                    | `core/GUI/Tooltip.js`                                              | 200         | 129        |
| `core/GUI/Console.cpp`                    | `core/GUI/Console.js`                                              | 221         | 166        |
| `core/GUI/EventMgr.cpp`                   | `core/GUI/EventMgr.js`                                             | 527         | 536        |
| `core/GUI/View.cpp`                       | `core/GUI/View.js`                                                 | 996         | 967        |
| `core/GUI/ViewInterfaces.h`               | `core/GUI/ViewInterfaces.js`                                       | 23          | 104 (hdr)  |
| `core/GUI/GUIFactory.cpp`                 | `core/GUI/GUIFactory.js`                                           | 71          | 26         |
| `core/GUI/GUIScriptInterface.cpp`         | `core/GUI/GUIScriptInterface.js`                                   | 199         | 90         |
| `core/GUI/GUIAnimation.cpp`               | `core/GUI/GUIAnimation.js`                                         | 213         | 85         |
| `core/GUI/GameControl.cpp`                | `core/GUI/GameControl.js`                                          | 2819        | 2931       |
| `core/GUI/GameControlDefs.h`              | `core/GUI/GameControlDefs.js`                                      | 60          | 47         |
| `core/GUI/MapControl.cpp`                 | `core/GUI/MapControl.js`                                           | 417         | 379        |
| `core/GUI/WorldMapControl.cpp`            | `core/GUI/WorldMapControl.js`                                      | 524         | 330        |
| `core/GUI/TextSystem/Font.cpp`            | `core/GUI/TextSystem/Font.js`                                      | 650         | 668        |
| `core/GUI/TextSystem/TextContainer.cpp`   | `core/GUI/TextSystem/TextContainer.js`                             | 1110        | 1011       |
| `core/GUI/TextSystem/GemMarkup.cpp`       | `core/GUI/TextSystem/GemMarkup.js`                                 | 192         | 252        |
| `core/FontManager.cpp`                    | `core/FontManager.js`                                              | 29          | 12         |
| `core/Animation.cpp`                      | `core/Animation.js`                                                | 232         | 195        |
| `core/AnimationFactory.cpp`               | `core/AnimationFactory.js`                                         | 94          | 74         |
| `core/CharAnimations.cpp`                 | `core/CharAnimations.js` + `core/Avatars.js` + `core/Paperdoll.js` | 2599+377+89 | 3031       |
| `core/Sprite2D.cpp`                       | `core/Sprite2D.js`                                                 | 151         | 142        |
| `core/SpriteSheet.h` (hdr only upstream)  | `core/SpriteSheet.js`                                              | 70          | 69         |
| `core/Particles.cpp`                      | `core/Particles.js`                                                | 429         | 331        |
| `core/ScriptedAnimation.cpp`              | `core/ScriptedAnimation.js`                                        | 712         | 747        |
| `core/VEFObject.cpp`                      | `core/VEFObject.js`                                                | 282         | 291        |
| `core/Palette.cpp`                        | `core/Palette.js`                                                  | 255         | 108        |
| `core/PalettedImageMgr.cpp`               | `core/PalettedImageMgr.js`                                         | 31          | 12         |
| `core/ImageMgr.cpp`                       | `core/ImageMgr.js`                                                 | 51          | 24         |
| `core/ImageFactory.cpp`                   | `core/ImageFactory.js`                                             | 32          | 17         |
| `core/ImageWriter.h` (hdr only)           | `core/ImageWriter.js`                                              | 24          | 24         |
| `core/Bitmap.h` (hdr only)                | `core/Bitmap.js`                                                   | 77          | 141        |
| `core/Polygon.cpp`                        | `core/Polygon.js`                                                  | 182         | 370        |
| `core/Region.cpp`                         | `core/Region.js`                                                   | 443         | 269        |
| `core/Geometry.cpp`                       | `core/Geometry.js`                                                 | 249         | 253        |
| **no oracle counterpart**                 | `core/RGBAColor.js` (fold of `Color`, in `core/Video/`+`include/`) | 124         | —          |
| `core/Orientation.h` (hdr only)           | `core/Orientation.js`                                              | 118         | 159        |
| `core/KeyMap.cpp`                         | `core/KeyMap.js`                                                   | 148         | 136        |
| `core/TileOverlay.cpp` (+ `Map::DrawMap`) | `core/Video/AreaView.js` (host bake)                               | 540         | 96         |
| `plugins/CHUImporter/CHUImporter.cpp`     | `plugins/CHUImporter/CHUImporter.js`                               | 735         | 504        |
| `plugins/BAMImporter/BAMImporter.cpp`     | `plugins/BAMImporter/BAMImporter.js`                               | 477         | 298        |
| `plugins/BAMImporter/BAMFontManager.cpp`  | `plugins/BAMImporter/BAMFontManager.js`                            | 78          | 106        |
| `plugins/PLTImporter/PLTImporter.cpp`     | `plugins/PLTImporter/PLTImporter.js`                               | 123         | 81         |
| `plugins/BMPImporter/BMPImporter.cpp`     | `plugins/BMPImporter/BMPImporter.js`                               | 281         | 269        |
| `plugins/BMPWriter/BMPWriter.cpp`         | `plugins/BMPWriter/BMPWriter.js`                                   | 59          | 57         |
| `plugins/PNGImporter/PNGImporter.cpp`     | `plugins/PNGImporter/PNGImporter.js`                               | 615         | 203        |
| `plugins/TTFImporter/TTFFont.cpp`         | `plugins/TTFImporter/TTFFont.js`                                   | 65          | 199        |
| `plugins/TTFImporter/TTFFontManager.cpp`  | `plugins/TTFImporter/TTFFontManager.js`                            | 116         | 166        |
| `plugins/TTFImporter/Freetype.cpp`        | `plugins/TTFImporter/Freetype.js`                                  | 9           | 45         |
| `plugins/MOSImporter/MOSImporter.cpp`     | `plugins/MOSImporter/MOSImporter.js`                               | 271         | 179        |

No oracle file in scope lacks a JS home by name. Invented/relocated modules: `RGBAColor.js` (fold of
`Color`, fine) and `core/Video/AreaView.js` (host raster bake in engine core, S5-13).

## 2. Verdict

**The wave-13 repairs in this slice are real but three of them are recorded more strongly than they
are true.** The CHU contests, the `willDraw` extension, the `ViewInterfaces` fold, the `Console` /
`DrawCursor` cite fixes, the `getGlyph` dense walk, the exclusion-zone rewrites and the
`TTFFontManager`/`FNT` moves all check out line by line against the oracle. The new in-scope defects
are of two shapes: (a) the r1745 glyph atlas is a correct port whose _recorded_ justification is
false — `Font.cpp` blits and maps the same rows for both signs of `pos.y`, and the port's own
`blitGlyphToCanvas` silently drops upstream's `+ glyph.pos` offset — and (b) `GameControl.js`, the
file wave 13 explicitly left unread, carries one genuinely dead law (`IsReceivingEvents` routed
through a service nobody provides, so key scrolling is never cancelled when a window opens), one
inert flag (`pointerOverWorld` gates `UpdateCursor`), and two stale claims (`edgeScrollOffset`'s
"core->config" comment, `getActorAt`'s invented checker argument). Outside the GUI, the untouched
remainder (`Orientation`, `Geometry`, `KeyMap`, `FontManager`, `Sprite2D`/`SpriteSheet`,
`Polygon`, the four image plugins) is genuinely faithful where I read it; the census residue is
folds, not gaps. The largest single finding is the Python-surface claim: the r1735 batch left **67
of the 278** `GemRB` names off `PY_BINDINGS`, while `decisions.md`, the archive row and the
"oracle-gated" test all say 278/278 — and the test's prefix filter is why it cannot see them.
No P0/P1: nothing here breaks boot and nothing produces a wrong combat/quest result.

## 3. Findings

| ID    | Sev | Kind                    | Port                                                                            | Oracle                                                | Finding                                                                                                                                                                                                            | Conf   |
| ----- | --- | ----------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| S5-01 | P2  | BUG                     | `core/GUI/GameControl.js:2778`                                                  | `core/GUI/GameControl.cpp:431–435`                    | Key-scroll cancellation reads `services.isReceivingEvents`, which no provider supplies — the guard is dead, so arrow-key scrolling continues while another window is open                                          | high   |
| S5-02 | P2  | STALE + MISSING-FEATURE | `plugins/GUIScript/GUIScript.js:2538` (`PY_BINDINGS`)                           | `plugins/GUIScript/GUIScript.cpp:12811–13136`         | 67 of the 278 upstream `GemRB` names are still absent from the facade, while the archive row and `decisions.md` (r1735) claim 278/278                                                                              | high   |
| S5-03 | P2  | TEST-GAP                | `packages/engine/test/r1720-python-bindings-gui.test.js:380–421`                | `GUIScript.cpp:12811–13136`                           | The "oracle-gated" name test `continue`s over every name outside the `Button_/Control_/View_/Table_/Window_` families, so S5-02 cannot fail it                                                                     | high   |
| S5-04 | P3  | STALE                   | `port-manifest.done.json` `.files["plugins/GUIScript/GUIScript.cpp"].functions` | —                                                     | The file row still says `functions: 13`; the S5-03 archive row claims the fix set it to 291                                                                                                                        | high   |
| S5-05 | P3  | STALE                   | `core/GUI/TextSystem/Font.js:53–78,134–139`                                     | `core/GUI/TextSystem/Font.cpp:20–61,104,107`          | The atlas "rectification" note (code + `decisions.md` r1745) states a Font.cpp behaviour that does not exist: blit row and mapped row agree in both signs                                                          | high   |
| S5-06 | P3  | BUG                     | `plugins/BAMImporter/BAMImporter.js:227`                                        | `plugins/BAMImporter/BAMImporter.cpp:280–289`         | `getPalette()` passes `hasColorKey = true` + `compressedColorIndex`; upstream `PixelFormat::Paletted8Bit(palette)` uses the defaults `(false, 0)`                                                                  | high   |
| S5-07 | P3  | BUG (dead)              | `core/GUI/GameControl.js:2765`                                                  | `core/GUI/GameControl.cpp:419`                        | `updateCursor()` is gated on `pointerOverWorld`, a flag whose only writer sets it `true`; upstream calls it unconditionally every draw                                                                             | high   |
| S5-08 | P3  | STALE                   | `core/GUI/GameControl.js:225,1620`                                              | `core/GUI/GameControl.cpp:1683`                       | The ctor comment claims `core->config.EdgeScrollOffset`, but boot never supplies it, so the value is `0` (config default 5) and the law can never scroll from the engine alone                                     | high   |
| S5-09 | P3  | DEVIATION-UNDOCUMENTED  | `core/GUI/GameControl.js:2255–2259`                                             | `core/GUI/GameControl.cpp:2355` + `core/Map.cpp:1922` | `performSelectedAction` invents a third `getActorAt` argument (the main selected actor as checker); upstream passes none, so the self-filter upstream keeps on the _hover_ path is applied to the _click_ path too | high   |
| S5-10 | P3  | STALE                   | `core/GUI/WindowManager.js:484`                                                 | `core/GUI/WindowManager.cpp:499–529`                  | The corrected `DrawCursor` cite window `:499–527` still ends two lines early (the body ends at `:529`)                                                                                                             | high   |
| S5-11 | P3  | GAP (future game)       | `core/Video/AreaView.js:28,346`                                                 | `core/TileOverlay.cpp:75,81`                          | The overlay bake hard-codes `OVERLAY_ALPHA = 0.5`; upstream gates the half-transparent pass (and the `anim[1]` mask choice) on `HasFeature(LAYERED_WATER_TILES)`, false for BG1                                    | high   |
| S5-12 | P3  | BUG                     | `core/GUI/TextSystem/Font.js:338`                                               | `core/GUI/TextSystem/Font.cpp:551–555`                | `stringSizeWidth` drops the `ieWord` wrap on `chrW -= kerning` that `stringSize` in the same file keeps (`& 0xffff`)                                                                                               | medium |
| S5-13 | P3  | HOST-LEAK (placement)   | `core/Video/AreaView.js` (540 loc)                                              | `core/TileOverlay.cpp` + `core/Map.cpp` `DrawMap`     | A host-side raster bake lives in engine core, duplicates the ported `Map.drawMap`/TileOverlay order, has 27 test consumers and no `decisions.md` entry for its continued existence                                 | medium |

Counts: **13 findings — P0 0 · P1 0 · P2 3 · P3 10.** Kinds: BUG 4 (S5-01, S5-06, S5-07, S5-12) ·
STALE 5 (S5-02, S5-04, S5-05, S5-08, S5-10) · TEST-GAP 1 · DEVIATION-UNDOCUMENTED 1 · GAP 1 ·
HOST-LEAK 1. Port additions judged legal and marked (rule 21): the bounded `GetGlyph` walk, the
degenerate-exclusion WARNING, the `willDraw` cancel extension and `GameControl`'s failed-action
ERROR log.

## 4. Findings in detail

### S5-01 — the `IsReceivingEvents` guard is a dead law (P2, BUG)

`GameControl::WillDraw` (GameControl.cpp:431–435) clears the held scroll keys _and_ the scroll vector
when the game view stops receiving events ("Prevent key scrolling from continuing when another window
opens"). The port (GameControl.js:2778) routes that through a service:

```js
if (this.scrollKeysActive && !(this.services.isReceivingEvents?.() ?? true)) { … }
```

`GameControl` **inherits** `View::isReceivingEvents` (`View.js:172–179`, a faithful port of
View.cpp:153–160), so the service indirection is unnecessary — and the service key does not exist.
Mechanical proof: `grb-tmp/audit/wave14/S5/services.mjs` extracts all 42 `services.*` keys used by
`GameControl.js` and greps `boot.js` for each; `isReceivingEvents` (and `isDisabled`, which is
inert-by-design) are the only behaviour-bearing misses. `grep -rn Receiving packages/engine/src`
→ `GameControl.js:2778`, `TextContainer.js:721`, `Window.js:121`, `Button.js:324` — the only
_provider_ lookup is this one. With `?? true` the negation is always `false`, so the branch never
fires and the "another window opened" cancellation is missing on the BG2:EE path (a held arrow key
keeps panning the viewport under an open inventory/journal).

Fix: `if (this.scrollKeysActive && !this.isReceivingEvents())`, exactly as upstream. Add a unit test
that opens a modal over the game control, holds LEFT, and asserts `scrollKeysDown === 0`.

### S5-02 / S5-03 — the 278/278 claim, and the test that cannot see the difference (P2)

Wave 13's S5-01 counted **95** missing Python-facing names; r1735 introduced `PY_BINDINGS` and the
archive row says "`PY_BINDINGS` now covers **278/278** bound names … installed by
`installPythonBindings`", and `decisions.md:743–747` says the same. Mechanical diff of the oracle
table against the table (`grb-tmp/audit/wave14/S5` inline script, this session):

```
oracle unique: 278   PY_BINDINGS: 211   missing: 67
missing in GUI/Table families: 0
missing public sample: ActOnPC, AddNewArea, ApplySpell, ChargeSpells, CheckVar, ConsoleWindowLog,
CountEffects, CreateCreature, CreateItem, CreatePlayer, CreateString, DeleteSaveGame, DisplayString,
EndCutSceneMode, EnterGame, EvaluateString, ExecuteString, FillPlayerInfo,
GameControlSetScreenFlags, GameControlSetTargetMode, GameControlToggleAlwaysRun,
GameGetFirstSelectedPC, GameGetReputation, GameGetSelectedPCSingle, GameIsPCSelected, GamePause,
GameSelectPC, GameSelectPCSingle, GameSetExpansion, GameSwapPCs, GetAreaInfo, GetEquippedQuickSlot,
GetGUIFlags, GetGameString, GetItem, GetPartySize, GetPlayerStat, GetSaveGames, GetSlotItem,
GetSpell, GetString, GetSystemVariable, GetToken, GetVar, HardEndPL, HasResource, LoadGame,
LoadMusicPL, LoadTable, MoveToArea, PlayMovie, PlaySound, Quit, QuitGame, SaveCharacter, SaveConfig,
SaveGame, SetFeature, SetFullScreen, SetMasterScript, SetNextScript, SetPlayerStat, SetTimedEvent,
SetToken, SetVar, SpellCast, UpdateVolume
```

`installPythonBindings` (`GUIScript.js:4234–4242`) installs **only** what the object holds
(`for (const [name, impl] of Object.entries(PY_BINDINGS))`), so `svc.ExecuteString`, `svc.GetVar`, `svc.SpellCast`, … are `undefined` under their upstream spelling.
Many of those bodies exist (`createPlayer`, `countEffects`, `spellCast` are exported under camelCase
and reachable through `guiScriptSvc`), so this is the same "surface fidelity, shipped flows
unaffected" class wave 13 rated P2 — but the _documentation is now wrong_, and the pinning test does
not notice: `r1720-python-bindings-gui.test.js:403–419` filters to the internal control families
before asserting (`if (!(name.startsWith("Button_") || … )) continue;`), i.e. it asserts ~211 names
and skips exactly the 67 that are missing. Fix: either complete the table (alias entries that point
at the existing camelCase seams — the table already supports `"name": "camelCaseSeam"`), or correct
the archive row, the r1735 entry and the test's name ("the GUI/Table half" is the honest scope) —
and drop the prefix filter so the claim is enforceable.

### S5-04 — the GUIScript ledger `functions` count was never corrected (P3, STALE)

The S5-03 archive row says the fix produced `functions` 291. The live value is 13:

```
.files["plugins/GUIScript/GUIScript.cpp"] =
  { loc: 13588, functions: 13, kind: "replaced", status: "done", portPercent: 100, round: 1599,
    target: "packages/engine/src/plugins/GUIScript/GUIScript.js", tests: 11 }
```

(`status`, `portPercent` and the `notes` r1735 paragraph _were_ updated, so the row is no longer
self-contradictory — only the count is stale, and the archive overstates.)

### S5-05 — the atlas note describes a Font.cpp bug that is not there (P3, STALE)

`AddGlyph` computes `p = Point(pageXPos - g.pos.x, (pos.y < 0) ? -pos.y : 0)` and
`BlitGlyphToCanvas` starts from `Point blitPoint = p + glyph.pos` (Font.cpp:32). So the bitmap always
lands at `max(0, pos.y)`, and `MapSheetSegment(… Region(pageXPos, (pos.y < 0) ? 0 : pos.y, w, h)…)`
(Font.cpp:107) maps the same row for **both** signs — upstream is consistent, not inconsistent.
The port's `blitGlyphToCanvas` (Font.js:53) starts from `p` alone and never adds `glyph.pos`, which
its `AddGlyph` call site compensates only because `pos.x` is always 0 for every real glyph source
(`CreateGlyphForCharSprite` builds `Point(0, Baseline - spr->Frame.y)`, Font.cpp:199). The net result
is a page whose glyph rows sit at a different offset than upstream's, and identical output. The
recorded deviation ("upstream's mapped rows disagree with its blit row") is false in `decisions.md`
(r1745) and in Font.js:134–139; correcting the note (or porting the `+ glyph.pos` offset) keeps the
next reader from "fixing" a non-bug in the wrong direction.

### S5-06 — `getPalette` colour-key flag (P3, BUG, verified r1744 limb)

`BAMImporter.cpp:280–289` builds the debug palette sprite with `PixelFormat::Paletted8Bit(palette)`,
whose defaults are `hasColorKey = false, key = 0` (`core/Video/Pixels.h:55`). The port
(`BAMImporter.js:227`) passes `PixelFormat.paletted8Bit(this.palette, true, this.compressedColorIndex)`
— a different format (index 0 or the BAM's RLE index becomes a transparent key). Only the debug
accessor and its pin consume it, so the severity is cosmetic, but the fix is not the oracle limb.

### S5-07 / S5-08 — two `GameControl` ctor/draw claims that do not hold (P3)

`willDraw` opens with `if (this.pointerOverWorld) this.updateCursor();` (GameControl.js:2765);
`WillDraw` calls `UpdateCursor()` unconditionally (GameControl.cpp:419). `pointerOverWorld` is set
`true` at GameControl.js:202 and written only by `setPointerOverWorld` (GameControl.js:589), which
`grep -rn setPointerOverWorld` finds **no caller for** anywhere outside the module. The flag is
therefore a dead host seam that reads as an engine law (rule 13's "a stand-in hides engine bugs"),
and if a host ever sets it the cursor freezes.

`edgeScrollOffset` (GameControl.js:225) takes `services.edgeScrollOffset ?? 0` under the comment
`core->config.EdgeScrollOffset`; boot builds the GameControl service bag (`boot.js:3853–3950`) and
never supplies the key, so the engine's value is 0 while the config default is 5
(`InterfaceConfig.js:81`, `configInt("EdgeScrollOffset", …)`). With 0, `mask.expandAllSides(-0)`
leaves the mask equal to the frame and `onGlobalMouseMove` can never set a scroll vector. The host
disables edge scrolling on purpose (`apps/game/main.js:1039–1042`, "TEMP (owner)"), which masks the
defect; wire `edgeScrollOffset: config.EdgeScrollOffset` in boot (or default the ctor to 5) and the
comment stops lying.

### S5-09 — the click lookup gains an argument upstream does not pass (P3)

`PerformSelectedAction` calls `area->GetActor(p, targetTypes & ~GA_NO_HIDDEN)` (GameControl.cpp:2355),
whose signature is `GetActor(const Point&, int flags, const Movable* checker = nullptr)`
(Map.cpp:1922). `GameControl.js:2254–2258` passes `this.getMainSelectedActor()` as the checker with a
comment explaining the intent (keep the hover self-filter on the click path). It is a coherent
change and it is documented _in the code_, but it is an invented engine behaviour (rule 11) and it is
absent from `decisions.md`. Verify the intent against `Scriptable::ValidTarget`'s `GA_NO_SELF` use in
the _hover_ path (`GameControl.cpp:1334–1336`) before keeping it; otherwise drop the third argument.

### S5-10 — `DrawCursor` window still short (P3, STALE)

`WindowManager.cpp:499` opens `DrawCursor`, `:501–503` is the `MOUSE_NO_CURSOR` guard (matches the
r1744 text), and the closing brace is at `:529` — the comment (WindowManager.js:484) still says
`:499–527`. The _substantive_ S5-18 claim is now correct: the only `DrawCursor(cursorPos)` call site
is `:494`, inside `DrawMouse` (`:478–497`).

### S5-11 — overlay alpha is not feature-gated (P3, future game)

`TileOverlay::DrawOverlay` (TileOverlay.cpp:75) selects `HALFTRANS` only when
`HasFeature(GFFlags::LAYERED_WATER_TILES)` and, in the other branch, blends the _base_ animation as
the mask (":88–92"). `AreaView.js` bakes `alpha: OVERLAY_ALPHA` unconditionally and always uses the
WED cell's secondary index as the mask. Correct for BG2:EE (`LAYERED_WATER_TILES` is set), wrong for
BG1 tilesets — a recorded-vs-unrecorded gap for the next game target.

### S5-12 — kerning underflow in `stringSizeWidth` (P3, BUG, medium)

`Font::StringSizeWidth` keeps `ieWord chrW` and subtracts the kerning into it (Font.cpp:551–555), so
an offset larger than the advance wraps mod 65536; `Font.js:338` subtracts in plain JS integers.
`stringSize` in the same file does model the wrap (`(advance - …) & 0xffff`, Font.js:370–374), so the two
metric functions disagree with each other. No real BAM font reaches the wrap; a TTF host kerning
table with a negative offset could.

### S5-13 — host raster bake inside engine core (P3, placement)

`core/Video/AreaView.js` composes `ARE → WED → TIS` into an `RgbaSurface` for the host, keeps an
animated-water table "so the host re-composites them at 15 fps" and returns host hit-test records;
its header's oracle is `core/TileOverlay.cpp`, but it also carries searchmap/lightmap/entity work that
belongs to `AREImporter`/`Map`, while the engine's own law is `Map.drawMap` (`GameControl.js:734`).
It is live (27 test files + `apps/game/main.js`), was named in no wave-10..13 report, and has no
`decisions.md` entry since round 1512: either declare it as an interim host seam with a retirement
condition, or move it out of `core/Video/`.

## 5. Wave-13 fix-verification tally (this slice's 19 rows)

| Row                        | Fix present?                                            | Matches the oracle limb?                                          | Test adequate?                   |
| -------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------- |
| S5-01 bindings             | yes (`PY_BINDINGS`)                                     | **no — 67/278 missing** (S5-02)                                   | **no** (S5-03)                   |
| S5-02 deviation record     | yes (`decisions.md:734`)                                | **no** — repeats the 278/278 claim                                | —                                |
| S5-03 ledger row           | partial                                                 | **no** — `functions` still 13 (S5-04)                             | —                                |
| S5-04 `FNT.js`             | yes (moved to `_archive_/fnt/`)                         | yes                                                               | moved with it                    |
| S5-05 `TTFFontManager`     | yes (`import`/`close`/`getFont`)                        | yes (`:37–151`); the async `getFont` is awaited by `boot.js:1821` | not inspected                    |
| S5-06 glyph atlas          | yes                                                     | code yes, **recorded justification wrong** (S5-05)                | `font-render` kept; not re-run   |
| S5-07 `getGlyph` fallback  | yes (dense walk, Font.js:313–320)                       | yes (`:235–244`)                                                  | claimed; not inspected           |
| S5-08 exclusion jump       | yes (`jumped` + one-line advance)                       | yes (`:140–145`)                                                  | not inspected                    |
| S5-09 degenerate exclusion | yes (WARNING + untrimmed line)                          | matches the recorded rule-21 intent                               | not inspected                    |
| S5-10 `LOWER_LABEL_TEXT`   | yes (`setLabelFeatureProvider`, `Interface.js:2344`)    | yes                                                               | not inspected                    |
| S5-11 hotkey log           | yes (`EventMgr.js:364–369`)                             | yes, rule-12 addition marked                                      | yes (`r1433-eventmgr-touch-log`) |
| S5-12 BAM accessors        | yes (`getCycleCount`, `getPalette`, `allowCompression`) | mostly; `getPalette` format differs (S5-06)                       | yes (`bam.test.js`)              |
| S5-13 CHU link-id contest  | yes (code + `decisions.md`)                             | yes (`CHUImporter.cpp:283,345`)                                   | —                                |
| S5-14 CHU font order       | yes (code + `decisions.md`)                             | yes (`:267–281`)                                                  | —                                |
| S5-15 `willDraw` branch    | yes (documented, `Window.js:213` can answer `false`)    | yes (`View.cpp:237–252`, `Window.cpp:170–179`)                    | `gui-window-buffers` claimed     |
| S5-16 `ViewInterfaces`     | yes (folds named)                                       | yes                                                               | —                                |
| S5-17 name-table test      | yes                                                     | **partial** — prefix filter (S5-03)                               | inadequate                       |
| S5-18 cursor cites         | yes                                                     | call site correct; definition window 2 lines short (S5-10)        | —                                |
| S5-19 `Console` cite       | yes (`Console.cpp:14`)                                  | yes                                                               | —                                |

**Tally: 19 rows checked · 14 fixes correct · 4 wrong or overstated (S5-01, S5-02, S5-03, S5-06) ·
2 tests judged inadequate or mis-scoped (S5-17/S5-01 cluster) · 9 tests asserted-but-not-inspected.**

## 6. Coverage table

Depth: **D** = read line-by-line against the oracle, branch by branch; **S** = function-level
export-vs-method scan + oracle cites + targeted branch checks; **M** = mechanical only (name census +
cite scan). "w13" = the wave-13 row that touched the file (`—` = **first coverage since wave 9**).

| File                                                                                                                                                                                                                                                                     | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Verdict                                                                                                      | w13            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------- |
| `core/GUI/GameControl.js`                                                                                                                                                                                                                                                | **D** (input law: `onMouseDown/Drag/Up`, `onMouseOver`, `updateCursor`, `tooltipText`, `onKeyPress/Release`, `applyKeyScrolling`, `selectActor`, `makeSelection`, `selectionRect`, `initFormation`, `getFormationPoint/Points/Offset`, `commandSelectedMovement`, `createMovement`, `performSelectedAction`, `performActionOn`, `tryToCast(+actor)`, `handle*`, `willDraw`, `drawSelf`, `shouldTriggerWorldMap`, `onGlobalMouseMove`, `onMouseWheelScroll`, `scaleViewport`; all 42 `services.*` seams diffed against `boot.js`) | S5-01, S5-07, S5-08, S5-09; rest ✅ (see §7)                                                                 | not deep-read  |
| `core/CharAnimations.js`                                                                                                                                                                                                                                                 | **D** for `getAnimation` (all four switches), `getActorPartCount`/`getTotalPartCount`/`getZOrder` + both z-order tables, `setupPaperdollColours`, `setupRGBModification`, `applyMod`, `getPartPalette`, `ninePalette`, `addSixSuffix`, `addNFSuffix`, `checkColorMod`; **S** for the remaining ~20 `add*Suffix` bodies                                                                                                                                                                                                           | ✅ PARITY in the read limbs (incl. the upstream `+`-vs-`*` quirk in pulsed BRIGHTEN, kept)                   | S5 tables only |
| `core/GUI/TextSystem/Font.js`                                                                                                                                                                                                                                            | **D** — atlas (`addGlyph`, `blitGlyphToCanvas`, `draw`, `dumpToScreen`, `#grow`), `createGlyphIndex/ForCharSprite/AliasForChar`, `find/getGlyph`, `stringSize`, `stringSizeWidth`, `renderLine`, `renderText`, `print`                                                                                                                                                                                                                                                                                                           | S5-05, S5-12; atlas otherwise ✅                                                                             | S5-06/07       |
| `core/GUI/TextSystem/TextContainer.js`                                                                                                                                                                                                                                   | **D** for `layoutContentsFrom`'s exclusion pass (S5-08/S5-09 fix verification); **M** remainder                                                                                                                                                                                                                                                                                                                                                                                                                                  | ✅                                                                                                           | S5-08/09       |
| `core/GUI/WindowManager.js`                                                                                                                                                                                                                                              | **D** `drawWindows` vs `:624–727` (+ spec §"composition"), `drawMouse`/`drawCursor` cites                                                                                                                                                                                                                                                                                                                                                                                                                                        | S5-10 only                                                                                                   | S5-18          |
| `core/GUI/Window.js`                                                                                                                                                                                                                                                     | **D** `willDraw`/`didDraw` vs `:170–213`; **S** remainder                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | ✅                                                                                                           | —              |
| `core/GUI/View.js`                                                                                                                                                                                                                                                       | **S** — draw order re-read at the r1744 hunk (`needsDraw` before `willDraw`, subviews always, `didDraw`)                                                                                                                                                                                                                                                                                                                                                                                                                         | ✅                                                                                                           | S5-15          |
| `core/GUI/EventMgr.js`                                                                                                                                                                                                                                                   | **S** — hotkey refusal verified (S5-11)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | ✅                                                                                                           | S5-11          |
| `core/GUI/Label.js`                                                                                                                                                                                                                                                      | **S** — feature-provider fix verified                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | ✅                                                                                                           | S5-10          |
| `core/GUI/Console.js`                                                                                                                                                                                                                                                    | **S** — ctor cite verified                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ✅                                                                                                           | S5-19          |
| `core/GUI/ViewInterfaces.js`                                                                                                                                                                                                                                             | **S** — fold note read against `ViewInterfaces.h`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | ✅                                                                                                           | S5-16          |
| `core/GUI/Button.js`, `TextArea.js`, `ScrollBar.js`, `ScrollView.js`, `Slider.js`, `Tooltip.js`, `MapControl.js`, `WorldMapControl.js`, `TextEdit.js`, `Progressbar.js`, `GUIAnimation.js`, `GUIFactory.js`, `GUIScriptInterface.js`, `GameControlDefs.js`, `Control.js` | **M** this wave (wave 13 read Control D and the rest S; nothing changed in r1744–1747 except `ViewInterfaces`/`Console`/`WindowManager` notes)                                                                                                                                                                                                                                                                                                                                                                                   | no new gap found                                                                                             | S5-10..S5-19   |
| `core/GUI/TextSystem/GemMarkup.js`                                                                                                                                                                                                                                       | **M**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | ✅                                                                                                           | —              |
| `core/FontManager.js`                                                                                                                                                                                                                                                    | **D** (12-line oracle; `ID`/`getFont` abstract)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ✅                                                                                                           | —              |
| `core/Orientation.js`                                                                                                                                                                                                                                                    | **D** — every helper vs `Orientation.h:18–159`, incl. `GetOrient`'s `fmod`/`float_t` and `GetNextFace`                                                                                                                                                                                                                                                                                                                                                                                                                           | ✅                                                                                                           | —              |
| `core/Geometry.js`                                                                                                                                                                                                                                                       | **D** for `rotatePoint`/`distance`/`angleFromPoints` surface; **M** rest                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ✅                                                                                                           | —              |
| `core/KeyMap.js`                                                                                                                                                                                                                                                         | **D** — `resolveKey`/`resolveName`/`lookupFunction` vs `KeyMap.cpp:96–125` (`StringMap.get` returns `null`, so the `=== null` guard is correct)                                                                                                                                                                                                                                                                                                                                                                                  | ✅                                                                                                           | —              |
| `core/Sprite2D.js`                                                                                                                                                                                                                                                       | **S** — census: `UnlockSprite` (no-op virtual) and `GetColorKey` absent, `format.ColorKey`/`setColorKey`/`hasColorKey` present → false positives                                                                                                                                                                                                                                                                                                                                                                                 | ✅                                                                                                           | —              |
| `core/SpriteSheet.js`                                                                                                                                                                                                                                                    | **S** — header-only upstream; the atlas consumes `mapSheetSegment`                                                                                                                                                                                                                                                                                                                                                                                                                                                               | ✅                                                                                                           | —              |
| `core/Polygon.js`                                                                                                                                                                                                                                                        | **S** — `Count`/`Get                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | SetPolygonFlag`are the public`vertices`/`wallFlag`fields (used by`WEDImporter.js:413–418`) → false positives | ✅             | —   |
| `core/Region.js`, `RGBAColor.js`, `Bitmap.js`, `ImageMgr.js`, `ImageFactory.js`, `ImageWriter.js`, `PalettedImageMgr.js`, `Palette.js`                                                                                                                                   | **M** (name census + cites)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | no gap found                                                                                                 | —              |
| `core/Animation.js`, `AnimationFactory.js`, `Particles.js`, `VEFObject.js`, `ScriptedAnimation.js`, `Avatars.js`, `Paperdoll.js`                                                                                                                                         | **M** this wave (wave 13 S; `ScriptedAnimation`'s `for(;;)` re-scanned, still bounded by `incrementPhase`)                                                                                                                                                                                                                                                                                                                                                                                                                       | no new gap found                                                                                             | —              |
| `core/Video/AreaView.js`                                                                                                                                                                                                                                                 | **S** — overlay pass + door/secondary art read against `TileOverlay.cpp:21–93`; the rest mechanical                                                                                                                                                                                                                                                                                                                                                                                                                              | S5-13, S5-11                                                                                                 | **—**          |
| `plugins/CHUImporter/CHUImporter.js`                                                                                                                                                                                                                                     | **S** — the two recorded contests read at the sites (S5-13/S5-14 fix verification)                                                                                                                                                                                                                                                                                                                                                                                                                                               | ✅                                                                                                           | S5-13/14       |
| `plugins/BAMImporter/BAMImporter.js`                                                                                                                                                                                                                                     | **D** for `getCycleCount`/`getPalette`/`getAnimationFactory` vs `:250–289`                                                                                                                                                                                                                                                                                                                                                                                                                                                       | S5-06                                                                                                        | S5-12          |
| `plugins/BAMImporter/BAMFontManager.js`                                                                                                                                                                                                                                  | **D** — `GetFont` vs `:34–100` (numeric vs 16-cycle chr map, baseline/line-height, alias reuse, STATES fix-up)                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ (palette applied before the atlas, so `bytesPerPx = 4` holds)                                             | —              |
| `plugins/MOSImporter/MOSImporter.js`                                                                                                                                                                                                                                     | **S** — `Blit`/`GetSprite2Dv1/v2` folded into `decode()`/`getSprite2D()`                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ✅ fold                                                                                                      | —              |
| `plugins/BMPImporter/BMPImporter.js`, `BMPWriter.js`, `PNGImporter.js`, `PLTImporter.js`                                                                                                                                                                                 | **M** (census: BMP `Read8To8`, PNG `Close` absent — both folds/no-ops; BMPWriter `PutImage` present)                                                                                                                                                                                                                                                                                                                                                                                                                             | no gap found                                                                                                 | —              |
| `plugins/TTFImporter/TTFFontManager.js`                                                                                                                                                                                                                                  | **S** — `import`/`close`/`getFont` verified (S5-05 fix)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | ✅                                                                                                           | S5-05          |
| `plugins/TTFImporter/TTFFont.js`, `Freetype.js`                                                                                                                                                                                                                          | **M**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | ✅                                                                                                           | —              |
| `plugins/GUIScript/GUIScript.js`                                                                                                                                                                                                                                         | **S** — `PY_BINDINGS` diffed against the 278-name oracle table; `installPythonBindings` read                                                                                                                                                                                                                                                                                                                                                                                                                                     | S5-02                                                                                                        | S5-01/02/03/17 |
| `packages/engine/test/r1720-python-bindings-gui.test.js`                                                                                                                                                                                                                 | **D** — the oracle-gated assertion read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | S5-03                                                                                                        | S5-17          |

## 7. Verified clean (checked against the oracle this session)

- **`GameControl` input law, branch by branch** — `OnMouseDown` (float-menu `RunFunction` gating,
  ALT rotate + `repeats != 2`), `OnMouseDrag` (`ModState`, `int` truncation in `furtherAwayFromZero`,
  the `overMe`/target-mode bail), `OnMouseUp` (the `tryToRun` shift gate _inside_ the
  `HAS_FLOAT_MENU` branch as upstream has it, `ActionLevel`, the cursor→target-mode table,
  `MakeSelection`, the door/container/travel pre-move, `saneCursor`, PST `CTRL` vs BG2 `SHIFT`),
  `OnMouseOver` (`EA_CONTROLLED`/`ValidTarget`/`IsVisible`, `GA_NO_SELF`, `IE_NOCIRCLE`),
  `UpdateCursor` (every limb, incl. `STATE_CANTMOVE ^ STATE_SLEEP` and the `Pick`/`Stealth` tail),
  `TooltipText` (party HP, `ONSCREEN_TEXT` separator, the `3/4`,`1/2`,`1/3` injury bands),
  `OnKeyPress` (`'0'`/`'-'` half-party selection, `'7'/'8'/'9'` pairs, `' '` pause, `'='`,
  `mod << 20`), `selectActor` (`type = -1`), `SelectionRect`, `CommandSelectedMovement`
  (`IF_PST_WMAPPING` 0x8000, `NIDSpecial2`), `CreateMovement` (`MAX_TRAVELING_DISTANCE/10`),
  `PerformActionOn` (all six ACT_* limbs), `TryToCast`/`#tryToCastActor` (`UI_SILENT`,
  `UI_NOAURA|UI_NOCHARGE`, the `spellCount >= 1000` aura sentinel), `ShouldTriggerWorldMap`,
  `DrawSelf`, `WillDraw`'s AlwaysCenter/scroll-cursor limbs, `ScaleViewport`,
  `OnMouseWheelScroll` (`Zoom Lock`, 27 steps), `HandleActiveRegion`.
- **Formation math** (`GameControl.cpp:131–239`): `rotatePoint` truncation, the `0.75` isometric
  squash applied before `origin`, `stepVec` growth, the 4-sweep give-up returning `origin`,
  `PASSABLE|ACTOR` = `1|192` (verified against `PATH_MAP_FLAGS`/`TileProps.h:25–40`).
- **`CharAnimations::GetAnimation`** — both stance-switch tables, `MaybeOverrideStance`,
  `lastFrameOnly`, the four-cycle cached fast path, the part loop, the per-part palette copy, the
  Once/`playReversed` flags, `Orient > 8` mirroring, and all four storage strategies (swap vs pair
  vs all-orientations vs the PST stance split). `GetZOrder` + `zOrder_Mirror16[16][4]` /
  `zOrder_8[8][4]` / `{1,0}` verified element-for-element.
- **Paperdoll colour law** (`SetupPaperdollColours`, `CharAnimations.cpp:2928–2986`): the seven
  12-colour gradients at `0x04 + idx*12`, all nine `copy8` slots, `0x90..0xA8` (3×8), `0xB8..0xFF`
  (9×8), `buffer[1]` shadow, and the `GetPalette16(uint8_t)` truncation the `& 0xff` reproduces.
- **`applyMod` / `SetupRGBModification`** — every range and clamp, including upstream's
  `src.r + (256*256 + …)` in the pulsed BRIGHTEN limb (kept and commented).
- **Glyph atlas drawing law** (`Font.cpp:124–167` ↔ `Font.js:192–211`): the four blit cases, the
  `fg != ColorBlack && font->palette` optimisation, the inverted-sheet swap, and `DumpToScreen`.
- **`Font::RenderLine`/`RenderText`/`Print`** — the `currChar > AtlasIndex.size()` off-by-one kept,
  `!pixels` skip, per-glyph kerning subtract, the line-intersect `done` break, the offscreen
  `linePoint.x = lineSize.w` fast path, the alignment rewind loop, the `linePos == 0` stop, the
  trailing-newline `dp.y` bump.
- **Draw order** (`WindowManager.cpp:624–730` ↔ `WindowManager.js:318–440`): HUD clear, game window
  first with the scale buffer, `fadeColor` as one BLENDED screen rect, back-to-front loop, modal
  deferred with `drawFrame ||= !Borderless`, front-window-only occlusion with `needsDraw`, the
  smaller-than-screen frame rule, `pushDrawingBuffer(hud)`, modal shadow `HALFTRANS` then the modal
  blit, `DrawWindowFrame`, the `DebugMode::WINDOWS` outset rects, `DrawMouse`, clip reset.
- **`Orientation.js`** (whole file, incl. `GetOrient`'s `fmod`/`float_t` chain and `OrientedOffset`).
- **CHU/BAMFontManager/BMPWriter/KeyMap/FontManager** as listed in the coverage table.
- Cite check: `scripts/check-oracle-cites.mjs` → **17309 cites, no stale ranges** (run this session).
- Rule 14: zero DOM vocabulary across the 64 scope files (`scan.mjs`); the `window`/`document`
  hits are the GUI `Window` object and local names. No `catch {}` without a log in scope; the three
  `while(true)`/`for(;;)` loops are the upstream shapes with progress arguments (wave 13's analysis
  re-confirmed for `TextContainer`'s two).

## 8. Could not verify

- `core/GUI/Button.js` (881), `TextArea.js` (839), `ScrollBar.js`, `ScrollView.js`, `Slider.js`,
  `Tooltip.js`, `MapControl.js`, `WorldMapControl.js`, `GUIAnimation.js` — censused, not read this
  wave; wave 13 also stopped at **S** for them. A branch-level defect inside them would still be
  invisible. Highest-risk unread limbs: `Button::SetEvent`/`OnAction` type matrix,
  `TextArea::UpdateState` option indexing, `ScrollBar` trough hit-testing, `MapControl`
  note/marker law.
- `core/CharAnimations.js`'s remaining `add*Suffix` bodies (~20, ~900 loc) — only `addSixSuffix`,
  `addNFSuffix`, and the masked `CycleOffset` sites were compared branch by branch; the rest is a
  name census plus spot reads of the cycle arithmetic. `getShadowAnimation`, `setupColors`,
  `pulseRGBModifiers` and `lockPalette` were read in the port but only skimmed against the oracle.
- `core/Animation.js` / `AnimationFactory.js` frame-vs-cycle advance — mechanical only this wave.
- `core/Particles.js`, `VEFObject.js`, `ScriptedAnimation.js`, `FogRenderer.js` (out of this wave's
  scope list but adjacent), `Palette.js`'s `applyPalette` rounding — mechanical only.
- The 278-name table diff is mechanical; I did **not** verify that each of the 211 present entries
  resolves to a working seam (the `r1720` test's second assertion does that, and I read it, not ran
  it — the gate is the coordinator's).
- Host-side projection (`apps/game/**`) is out of scope; where a finding depends on it
  (`S5-07`, `S5-08`, `S5-13`) the host line is cited and the engine claim is what is judged.
