# S5 — the GUI engine, its controls/windows/fonts/input, animation & render law, the image/CHU/BAM/font plugins, and the Python-bridge surface

Wave-17 parity audit · 2026-12-08 · slice S5 · verification only (no engine/test/docs edit; AGENTS.md rule 20).

**Tree state.** Started at `git rev-parse --short HEAD` = **44c07ab9 (r2175)** with the announced uncommitted
WIP on top (`core/GUI/GameControl.js` + `core/Scriptable/Scriptable.js` AddAction string-overload fix,
its tests, a `decisions.md` trim and the regenerated `port-status.md`/`port-manifest.json`). **The WIP was
committed mid-audit as `6e79864a` ("AddAction's string overload, and the decision log put back together")**;
from that point the tree was clean at `6e79864a`. The audited content is byte-identical either way (the
commit contains exactly the WIP — `git diff --stat 44c07ab9..HEAD` = the nine announced files), so every
line number below is valid for both states. The WIP is audited as-is and its result is in §5.
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`, cited relative to
`gemrb/`. Method: `grb-tmp/audit17/BRIEF.md` §Method 1–5; project law `AGENTS.md`; error families
`docs/engine/verification/lessons-learned.md`.

**Scope (files I owned, 60 engine files).**

- `core/GUI/`: `Button` `Console` `Control` `EventMgr` `GUIAnimation` `GUIFactory` `GUIScriptInterface`
  `GameControl` `GameControlDefs` `Label` `MapControl` `Progressbar` `ScrollBar` `ScrollView` `Slider`
  `TextArea` `TextEdit` `Tooltip` `View` `ViewInterfaces` `Window` `WindowManager` `WorldMapControl` +
  `TextSystem/{Font,GemMarkup,TextContainer}` (26)
- `core/` render/animation: `CharAnimations` `Animation` `AnimationFactory` `Avatars` `Bitmap` `FontManager`
  `ImageFactory` `ImageMgr` `ImageWriter` `Palette` `PalettedImageMgr` `Paperdoll` `Particles`
  `ScriptedAnimation` `Sprite2D` `SpriteSheet` `VEFObject` `GlobalTimer` (18)
- `plugins/GUIScript/`: `GUIScript.js` (the Python surface) (1)
- `plugins/`: `CHUImporter` `BAMImporter` (+`BAMFontManager`) `PLTImporter` `TTFImporter/{TTFFont,TTFFontManager,Freetype}`
  `MOSImporter` `BMPImporter` `PVRZImporter` `BMPWriter` `PNGImporter` (15)

Out of slice (referenced as provider/caller only): `GUIScripts/**` (S6), `core/Video/AreaView.js` (S2),
`boot.js` (S1 — every `boot.js` line quoted here is a **joint** finding with S1, supplier location given),
`apps/game/**` hosts.

---

## §1 Verdict

**This slice is still a faithful port at the level of law, and the wave-16 defects are all really fixed**
(the six archived S5 rows I re-checked are genuinely closed, §5). The r1931–r1947 per-body citation pass holds
up on every body I re-derived: I read ~15 `core/GUI` bodies against their cited oracle spans and found no
wrong-function or wrong-range cite; the only live cite drift left in the slice is the five `GameControl.h`
accessor cites that `--strict-names` reports and the open GUI-5 row already owns (§5).

**The dominant failure class is still the supply side of the Python bridge — the same family as wave-16's
W16-S5-04, one layer further out.** The 278-name table is again an exact set match (219 + 60 = 279 entries,
`GetSprite` duplicated upstream; 0 missing, 0 invented), and all 64 string aliases resolve. But the object
the bindings are installed on (`guiScriptSvc`) is not the object ~18 of the binding bodies were written
against (the separate `guiScript` bag): **seven non-optional `gs.<seam>` reads throw `TypeError`** (an eighth, `getResourceDirectory`, is
`if`-guarded and degrades to a logged refusal), and one of them is on a default-BG2 path — `svc.UseItem(...)` from `GUIScripts/InventoryCommon.js:1009,1060` dies on
`gc.setupItemUse` before any cursor is armed (W17-S5-01). Eleven more reads are `?.`-guarded and therefore
_silently_ dead, including all seven `gs.log?.(...)` refusals in `spellCast`/`useItem` (W17-S5-02).

**Two smaller undocumented edits sit in the window/text law**: `CloseWindow` now ends an in-flight drag
(W17-S5-03) and `TextArea.setScrollbar` grew a null branch upstream cannot reach (W17-S5-04). Everything else
I read — `WindowManager`'s draw/hit-test/z-order/focus machine, `TextContainer`'s layout+cursor+edit law,
`ScriptedAnimation` in full, `CharAnimations`' stance/cycle/paperdoll selection, `GUIAnimation`, `Label`,
`ScrollBar`, the WIP AddAction fix — matches the oracle line for line.

Residual risk is concentration, not breadth: `GameControl.js` (2 943 loc) beyond the input/WIP hunks,
`CharAnimations.js` beyond the selection law, and the ten control bodies nobody has ever deep-read (§6).

---

## §2 Coverage

Legend — **D** deep (branch-by-branch against the oracle, every body opened), **M** medium (the file's law
bespoke parts read, the rest census/cite-checked), **C** mechanical only (method census + cite check).
`defs` = distinct `Class::method(` definitions in the oracle TU; `miss` = names with no port counterpart
after folds. Census script: `grb-tmp/audit17/census-s5.mjs` (parked, read-only).

### core/GUI (26 files)

| Engine file                            | Oracle                        | defs / miss                         | Depth       | Result                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------- | ----------------------------- | ----------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/GUI/WindowManager.js`            | `WindowManager.cpp` (807)     | 29 / 0                              | **D**       | All 1 076 lines both sides. `DrawWindows`/`DrawMouse`/`DrawCursor`/`DrawTooltip`/`DrawWindowFrame`/`NextEventWindow`/`DispatchEvent`/`OrderRelativeTo`/`FocusWindow`/`CloseWindow` faithful; **W17-S5-03** (CloseWindow cancels tracking). §5 lists the equivalences proved                                              |
| `core/GUI/Window.js`                   | `Window.cpp` (737)            | 46 / 0 (8 renamed, cited)           | M           | `hitTest`, `dispatchEvent` mouse/touch/controller machine, `onMouseLeave`, `onMouseDrag`, `cursor`, `tooltipText`, `setFrame`/`flagsChanged` read against `Window.cpp:326–345,350–470,485–616,656–671` — faithful                                                                                                        |
| `core/GUI/View.js`                     | `View.cpp` (966)              | 77 / 0 (3 inline/ctor)              | M           | `hitTest`/`subviewAt`/`convertPoint*`/`convertRegion*`/`setFrame*`/`resizeSubviews`/`DragOp` read; `convertPointFromWindow`'s root behaviour differs from `View.cpp:329–336` but is the **documented** law (`mechanics/interface/window-drawing.md:48–67`) → §5                                                          |
| `core/GUI/Control.js`                  | `Control.cpp` (352)           | 27 / 0                              | C           | census + the `dragCursor`/`tracksMouseDown`/`Control::DragOp` ctor pair spot-checked                                                                                                                                                                                                                                     |
| `core/GUI/Button.js`                   | `Button.cpp` (724)            | 35 / 0                              | M           | `drawSelf` read line-by-line vs `Button.cpp:107–240` (state matrix, CLIPPING overlay, animation offsets) — faithful; rest census                                                                                                                                                                                         |
| `core/GUI/TextArea.js`                 | `TextArea.cpp` (753)          | 47 / 4 (inline class)               | M           | `setScrollbar` (W17-S5-04), `updateStateWithSelection`, `queryText` region read; `SpanSelector` read at the class level; edit bodies via TextContainer                                                                                                                                                                   |
| `core/GUI/TextSystem/TextContainer.js` | `TextContainer.cpp` (1 010)   | 40 / 0                              | **D**       | `layoutContentsFrom`, `insertContentAfter`, `removeContent`/`eraseContent*`, `layoutAtPoint`, `contentRegionForRect`, `sizeChanged`, `subviewAdded`, `moveCursorToPoint`, `onKeyPress`, `insertText`/`deleteText`/`findContentForChar`/`advanceCursor`, `drawSelf`/`drawContents`/`findCursorRegion` — all faithful (§5) |
| `core/GUI/TextSystem/Font.js`          | `Font.cpp` (667)              | 15 / 0                              | C           | census (wave-16 deep read re-checked by the S5-07 fallback row)                                                                                                                                                                                                                                                          |
| `core/GUI/TextSystem/GemMarkup.js`     | `GemMarkup.cpp` (251)         | free functions                      | C           | census only                                                                                                                                                                                                                                                                                                              |
| `core/GUI/Label.js`                    | `Label.cpp` (72)              | 5 / 0                               | **D**       | every body vs `Label.cpp:18–72` (ctor order, alignment metric flags, LOWER_LABEL_TEXT gate) — faithful                                                                                                                                                                                                                   |
| `core/GUI/GUIAnimation.js`             | `GUIAnimation.cpp` (84)       | free functions                      | **D**       | `ColorCycle::advanceTime`/`blend`, `PointAnimation`/`ColorAnimation`/`SpriteAnimation` vs `GUIAnimation.cpp:10–82` — faithful                                                                                                                                                                                            |
| `core/GUI/ScrollBar.js`                | `ScrollBar.cpp` (264)         | 15 / 0                              | M           | `onMouseDown`/`onMouseDrag`/`onMouseUp`/`onKeyPress`/`onMouseWheelScroll` vs `ScrollBar.cpp:160–262` incl. the slider-frame mutation fold — faithful                                                                                                                                                                     |
| `core/GUI/ScrollView.js`               | `ScrollView.cpp` (402)        | 25 / 1 (`ContentView::SizeChanged`) | M           | the `SizeChanged`→`setFrame` fold is documented at `ScrollView.js:56–66`; clamps differ only for a negative size (§5)                                                                                                                                                                                                    |
| `core/GUI/GameControl.js`              | `GameControl.cpp` (2 930)     | 86 / 0                              | M (partial) | WIP hunks (`:641`, `:1159`, `:1453`, `:1489`) + the cheat-key/input region read vs `GameControl.cpp:985–995,1028–1036,2088–2096,2445–2452,704–824`; ~2 300 lines beyond them **not** read → §6                                                                                                                           |
| `core/GUI/Tooltip.js`                  | `Tooltip.cpp` (128)           | 7 / 0                               | M           | `TextSize` (W16-S5-06 fix) verified; `maxTextSize`/`update`/`draw` spot checks                                                                                                                                                                                                                                           |
| `core/GUI/EventMgr.js`                 | `EventMgr.cpp` (535)          | 21 / 0 (6 module fns)               | M           | `EventType` numbering, mask exports and the input statics read vs `EventMgr.h:153–210` — exact; rest wave-16 verified                                                                                                                                                                                                    |
| `core/GUI/Console.js`                  | `Console.cpp` (165)           | 9 / 0                               | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/Progressbar.js`              | `Progressbar.cpp` (95)        | 6 / 0                               | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/Slider.js`                   | `Slider.cpp` (158)            | 8 / 0                               | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/TextEdit.js`                 | `TextEdit.cpp` (140)          | 10 / 0                              | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/MapControl.js`               | `MapControl.cpp` (378)        | 17 / 0                              | C           | census (DBG-1 row verified in the ledger, §5)                                                                                                                                                                                                                                                                            |
| `core/GUI/WorldMapControl.js`          | `WorldMapControl.cpp` (329)   | 11 / 0                              | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/GUIFactory.js`               | `GUIFactory.cpp` (25)         | 1 / 0                               | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/GUIScriptInterface.js`       | `GUIScriptInterface.cpp` (89) | free functions                      | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/GameControlDefs.js`          | `GameControlDefs.h`           | n/a                                 | C           | census                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/ViewInterfaces.js`           | `ViewInterfaces.h`            | n/a                                 | C           | census                                                                                                                                                                                                                                                                                                                   |

### core render / animation (18 files)

| Engine file                                                                                  | Oracle                        | defs / miss                    | Depth | Result                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/ScriptedAnimation.js`                                                                  | `ScriptedAnimation.cpp` (746) | 28 / 0                         | **D** | **Every one of the 758 lines read** vs the oracle: `cTypes`, `PrepareAnimation`, `LoadAnimationFactory`, the VVC ctor field-by-field (incl. the `seq3>=0` 0-indexed fixup and the loop-sound fallback `:275–278`), `UpdatePhase`/`IncrementPhase`/`UpdateDrawingState`/`Draw`/`UpdateSound`/`StopSound`, palette methods, `DrawingRegion`, `DetachTwin` — faithful (§5) |
| `core/CharAnimations.js`                                                                     | `CharAnimations.cpp` (3 030)  | 59 / 0                         | M     | `getAnimation` (stance substitution, auto-switch table, `lastFrameOnly`, per-part loop, palette block, per-orientation storage switch), `maybeOverrideStance`, `ninePalette`, `AddFF2Suffix`, `setupPaperdollColours` read; the 11 suffix builders and shadow/palette bodies census only → §6                                                                           |
| `core/Animation.js`                                                                          | `Animation.cpp` (194)         | 11 / 0                         | C     | census (wave-16 deep read, unchanged +2 lines)                                                                                                                                                                                                                                                                                                                          |
| `core/AnimationFactory.js`                                                                   | `AnimationFactory.cpp` (73)   | 5 / 0                          | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GlobalTimer.js`                                                                        | `GlobalTimer.cpp` (280)       | — / 0                          | M     | read the +41-line diff since wave 16 (Region/Point copy-before-store law) — a real lesson-42 fix, §5                                                                                                                                                                                                                                                                    |
| `core/Particles.js`                                                                          | `Particles.cpp` (330)         | 7 / 0                          | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/VEFObject.js`                                                                          | `VEFObject.cpp` (290)         | 13 / 0                         | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/Palette.js`                                                                            | `Palette.cpp` (107)           | 11 / 3 (ctor, `cbegin`/`cend`) | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/Sprite2D.js`                                                                           | `Sprite2D.cpp` (141)          | 10 / 0                         | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/SpriteSheet.js`                                                                        | `SpriteSheet.h`               | n/a                            | C     | census                                                                                                                                                                                                                                                                                                                                                                  |
| `core/Bitmap.js`                                                                             | _(no oracle .cpp)_            | n/a                            | C     | port type, honest header                                                                                                                                                                                                                                                                                                                                                |
| `core/Avatars.js`                                                                            | _(no oracle file)_            | n/a                            | C     | documented fold                                                                                                                                                                                                                                                                                                                                                         |
| `core/Paperdoll.js`                                                                          | _(no oracle file)_            | n/a                            | M     | read: delegates to `setupPaperdollColours` (verified in CharAnimations) + the BMP row-palette loader — faithful                                                                                                                                                                                                                                                         |
| `core/FontManager.js` `ImageMgr.js` `ImageFactory.js` `ImageWriter.js` `PalettedImageMgr.js` | same-named TUs                | 0–2                            | C     | census                                                                                                                                                                                                                                                                                                                                                                  |

### plugins (16 files)

| Engine file                                                    | Oracle                                               | Depth             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugins/GUIScript/GUIScript.js` (4 752)                       | `GUIScript.cpp` (13 587)                             | M (surface **D**) | **278/278 names exact** (219 `GemRBMethods` + 60 `GemRBInternalMethods`, `GetSprite` duplicated upstream); 64 aliases, 0 unresolved; 8 highest-traffic bindings read (`Control_SetText`, `Control_SetStatus`, `Control_SetValue`, `View_GetFrame`, `View_SetEventProxy`, `View_Focus`, `View_SetFlags`, `View_AddSubview`) + `spellCast`/`useItem`/`consolidateLoot`/`getSlotType`/`setPlt`/`textAreaListResources`. **W17-S5-01/02** (facade supply). 172 inline bodies not read → §6 |
| `plugins/PLTImporter/PLTImporter.js` (122)                     | `PLTImporter.cpp` (80)                               | **D**             | band permutation `{3,6,0,5,4,1,2,7}`, bottom-up rows, `>> 8*type`, intensity 0xff skip — faithful; **W17-S5-05** (colorkey fold)                                                                                                                                                                                                                                                                                                                                                       |
| `plugins/CHUImporter/CHUImporter.js` (734)                     | `CHUImporter.cpp` (503)                              | C                 | census; the seven `IE_GUI_*` limbs were deep-read in wave 16 and the ±6-line churn is comment text                                                                                                                                                                                                                                                                                                                                                                                     |
| `plugins/BAMImporter/{BAMImporter,BAMFontManager}.js`          | `BAMImporter.cpp` (402) + `BAMFontManager.cpp` (105) | C                 | census (±2-line churn)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `plugins/TTFImporter/TTFFont.js` (93)                          | `TTFFont.cpp` (198)                                  | M                 | W16-S5-09 provenance fix verified (`zeroSpace` ← gemrb.ini `NoSpaces`)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `plugins/TTFImporter/TTFFontManager.js` (151)                  | `TTFFontManager.cpp` (165)                           | M                 | W16-S5-08 fix verified (`setPixelSizes(strike.height, strike.width)` + logged refusal)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `plugins/TTFImporter/Freetype.js`                              | `Freetype.cpp` (44)                                  | C                 | declared seam stub                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `plugins/PNGImporter/PNGImporter.js` (614)                     | `PNGImporter.cpp` (202)                              | M                 | the decoder's documented three-step shape (`Import`/`GetSprite2D`/`GetPalette`); `getPalette`'s `num_alpha == 1 ? 0 : -1` law matches; the 400-line PNG **encoder** is a port addition used only by `apps/cli` (`index.js:339,424`) — marker present in-file                                                                                                                                                                                                                           |
| `plugins/MOSImporter` `BMPImporter` `PVRZImporter` `BMPWriter` | same-named TUs (±2 lines)                            | C                 | census                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Mechanical whole-slice evidence.** `node scripts/check-oracle-cites.mjs` → _21 137 cites, 0 stale_;
`--strict-names` → _7 860 named cites, 9 off their definition_ (5 of them in this slice — the `GameControl.h`
accessor block, §5; family of the open GUI-5 row). `node scripts/port-methods.mjs --audit` → _1 259/1 259
methods present across the 20 class-based partial files_. My own GUI census: **536 oracle definitions across
20 GUI translation units, 25 unmatched by a naive name matcher; every one opened and classified** (4 ctor/dtor,
3 inline classes `DragOp`/`SpanSelector`/`GlyphAtlasPage`, `View::DrawBackground`, `ScrollView::ContentView::SizeChanged`,
`EventMgr`'s six static accessors ported as module functions, `WindowManager::{MakeWindow,NextEventWindow}`,
`Window::{SizeChanged,TrySetFocus,SetAction,PerformAction,SupportsAction,DispatchMouse*}`) → **0 real holes**.
Every renamed fold carries its oracle cite at the JS site.

---

## §3 Findings

| #         | Sev    | Kind                   | Port (file:line)                                                                                                                                | Oracle cite                                                                                                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Evidence                                                                                                                                                                                                                                                                                                                                                                     | Conf |
| --------- | ------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| W17-S5-01 | **P2** | DEAD                   | `plugins/GUIScript/GUIScript.js:530,615,757,763,1043,1463,1465,1479` (+`:2447`)                                                                 | `GUIScript.cpp:11194–11279`, `:11347–11427`, `:5649–5696`, `:3432–3499`, `:7989–8011`                                                                      | Seven non-optional `gs.<seam>` reads (plus one `if`-guarded, `:2447`) name members the facade the bindings are installed on does not carry (`gameControl`, `itemTypes`, `generateAction`, `setCurrentContainer`, `getPlt`, `getPalette256`, `getTranslucentShadows`, `getResourceDirectory`). `gemrb.UseItem` throws on the default BG2 path; six other bindings throw when actually reached                                                                                                                                                               | facade key census (`boot.js:5937–6439` = 89 literal keys; `:5654–5900` = 36 `dialogGuiSvc` keys; neither has any of the eight); host bag `apps/game/gui-window.js:278–284` = 5 keys; `installPythonBindings` passes **that** object (`GUIScript.js:4717–4727`); the eight live only on the separate `guiScript` bag (`boot.js:6658,6677,6680,6682,6683,6690,6774,6776–6778`) | high |
| W17-S5-02 | P3     | SILENT-FAILURE         | `plugins/GUIScript/GUIScript.js:567,569,601,630,644,647,675` (log) + `:921,1084,1171,1186,1270,1355,1595,1602,2469,2593,4152,4155,4491` (seams) | `GUIScript.cpp:11238–11245,11276` (SpellCast's `Log(MESSAGE…)` trace + the `Unhandled target type` error) and `:11373,11390,11395–11400,11422` (UseItem's) | eleven more `gs.<seam>?.()` reads are optional calls to names the facade does not carry, so the guarded law never runs: **all seven `gs.log?.(…)` refusals in `spellCast`/`useItem` are dead**, `gs.setEventFlag?.(EF_SELECTION)` never raises the HUD refresh after a drag, `gs.getCurrentContainer?.()` is always null (so `GetContainerItem`/`ChangeContainerItem` answer "no container"), `closeCurrentContainer`, `keyMap`/`runKeymapFunction`, `loadSymbol`, `getWorldMap`, `worldMapSeams`, `getLocalizedSoundDirectory`, `cache` are all no-ops    | same census; each line read (each is `?.`); `log` is supplied **only** on `guiScript` (`boot.js:6663`), never on the facade                                                                                                                                                                                                                                                  | high |
| W17-S5-03 | P3     | DEVIATION-UNDOCUMENTED | `core/GUI/WindowManager.js:827` → `:805–809` → `core/GUI/Window.js:837–855`                                                                     | `WindowManager.cpp:281–283`; `View.cpp:26–29`                                                                                                              | `CloseWindow` calls `cancelPointerTracking()` on the tracking window, which ends the in-flight `DragOp` (`drag.dispose()` → `CompleteDragOperation`, i.e. the drop protocol fires **at close time**) and calls `onMouseCancel` on the tracked control. Upstream only sets `trackingWin = nullptr`; the drag object survives until the next `DispatchMouseUp` nulls it. The class doc block (`:811–815`) lists modal/hover/tracking only, and nothing in `decisions.md`/`specs/` records the addition                                                       | both bodies read; `grep -rn cancelPointerTracking docs/engine/{decisions.md,specs}` = 0 hits                                                                                                                                                                                                                                                                                 | high |
| W17-S5-04 | P3     | DEVIATION-UNDOCUMENTED | `core/GUI/TextArea.js:770–776`                                                                                                                  | `TextArea.cpp:652–654`                                                                                                                                     | `setScrollbar` grew a `!sb` detach branch (clears the vscroll, resets the increment from the font, re-runs `updateTextFrame`). Upstream dereferences `sb->Frame()` on the first line, so a null bar aborts there. Reachable through the port's own re-attach path (`TextArea.js:777`), i.e. exactly where upstream would crash — a deliberate but **unmarked** addition (rule 1/13 wants the marker)                                                                                                                                                       | both bodies read; `grep -rn "\.setScrollbar("` shows the two CHU call sites always pass a bar and `:777` passes `null`                                                                                                                                                                                                                                                       | high |
| W17-S5-05 | P3     | DEVIATION-UNDOCUMENTED | `plugins/PLTImporter/PLTImporter.js:57–60,66`                                                                                                   | `PLTImporter.cpp:40–68`                                                                                                                                    | the PLT colorkey is folded into the decoder (a palette colour of `(0,255,0)` and `intensity == 0xff` are skipped, leaving `(0,0,0,0)`) where upstream writes every pixel and sets `HasColorKey = true; ColorKey = green_mask` on the `PixelFormat`. Behaviour matches today only because the port's `PixelFormat.rgba32Bit()` carries an alpha mask (`core/Video/Pixels.js:101`), so `Sprite2D.hasTransparency()` is true anyway — but the format flag a consumer may read (`SDLSurfaceSprite2D.js:148,155,214`) is absent, and the fold carries no marker | both bodies + `Pixels.js:101` read                                                                                                                                                                                                                                                                                                                                           | high |

Severity: **P0 0 · P1 0 · P2 1 · P3 4.** Kind: DEAD 1 · SILENT-FAILURE 1 · DEVIATION-UNDOCUMENTED 3.

---

## §4 Detail

### W17-S5-01 — the Python names are installed on an object that does not carry the seams their bodies read (P2, DEAD)

Oracle, `GUIScript.cpp:11347–11427` (`GemRB_UseItem`) reaches the game control through `core->GetGameControl()`
(`:6021`, and the `GET_GAMECONTROL` macro at `:118`):

```cpp
static PyObject* GemRB_UseItem(PyObject* /*self*/, PyObject* args)
{
	...
	GET_GAME();
	GET_ACTOR_GLOBAL();
	...
	GameControl* gc = core->GetGameControl();
	...
	gc->SetupItemUse(header, GA_NO_DEAD, count);
```

Port, `plugins/GUIScript/GUIScript.js:614–673` (`useItem`), first statement and the two throw sites:

```js
export function useItem(gs, actor, slot, header, forcetarget = -1) {
	const gc = gs.gameControl;              // :615 — the facade carries no `gameControl`
	...
	gc.setupItemUse(itemdata.slot, itemdata.headerindex, GA.NO_DEAD, count);   // :653
```

The binding is table-installed as a bare identifier (`GUIScript.js:3267` `UseItem: useItem`), so
`installPythonBindings` (`:4717–4727`) calls `impl(svc, ...args)` — `gs` **is** the facade. The facade is
`boot.js:5938` `const svc = { ...dialogGuiSvc(), …89 members… }`, returned through `installPythonBindings(svc)`
at `:6442`; `dialogGuiSvc` (`:5654`) spreads `guiHooks.windowServices`, which the host sets to five keys
(`apps/game/gui-window.js:278–284`: `gs`, `getFont`, `getAnimationFactory`, `getBackgroundSprite`, `loadWindow`).
`gameControl` is on neither bag. It **is** on the separate `guiScript` object (`boot.js:6658`
`gameControl: coreGameControl`) — the object the bindings were written against and which the facade does not
include.

Reachability on the default BG2:EE path: `GUIScripts/InventoryCommon.js:1009` and `:1060` call
`svc.UseItem(pc, nativeSlot, 0, 5)` — i.e. every "use this item" press on the inventory page. `useItem`'s
first statement succeeds (`undefined`), and the first `gc.setupItemUse(...)` throws `TypeError: Cannot read
properties of undefined`. The remaining six names hit the same way: `GemRB.SpellCast` on any non-`-1` type
(`:530` → `:573` `gc.setupCasting`, `:584` `gc.tryToCast`), `GemRB.ConsolidateLoot` (`:757` `gs.generateAction(...)`,
`:763` `gs.setCurrentContainer(...)`), `GemRB.GetSlotType` (`:1043` `gs.itemTypes.canUseItemType`),
`GemRB.Button_SetPLT` (`:1463` `gs.getPlt`, `:1465` `gs.getPalette256`, `:1479`
`gs.getTranslucentShadows`) and `GemRB.TextArea_ListResources` (`:2447` — here the binding _guards_
`if (!getDir) scriptError(...)`, so it degrades to a logged refusal and an empty option list, i.e. the
chargen portrait/sound pickers stay blank).

Wave-16's W16-S5-04 (archived fixed r1766) closed exactly this shape for `getGame`; the campaign that added
`variables` (FA-24, r2068) and `roll`/`getGameFormation` (FA-19/FA-20, r2023–r2024) closed more. These eight
were never migrated. Fix shape: either publish them on the facade (`gameControl: guiScript.gameControl`, …) or
normalise the eight reads to the `gs.gs?.<name>` form the file already uses for `gs.gameData`, whose supplier
_is_ on the facade via `dialogGuiSvc`.

### W17-S5-02 — the optional half is silently dead, including every refusal log (P3, SILENT-FAILURE)

Same instrument, the `?.` sites. Upstream logs the combat refusals with the engine logger, e.g.
`GUIScript.cpp:11238–11240`:

```cpp
	Log(MESSAGE, "GUIScript", "Cast spell: {}", spelldata.spellName);
	Log(MESSAGE, "GUIScript", "Slot: {}", spelldata.slot);
	Log(MESSAGE, "GUIScript", "Type: {} ({} vs {})", spelldata.type, 1 << spelldata.type, type);
```

Port `GUIScript.js:569`: `if (type > 0 && !((1 << spelldata.type) & type)) { gs.log?.("Wrong type of spell!"); …`
— and `gs.log` is `undefined`, because `log` is a member of `guiScript` (`boot.js:6663`), not of the facade.
All seven sites (`:567,569,601,630,644,647,675`) are dead, which is precisely lesson 46's class ("an optional
call to a misspelt or unsupplied name is a silently dead law") and rule 12's failure mode (a refusal that does
not log). None of these is a _behavioural_ refusal — the function still returns `false` — so this is P3, not P2.

The functional half: `gs.setEventFlag?.(EF_SELECTION)` (`:921`, `dragItem`) is upstream's
`core->SetEventFlag(EF_SELECTION)` → the HUD re-evaluates the selected-actor portraits and the action bar after a
drag; `gs.getCurrentContainer?.()` (`:1171`, `:1186`, `:1270`) is `core->GetCurrentContainer()`, so with the
seam missing `GetContainerItem`/`ChangeContainerItem` always answer `scriptError("…", "no container")`, and
`closeCurrentContainer` (`:1355`) never clears it.

### W17-S5-03 — closing a window now ends the drag (P3, DEVIATION-UNDOCUMENTED)

Oracle, `WindowManager.cpp:268–274`:

```cpp
	if (win == trackingWin) {
		trackingWin = nullptr;
	}
```

Port, `WindowManager.js:827`:

```js
if (win === this.trackingWin) this.cancelPointerTracking();
```

and `Window.js:838–840` runs `#endDrag()` → `drag.dispose?.()` → `DragOp.dispose()`
(`View.js:77–79`) → `this.dragView?.completeDragOperation?.(this)`, which is `~DragOp`
(`View.cpp:26–29` `dragView->CompleteDragOperation(*this)`). So a window that closes with a drag in flight
(for example a container/store page closing while an item is being dragged onto it) completes the drag _at
close time_, and `onMouseCancel` (Button/Slider/ScrollBar `:269–276`) unwinds the pressed control — neither of
which upstream does from `CloseWindow`. The port's own comment block above `closeWindow` (`:811–815`) enumerates
"modal, hover and tracking", and `grep -rn cancelPointerTracking docs/engine/decisions.md docs/engine/mechanics/`
returns nothing, so the addition is unrecorded. It may well be intended (the port has no C++ destructors, and
`dialogmgr`-style teardown can leave a stale drag), but rule 1 wants the marker.

### W17-S5-04 — `TextArea.setScrollbar`'s null branch has no oracle (P3, DEVIATION-UNDOCUMENTED)

Oracle, `TextArea.cpp:652–654`:

```cpp
void TextArea::SetScrollbar(ScrollBar* sb)
{
	const Region& sbr = sb->Frame();
```

Port, `TextArea.js:768–776`:

```js
	setScrollbar(sb) {
		if (this.scrollbar === sb) return;
		this.scrollbar?.setTextarea(null);
		this.scrollbar = sb;
		if (!sb) {
			this.scrollview.setVScroll(null);
			this.scrollview.setScrollIncrement(this.font?.LineHeight ?? 1);
			this.scrollview.vscroll?.setTextarea(this);
			this.updateTextFrame();
			return;
		}
```

The branch is reachable through the port's own re-attach line `:777` (`if (sb.textarea) sb.textarea.setScrollbar(null)`),
where upstream would abort on the null dereference — i.e. the port deliberately made a crash-free path. That is
the right call, but it is unmarked and its four statements are invented (upstream has no "detach" semantics at
all: `ScrollView::SetVScroll` is only ever called with a bar). Mark it as a port addition and cite the crash it
avoids.

### W17-S5-05 — the PLT colorkey is folded into the decoder and the format flag is dropped (P3, DEVIATION-UNDOCUMENTED)

Oracle, `PLTImporter.cpp:52–68`:

```cpp
			*dest++ = Palettes[palindex][intensity].b;  … .g … .r;
			if (intensity == 0xff) *dest++ = 0x00; else *dest++ = 0xff;
	...
	PixelFormat fmt(4, red_mask, green_mask, blue_mask, 0);
	fmt.HasColorKey = true;
	fmt.ColorKey = green_mask;
```

Port, `PLTImporter.js:57–66`:

```js
					if (intensity === 0xff) continue;
					const color = palettes[bytes[src + 1]]?.colors[intensity];
					if (!color || (color.r === 0 && color.g === 255 && color.b === 0)) continue;
	...
				PixelFormat.rgba32Bit(),
```

The green-value skip reproduces the colorkey at decode time, and `rgba32Bit()` (`core/Video/Pixels.js:101`)
sets `Amask = 0xff000000`, so `Sprite2D.hasTransparency()` (`core/Sprite2D.js:112`) is still true and nothing
renders wrongly today. But the `Format.HasColorKey`/`ColorKey` pair that upstream publishes is lost, and the
fold has no comment; `SDLSurfaceSprite2D.js:148,155,214` is one consumer that would read it.

---

## §5 Verified clean (do not re-derive)

**Window law (read again this wave, tree changed at +20 lines).** `WindowManager.js` against
`WindowManager.cpp`:

- `drawWindows` ↔ `:624–727`: the win-empty bail (documented deviation `:353–357`), `gameWin` scale-buffer
  pair + `drawWithoutComposition` smear guard, `FadeColor` after the game draw, the back-to-front loop with the
  modal skipped and the _front-window-only_ occlusion test (`intersect == frame`, which the port's w/h compare
  is equivalent to because the intersect is a subset), `drawFrame` from the modal's `Borderless`, the HUD push,
  the modal shadow + `frame_flags |= HALFTRANS` for `ModalShadow::Gray`, `BlitVideoBuffer(..., BLENDED)`,
  `DrawWindowFrame`, the `DebugMode::WINDOWS` expand-5 red / expand-10 white overlays, `DrawMouse`, and the
  trailing `SetScreenClip(nullptr)`.
- `drawMouse` ↔ `:478–497` (cite now correct — W16-S5-07 fixed) and `drawCursor` ↔ `:499–529`: gameWin
  `View::Cursor` first, then `hoverWin.cursor()`, then the pressed/released static pair, `assert(cur)` as a
  logged refusal, `GREY|BLENDED` + `ColorGray` when the hover window is disabled.
- `drawTooltip` ↔ `:531–586`: the tracking-window clock reset, the `delay = empty ? ToolTipDelay : 0` rule,
  the reset/text-compare pair, `PlayDefaultSound(DS_TOOLTIP, GUI)` only when the text is non-empty, the
  `halfW = w/2+16` / `halfH = h/2+11` truncations and the `Clamp(n, lo, hi) = max(lo, min(n, hi))` order
  (`globals.h:263`) — including the `pos.y` lower bound being **halfW** (`:580`), which the port keeps.
- `nextEventWindows` ↔ `NextEventWindow (:363–397)`: modal wins and terminates the walk; screen events walk the
  visible hit list; non-screen events go to `GetFocusWindow`; `gameWin` last and only when nothing hit.
- `getFocusWindow`, `modalWindow`, `orderRelativeTo` (old front captured _before_ the reorder, `frontWin` after,
  the `it2` re-find after erase → `indexOf(win2) + (front?0:1)`), `orderFront`/`orderBack`,
  `focusWindow` (the `find(modalIt, end, win)` "behind the modal" refusal), `presentModalWindow`,
  `closeWindow`'s splice/`windows[idx]` new-front rule (except W17-S5-03), `destroyClosedWindows`'s
  `InActionHandler` keep, `~WindowManager`'s teardown, `hotKey`'s `repeats == 1` + `Full Screen` dictionary
  toggle — all faithful.
- `Window.hitTest` ↔ `Window.cpp:326–339` + `View::HitTest` ↔ `View.cpp:500–515`; the coordinate chain is the
  **documented** deviation: `View.convertPointFromWindow` at a root applies `convertPointFromSuper`
  (`View.js:661–664`) where `View.cpp:329–336` returns the point unchanged, which makes it behave like
  `ConvertPointFromScreen` for a screen-positioned window. `docs/engine/mechanics/interface/window-drawing.md:48–67` states
  the law and the reason; every in-tree call site passes screen coordinates. **Not a finding** — recorded here
  so wave 18 does not re-flag it.
- `DispatchEvent` ↔ `:399–474`: the RedrawRequest short circuit, the `MouseDown/FingerDown/isControllerButton`
  split, the unconsumed final release (`return false`), TouchGesture's tracking clear exemption, the controller
  up path, the mouse-event tooltip clock + hover leave, TAB's `TooltipTime -= ToolTipDelay`, and the
  `IsDisabled || DispatchEvent` target accept with `hoverWin`/`trackingWin` bookkeeping and the ESC-on-disabled
  force close. Port substitutions for host-built events (`event.pos` for `event.isScreen`, `:729`, `:771`) are
  consistent with the documented host event shape (`EventMgr.js:13–22`) and diverge only for an event that
  carries a position **and** `isScreen:false`, which no producer emits.

**Text law (newest, least re-verified).** `TextContainer.js` ↔ `TextContainer.cpp`:
`layoutContentsFrom` (`:524–616`) including the "previous content is the exclusion seed" step, the
never-reset `excluded` pointer (upstream's own stale carry), `frame.w > 0` wrap test, `layout.erase(i, end)`
→ `splice(li)`, `rgns.empty() → return` before the frame growth, and the direct `frame.w/h` assign +
`resizeSubviews` (no `setFrame` recursion); `insertContentAfter`/`removeContent`/`eraseContent` (both
overloads) ↔ `:360–441`; `layoutAtPoint` binary search; `contentRegionForRect`; `deleteContentsInRect`'s
port-marked no-layout guard; `moveCursorToPoint` ↔ `:771–814` (LineHeight division, `StringSize` with
`forceBreak: true`, `StringSizeWidth` caret); `onKeyPress` ↔ `:828–911` (HOME/END/LEFT/RIGHT, the
GEM_UP "end of text" retry at `x-1`, the UP/DOWN region-relative `min(offset, length)` law with the
begin/end early returns, DELETE's advance-then-delete, BACKSP, RETURN); `insertText`/`deleteText` ↔
`:971–1008` (splice at `cursorPos - idx.first`, tail rewrite, `advanceCursor(±len)`, callback);
`findContentForChar` ↔ `:955–969`; `advanceCursor`/`cursorHome`/`cursorEnd`; `drawSelf`'s empty-layout caret and
`drawContents`' in-span caret (`:734–760`) through `TextCursorBam` (`Interface.cpp:3611–3614`, and
`services.getCursorSprite` **is** supplied at `boot.js:7723` + `apps/game/gui-window.js:182`).
`TextArea::SetScrollbar`'s margin/region algebra (`:652–678`) is exact including `MINIMUM_H_MARGIN = 3` applied
to the _sum_ and the `barOrigin - combined.origin` conversion (equal to upstream's `ConvertPointFromWindow`
**after** `SetFrame(combined)`); `TextArea.QueryText` and the `BaseStats` selection bookkeeping match.
`Label.js` all bodies. `GemMarkup` census only (unchanged since the wave-13 deep read).

**ScriptedAnimation (first full read in this repo's audit history — see the note below).** All 28 methods vs
`ScriptedAnimation.cpp`: `cTypes` (16 entries, `Illegal`→`One` fold, `Double` halving), `PrepareAnimation`
(16/FIXED/5/9 orientation mapping, `Once` unless loop, `fps = FrameRate`), `LoadAnimationFactory` (whole),
the VVC ctor field-by-field incl. `XOffset/YOffset/ZOffset` as signed (`|0`), the `FrameRate` 0→default and

> 30→30 clamps, `ClampToOrientation`, the `seq2<0 && seq3<0` fill and the 0-indexed `while` fixup, the
> loop-sound fallback (`:275–278`), the `IE_VVC_BAM` phase grid, `SetPhase`'s sound stop + twin propagation,
> `UpdatePhase`'s `trunc(1000/FrameRate)` clock, LIGHTSPOT, the forever-duration shift, the `goto retry` walk
> (bounded and annotated), FREEZE and the HOLD fade, `IncrementPhase`'s `StopLooping`, `UpdateDrawingState`,
> `Draw`, `UpdateSound` (the `bool loop` coercion (`:539`), `SFXChannel::Hits`, spatial reposition), `StopSound`,
> `GetPaletteCopy`/`AlterPalette`/`SetPalette`/`SetFullPalette*`, `DrawingRegion`'s twin/anim/light union,
> `DetachTwin`'s `ZOffset >= 0 → -1`.
> **Note for the coordinator:** the wave-17 task brief says this file "has never been read by any wave". The
> ledger contradicts that — `found-issues.md` records the r1868 round (_"ScriptedAnimation's three bodies: all
> clean, now pinned"_) and r1870 (_"ScriptedAnimation closed: one real type slip, two silent guards"_, SA-3/SA-4,
> plus eight stale cite rewrites), and the file carries `— verified, unit-tested (r1868-…/r1870-…)` markers on 14
> methods. I read it in full anyway; the r1868/r1870 conclusions hold.

**CharAnimations' selection law.** `getAnimation` ↔ `CharAnimations.cpp:816–1152`: the stance substitution
switch (`PST_STAND`/`PST_GHOST`→AWAKE with `face = S`, the two PST std/stc swaps), the auto-switch table
(SLEEP/DIE→TWITCH, EMERGE/GET_UP/HEAD_TURN/PST_START→AWAKE, the eight one-shot stances→READY), the
`TWO_PIECE && HIDE` special case, `MaybeOverrideStance` before the `lastFrameOnly` test, the
`Anims[stance][face]` cache probe with `MaybeUpdateMainPalette` + `SetFrame(last)`, the per-part loop
(actor parts vs the three equipment parts with the `2H` skip and the `1H`/`2W` offhand flag), the fatal-vs-
`continue` rule for a missing BAM/cycle, the palette block (`ninePalette` = `StancePrefix[stance] - '1'`, and
the equipment `WEAPON/OFFHAND/HELMET` slots only at their own indices), the `Once`/`playReversed` sequencing
switch, the `face > 8 → MIRRORX` anim-type switch, `newparts[0].addAnimArea`, and the per-orientation storage
switch (`ReduceToHalf` + `NextOrientation`, the `FOUR_FILES_3` WALK-only pair, `TWO_FILES_4` filling every
stance, the PST `WALK/RUN/PST_START` single-slot arm) → `previousStanceID` + return. `AddFF2Suffix` ↔
`:1704–1764` exact (g101/g102+9/g101/g205+45/g206+54/g202/g203+18/g104+36/g103+27, placeholder→`part+'1'` at
`length-2`). `setupPaperdollColours` ↔ `:2930–2986` exact (the `0x04` FIXME offset, all eight `memcpy` blocks,
`buffer[1]` opaque black shadow). `maybeOverrideStance`/`getArmourLevel`/`getWalkSound*` match.
_One recorded difference, not a finding:_ the oracle copies the part vector into both orientation slots
(`Anims[..][o] = newparts; Anims[..][next].swap(newparts)`), the port stores the same array in both; no code
path mutates a stored `PartAnim`, so the sharing is unobservable today (§6).

**The AddAction WIP (now `6e79864a`).** `Scriptable.addAction` resolving the string limb
(`Scriptable.js:822–825`) and calling `addActionString` is the right shape for upstream's two overloads
(`Scriptable.cpp:371–375` `AddAction(std::string)` → `GenerateAction` → `AddAction(holder)`; `:377–411`
`AddAction(Holder<Action>)`). All four new call sites cite the exact oracle line and the lines really are the
string-overload calls: `GameControl.cpp:990` `lastActor->AddAction("LeaveParty()")`, `:1033`
`AddAction("JoinParty()")`, `:2093` `trap->AddAction("Dialogue([PC])")`, `:2450`
`party[0]->AddAction("NIDSpecial2()")` — verified one by one. The `addActionString` seam-failure log is a
marked rule-12 addition. **No finding in the WIP.**

**Wave-16 archived rows, spot-checked (all genuinely fixed):**

| Row       | What I checked                                                                                                                                        | Verdict                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| W16-S5-05 | `guiScriptSvc` carries `resetActionBar` (`boot.js:6417`)                                                                                              | fixed                                           |
| W16-S5-06 | `Tooltip.TextSize()` exists (`Tooltip.js:173–177`) ↔ `Tooltip.cpp:102–105`                                                                            | fixed                                           |
| W16-S5-07 | the `DrawMouse` cite now reads `478–497` (`WindowManager.js:458`)                                                                                     | fixed                                           |
| W16-S5-08 | non-scalable branch calls `face.setPixelSizes(strike.height, strike.width)` and logs when the seam or strike is missing (`TTFFontManager.js:124–137`) | fixed                                           |
| W16-S5-09 | `zeroSpace` provenance is gemrb.ini `[encoding] NoSpaces`                                                                                             | fixed                                           |
| W16-S5-04 | `getGame` on the facade — **but the family is not closed**, see W17-S5-01/02                                                                          | fixed for the four names it listed; family open |

**Ledger rows still open in this slice (confirmed still open, not re-reported):**

- **GUI-5** (P3, cite drift): `node scripts/check-oracle-cites.mjs --strict-names` still reports five cites in
  this slice, all in the `GameControl.h` accessor block of `core/GUI/GameControl.js` — `GetTargetMode@366`
  (cited `158`, real `164`), `GetScreenFlags@385` (cited `161`, real `167`), `GetDialogueFlags@400` (cited
  `162`, real `168`), `InDialog@414` (cited `163`, real `169`), `IsAnimated@504` (cited `150`, real `152`).
  Same family as the 141 remaining pairs GUI-5 describes; the range-only checker cannot see them.
- **FA-84** (verified clean r2113), **DBG-1** (fixed r2063, `getDebugFlags` supplier present), **FA-24**
  (fixed r2068 — the facade now has a `variables` getter, `boot.js:5946`), **FA-19/FA-20/FA-26/FA-67/FA-68**
  (fixed r2018–r2103) — all consistent with the tree.
- `known-issues.md`'s accepted lines (the alias-refusal lines, the `PLT plt:<ref> could not be loaded` lines)
  are accepted, not findings.

**Other equivalences proved and worth keeping:**

- `GlobalTimer.js`'s +41-line change is a real lesson-42 fix: `currentVP`/`goal`/`shakeP` are now copied
  (`:107–118,156–166`) instead of aliasing `gameControl.viewport()`, matching `GlobalTimer.cpp:43–60,88,99`
  where `currentVP = gc->Viewport()` is a `Region` **copy**. Without it the `goal.Invalidate()` wrote the
  sentinel into the camera (black world raster).
- `GUIAnimation.js`: `ColorCycleSteps = {6,4,2,0,2,4,6,8}` (`GUIAnimation.cpp:11`), `AdvanceTime`'s
  `(time >> speed) & 7` over the **64-bit** `tick_t` (`globals.h:160`) via `Math.floor(time / 2**speed)`,
  `Blend`'s `>> 3` and `mix.a = c1.a`, `PointAnimation::GenerateNext`'s truncating lerp, `ColorAnimation`'s
  reversed `Blend(end, begin)` and `timeOffset = (GetMilliseconds() >> 7) & 7`, `SpriteAnimation`'s
  `nextFrame() ?? current` and `endReached`.
- `ScrollBar`: the trough/up/down hit law and the slider-grab arithmetic (`ScrollBar.cpp:160–240`) are exact,
  with `thumbOffsetY` standing in for upstream's mutation of the shared `Frames[IMAGE_SLIDER]->Frame.y`
  (documented at `ScrollBar.js:255`).
- `EventMgr`'s `EventType` numbering and mask exports match `EventMgr.h:153–210` bit for bit (so
  `ScreenPosFromEvent`'s `AllControllerMask` translation in `WindowManager.js:275–276` is right).
- `ScrollView.ContentView`: `SizeChanged` → `setFrame` is a documented fold (`ScrollView.js:56–66`) with the
  same order (delta → `resizeToSubviews` → `scrollDelta`); it differs from `ScrollView.cpp:15–27` only for a
  negative requested size, where upstream's `max(0, …)` clamp changes the delta.
- `Label.js` vs `Label.cpp:18–72`: ctor order, the `SINGLE_LINE`/`NO_CALC` metric flags, and the
  `Alignment == IE_FONT_ALIGN_CENTER` gate on both `SetText` and `SetAlignment`.
- The Python surface name set: **219 + 60 = 279 entries / 278 unique** (`GetSprite` twice upstream), port 278,
  **0 missing, 0 invented**; 64 string aliases, all resolving to a facade member (`callAlias` otherwise logs).
  Note for wave 18: `GemRB.GetGameControl` and `GemRB.GetWindowFrame` do **not** exist in this oracle revision,
  so their absence from the port is correct — visibility goes through `View_SetFlags`, frames through
  `View_GetFrame` (which returns upstream's `{x,y,w,h}` dict, `GUIScript.cpp:2174–2182`).

---

## §6 Blind spots (unverified — do not read as clean)

| Area                                                                                          | Why                                                                                                                                                                                                                                                                                                     | What wave 18 should target                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/GameControl.js` beyond input                                                        | budget: the WIP hunks + `onKeyPress`/`onKeyRelease`/`edgeScroll` region (~600 of 2 943 lines)                                                                                                                                                                                                           | the form-selection rectangle + `SelectGroup`, the target-mode machine (`OnMouseDown`/`PerformActionOn`), `OnGlobalMouseMove`'s scroll vector, `DebugFlags` consumers — nothing here has been re-derived since wave 15                                                                                                  |
| `core/CharAnimations.js` suffix builders + shadows                                            | budget: read `getAnimation`, `AddFF2Suffix`, `setupPaperdollColours`; the other ten suffix builders (`AddFFSuffix`, `AddLRSuffix`/`2`, `AddMHRSuffix`, `AddMMRSuffix`, `AddNFSuffix`, `AddPSTSuffix`, `AddSixSuffix`, `AddTwoFile*`, `AddVHR*`, `GetAnotherGUIScript`-adjacent helpers) are census only | one suffix builder per stance family against `CharAnimations.cpp:1640–2585`, especially the cycle-offset tables (`StanceCyclePrefix`, `CycleOffset`) and the `AddLRSuffix2`/`AddVHR2Suffix` pair                                                                                                                       |
| `CharAnimations` per-orientation storage as a **shared array**                                | the oracle copies the `PartAnim` vector per slot, the port stores one array in two/16 slots (`CharAnimations.js:938–991`)                                                                                                                                                                               | either prove no path mutates a stored `PartAnim`, or copy on store (a lesson-42 shape)                                                                                                                                                                                                                                 |
| The ten control bodies never deep-read                                                        | wave-16 and wave-17 both stopped at the census + spot checks                                                                                                                                                                                                                                            | `Button::SetState`/`SetPLT`/`SetSprites`/`SetItemIcon` flag matrix, `TextArea::UpdateState`/`SpanSelector`/`SetSelectOptions`, `Slider::OnMouseDown/Drag`, `MapControl` viewport math, `WorldMapControl` link geometry, `Console` history/edit law, `TextEdit` buffer-length clamp, `View::Draw`/`WillDraw` clip stack |
| `plugins/GUIScript/GUIScript.js`'s 172 inline bodies                                          | surface + eight bindings read; the rest only seam-scanned                                                                                                                                                                                                                                               | argument order and return shapes per binding against `GUIScript.cpp` (e.g. `GetSpell`, `GetStoreItem`, `GetJournalEntry`, `Button_SetItemIcon`'s 7 args), plus every `PARSE_ARGS` numeric width (`"i"` vs `"I"` on `GameSetPartyGold`-class bindings)                                                                  |
| `plugins/GUIScript` bindings' _reachability_                                                  | W17-S5-01 lists seven throwing names (plus one guarded); whether each _ported GUIScript_ reaches them (S6 owns the caller side)                                                                                                                                                                         | one call-graph pass over `GUIScripts/**` for `svc.<Name>` uses of the `gameControl`-dependent bindings                                                                                                                                                                                                                 |
| `MOSImporter` / `BMPImporter` / `PVRZImporter` / `BMPWriter` / `BAMFontManager` decode bodies | census only (unchanged churn)                                                                                                                                                                                                                                                                           | PVRZ tile bounds, MOS tiling across page sizes, BMP RLE, the BAMFontManager per-style dispatch                                                                                                                                                                                                                         |
| `PNGImporter`'s decoder half                                                                  | only the `GetPalette` contract and the documented three-step shape were checked; the inflate/unfilter path was not run                                                                                                                                                                                  | a decode of a real BG2:EE PNG portrait (the chargen path) with the injected `compression` service, plus the `tRNS`-single-entry colorkey case                                                                                                                                                                          |
| `GameControl`/`Window` controller path on a real pad                                          | both engines synthesize mouse events; only the oracle code was read                                                                                                                                                                                                                                     | live `ControllerButtonDown` through `Window.dispatchEvent:600–620` incl. the `frame.PointInside` absorb and `dragOrigin` reset on up                                                                                                                                                                                   |
| `core/GUI/TextSystem/GemMarkup.js`                                                            | unchanged since wave 13; census only                                                                                                                                                                                                                                                                    | colour-tag parsing against `GemMarkup.cpp:1–251` if any text-layout bug appears                                                                                                                                                                                                                                        |
| GUIOPTExtra / GUIOPTControls                                                                  | **S6's files**; wave-16 handed them W16-S5-01/02 and this wave did not re-open them                                                                                                                                                                                                                     | verify the two recorded fixes landed there                                                                                                                                                                                                                                                                             |

Nothing in this report is inferred from a JS comment alone: every finding quotes an oracle line I opened in
`_blobs_/gemrb-master/gemrb/` and a port line I read at `44c07ab9`+WIP ≡ `6e79864a`. Parked, unapplied helper
scripts: `grb-tmp/audit17/{census-s5.mjs,body-cite.mjs,facade-scan.mjs}`.
