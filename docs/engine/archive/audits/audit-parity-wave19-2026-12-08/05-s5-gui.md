# S5 — core/GUI (26), animation/render, the fonts/images/CHU/BAM/PLT/TTF/PVRZ/MOS plugins, and the Python-bridge surface

Wave-19 parity audit · 2026-12-08 · slice S5 · **verification only** (no engine/test/docs edit; AGENTS.md rule 20).

**Tree state.** `git rev-parse --short HEAD` = **`56df0800` (r2202)**, branch `truthfulness-sweep`;
`git status --short` was **empty** at the start and at the end of every read below — no engine/test/docs file
was dirty. Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`, every cite
relative to its `gemrb/` dir. Method: `grb-tmp/audit19/BRIEF.md` §Method 1–5. Laws: `AGENTS.md`; trap
catalogue: `docs/engine/verification/lessons-learned.md`.

**Scope (58 engine files I owned).**

- `core/GUI/` (26): `Button` `Console` `Control` `EventMgr` `GUIAnimation` `GUIFactory` `GUIScriptInterface`
  `GameControl` `GameControlDefs` `Label` `MapControl` `Progressbar` `ScrollBar` `ScrollView` `Slider`
  `TextArea` `TextEdit` `Tooltip` `View` `ViewInterfaces` `Window` `WindowManager` `WorldMapControl` +
  `TextSystem/{Font,GemMarkup,TextContainer}`.
- `core/` render/animation (19): `Animation` `AnimationFactory` `AreaAnimation` `Avatars` `Bitmap`
  `CharAnimations` `FontManager` `ImageFactory` `ImageMgr` `ImageWriter` `Light` `MoviePlayer` `Palette`
  `PalettedImageMgr` `Paperdoll` `Particles` `Polygon` `ScriptedAnimation` `Sprite2D`.
- `plugins/` (13): `CHUImporter` `BAMImporter/{BAMImporter,BAMFontManager}` `PLTImporter` `TTFImporter/*`
  `PVRZImporter` `MOSImporter` `BMPImporter` `TGAImporter` `PNGImporter` `VVCImporter` `BAMFont`.
- the Python bridge surface: `plugins/GUIScript/GUIScript.js` + the `GemRB.*` install object in `boot.js`
  **as a consumer** (S1 owns boot.js's bags; every boot.js line here is a _joint_ cite, supplier location
  given) + the `GUIScripts/**` call sites that read those names.

Out of slice, used only as provider/caller: `boot.js` (S1), `GUIScripts/**` (S6), `apps/game/**` hosts,
`core/Video/{Video,Pixels}.js` (S1).

---

## §1 Verdict

**The GUI engine is a faithful port and the wave-18 fix round holds — all nine `W18-S5-*` rows I re-checked
are genuinely closed (§5), including the two P2s.** This wave executed wave-18's own §9 #1 and #9 blind spots:
`GameControl.js` is now read end to end (every method, 2 944 lines) against `GameControl.cpp` (2 930 lines),
and so is `View`/`Window`/`WindowManager`'s draw + clip stack; `tryToCast`/`TryToCastActor`, `DrawSelf`,
`DrawTargetReticle`, the outline trio, `OnCheatKeyRelease`'s 40 limbs, `MoveViewportTo`'s four clamps,
`UpdateCursor`'s 11 branches and `WillDraw` are literal 1:1 matches. `BAMImporter`'s read/decode half (never
read by waves 16–18) is faithful too, `applyPalette`/`ReadRGBA`'s paletted colour-key law included.

**Two defect classes are real.** (a) **Six unsupplied seams on the `GameControl` bag** — the bag wave 18
called complete (`boot.js:4482–4573`). Four of them back laws, not cosmetics: PST's whitelist world-map travel
is dead (`checkVariable`), a map change never ends the active dialogue (`endDialog`), its cut-scene guard is
**inverted** by `!undefined` (`inCutSceneMode`, the exact `W18-S5-01` shape), and the "Always Run"/"Center"
ini options do nothing (`setDictionary` + a hard-coded ctor default). This is wave 18's "one name each
consumer reads" family, one file over from where they looked. (b) **A wrong constant in the click-to-cast
path**: `SpecialSpell::AreaTarget` is `32` (`GameData.h:59`; the port's own `GameData.js:98` agrees) but
`GameControl.js:2388` and `:2855` mask with the literal `1` — `SpecialSpell::Identify`. That is the same
family as wave-18's `W18-S5-04` (a comment naming a constant does not make the number right).

**Dominant failure class: supply-side, again** — 6 dead seam reads + 1 instrument that still cannot see the
shape (`report-unsupplied-services.mjs` reports 17 names tree-wide and _none_ of the six, because it does not
match `this.services.<name>?.(`). Everything else I read is faithful, and the residual risk is now
concentrated in five files nobody has opened (`TextContainer`'s 1 010-line layout, `CHUImporter`, `TTFFont`,
`PNGImporter`'s inflate half, `GUIScript.js`'s inline bodies) — §6.

---

## §2 Coverage

Legend — **D** deep (every body read against the oracle), **M** medium (the file's bespoke law read, the rest
censused + cite-checked), **C** mechanical (method census + cite check + spot sample). `defs` = distinct
`Class::method(` definitions in the oracle TU; `unmatched` = names with no port counterpart after folds; every
unmatched name in this table was opened and classified (§5) — **none is a missing method**. Census probe:
`grb-tmp/audit19/s5/{census,table,bag-census,facade2}.mjs` (parked, read-only). Tree baseline re-run at
`56df0800`: `scripts/port-methods.mjs --audit` = **1 259/1 259 methods present, 0 missing**.

### core/GUI (26)

| Engine file                                    | Oracle                        | defs/unmatched                                                | Depth                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/GUI/GameControl.js` (2 944)              | `GameControl.cpp` (2 930)     | 97 / 1 (`UnRegisterEventMonitor`, a `~GameControl` dtor call) | **D** (new)              | **This wave reads all 2 944 lines.** `tryToCast`/`#tryToCastActor` ↔ `:1853–1976` exact (aural/1000 sentinel, `NoSeeNoCast`, NIDSpecial5/6/7, `UI_NOAURA\|UI_NOCHARGE`, the `getMemorizedSpell` guard); `drawSelf` ↔ `:577–623`, `drawTargetReticle` ↔ `:317–395` (the four-segment ellipse, diagonal bisector walk), `drawTargetReticles`/`drawTrackingArrows`/`outlineInfoPoints`/`outlineDoors`/`outlineContainers`, the whole `onCheatKeyRelease` (`:886–1151`, 40 limbs), `handleActiveRegion`/`handleContainer`/`handleDoor` ↔ `:1993–2135`, `getFormationPoint` ↔ `:137–229`, `moveViewportTo`/`moveViewportUnlockedTo` ↔ `:1716–1795`, `updateCursor` ↔ `:1349–1490`, `tooltipText` ↔ `:1189–1255`, `willDraw` ↔ `:406–463`, `makeSelection`/`selectionRect`/`selectActor`/`setupCasting`/`setupItemUse` — all faithful (§5). **7 findings: W19-S5-01…07** |
| `core/GUI/View.js` (1 063)                     | `View.cpp` (966)              | 78 / 1 (`transform`, `std::`)                                 | **D** (new)              | `draw` ↔ `:237–308` line for line (dirty-rect list → boolean flag is the recorded deviation; DebugMode::VIEWS overlay at `:271–305` present), `drawBackground`/`drawingFrame`/`hasBackground`, `invalidateSubviews`/`invalidateDirtySubviewRegions`/`dirtySuperViewRegions`/`needsDraw`, `setFrame`/`setFrameOrigin`/`setFrameSize`/`resizeSubviews`, hit-test/subview convert chain. Faithful (§5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `core/GUI/Window.js` (956)                     | `Window.cpp` (737)            | 52 / 0                                                        | **D** (new)              | `willDraw`/`didDraw`/`drawWithoutComposition`/`drawAfterSubviews`/`recreateBuffer`/`useScaleBuffer` ↔ `:139–215,712–735`; `setFocused`/`trySetFocus` guard triple, `subviewAdded`/`subviewRemoved`, `redrawControls`, `getControl`, `registerHotKeyCallback`, `dispatchKey`, `onKeyPress` (ScrollView super + proxy) — faithful (§5). Lazy-buffer + buffer-local clip are documented deviations                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/GUI/WindowManager.js` (1 083)            | `WindowManager.cpp` (807)     | 35 / 1 (`RegisterEventMonitor`, EventMgr's)                   | **D** (draw/mouse half)  | `drawMouse`/`drawCursor`/`drawTooltip`/`drawWindowFrame`/`getScreenshot`/`winFrameEdge`/`dispatchEvent` — faithful, **including** the y-clamp `halfW` quirk (`:580`) and its comment. No HOST-LEAK. Rest of the file M                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `core/GUI/Control.js` (496)                    | `Control.cpp` (352)           | 32 / 0                                                        | **D** (new)              | ctor defaults, `setValue`/`setValueRange`/`bindDictVariable`/`updateDictValue`/`redrawControls` chain, `performAction`/`supportsAction`/`startActionTimer`/`clearActionTimer`, `onMouseUp`'s double-click fallback, `onKeyPress` → `performAction()`, `setFocus`/`isFocused`. Faithful (§5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `core/GUI/Tooltip.js` (205)                    | `Tooltip.cpp` (128)           | 10 / 0                                                        | **D**                    | engine-owned `TooltipBackground` (paper/curls/`MaxTextSize`/unroll speed) + `Tooltip` (`setText` metrics, centred draw). One documented deviation (bgclip width for the EE curl). Faithful                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `core/GUI/TextArea.js` (852)                   | `TextArea.cpp` (753)          | 41 / 2 (`advance`, `InsertText`)                              | **M**                    | `updateTextFrame` ↔ `:288–309`, `updateScrollview` ↔ `:311–358` (DIALOGUE_SCROLLS pair, `dialogScrollTarget`, the blank-space option growth), `setSpeakerPicture`, `lineHeight`. `InsertText` is **commented out upstream** (`TextArea.cpp:512–518`, `/* … */`) — correct absence. Faithful; **W17-S5-04's `setScrollbar` fix holds**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `core/GUI/TextEdit.js` (190)                   | `TextEdit.cpp` (140)          | 13 / 0                                                        | C                        | wave-18 D-read stands; not re-read this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `core/GUI/ScrollBar.js` (313)                  | `ScrollBar.cpp` (264)         | 18 / 0                                                        | C                        | wave-18's invented `textarea`/`setTextarea`/`textareaId` are **gone** (W18-S5-08 confirmed fixed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/ScrollView.js` (408)                 | `ScrollView.cpp` (402)        | 24 / 0                                                        | C                        | not re-read; §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/GUI/Button.js` (881)                     | `Button.cpp` (724)            | 45 / 0                                                        | C                        | not re-read; §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/GUI/MapControl.js` (417)                 | `MapControl.cpp` (378)        | 20 / 0                                                        | C                        | wave-18 D-read stands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `core/GUI/Console.js` (221)                    | `Console.cpp` (165)           | 11 / 0                                                        | C                        | wave-18 D-read stands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `core/GUI/WorldMapControl.js` (524)            | `WorldMapControl.cpp` (329)   | 14 / 0                                                        | C                        | **never read by any wave**; its `getWorldMap` seam is now supplied. §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `core/GUI/EventMgr.js` (550)                   | `EventMgr.cpp` (535)          | 22 / 1 (`ProcessEvent` is the SDL driver's)                   | C                        | `register`/`unRegisterEventMonitor` present (`:410`,`:415`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `core/GUI/Slider.js` (164)                     | `Slider.cpp` (158)            | 10 / 0                                                        | C                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/Progressbar.js` (117)                | `Progressbar.cpp` (95)        | 7 / 0                                                         | C                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/Label.js` (108)                      | `Label.cpp` (72)              | 6 / 0                                                         | C                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/GUIAnimation.js` (213)               | `GUIAnimation.cpp` (84)       | 10 / 0                                                        | C                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/GUIFactory.js` (72)                  | `GUIFactory.cpp` (25)         | 1 / 0                                                         | C                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/GUIScriptInterface.js` (199)         | `GUIScriptInterface.cpp` (89) | 0 (free functions)                                            | C                        | `getWindow`/`getControl`/`getControlRef`/dictionary live here; free-function census by hand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `core/GUI/GameControlDefs.js` (59)             | `GameControlDefs.h` (46)      | —                                                             | C                        | constants only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `core/GUI/ViewInterfaces.js` (22)              | `ViewInterfaces.h` (103)      | —                                                             | C                        | Responder/stack                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/GUI/TextSystem/Font.js` (700)            | `Font.cpp` (667)              | 13 / 1 (`swap`, `std::`)                                      | **D** (size/render half) | `stringSize` ↔ `:569–665` including the `ieWord` 16-bit wrap on `lineW`/`wordW`/`spaceW`, the `forceBreak` mid-word break and `charCount--`; `stringSizeWidth` ↔ `:539–567`; `renderText` ↔ `:246–385` (word-by-word rewind, `WHITESPACE_STRING_W`, `linePos==0` bail). The `canvas`/`grow` block (`:273–305`) has no JS counterpart (direct-to-video) — §6. Faithful                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `core/GUI/TextSystem/TextContainer.js` (1 115) | `TextContainer.cpp` (1 010)   | 53 / 1 (`make_pair`)                                          | C                        | **never read by any wave**; §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `core/GUI/TextSystem/GemMarkup.js` (192)       | `GemMarkup.cpp` (251)         | 4 / 0                                                         | C                        | unchanged since wave 13; §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### core/ animation & render (19)

| Engine file                                                                                                                                 | Oracle                                                                              | defs/unmatched                    | Depth       | Result                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/Animation.js` (232)                                                                                                                   | `Animation.cpp` (232)                                                               | 11 / 0                            | **D** (new) | `nextFrame` ↔ `:71–124` exact: `1000/fps` truncation, freeze/`paused` re-anchor (`starttime += time - lastTime`), whole-frame skip, the `Once`/loop/empty trio, `frameIdx` `& 0xffff`; `getSyncedNextFrame` ↔ `:126–143`; `mirrorAnimation`, `addAnimArea`, `isActive`. Faithful (§5)                                                                              |
| `core/CharAnimations.js` (2 599)                                                                                                            | `CharAnimations.cpp` (3 020)                                                        | 61 / 1 (`AvatarTableLoader::Get`) | **M**       | `setWeaponType`'s `exists` probe, `addPSTSuffix` head-turn (W18-S5-01/02 **confirmed fixed**), `setupColors` ↔ `:491–560` (PST colourcount branch, `MBER_BL` special-palette branch, paperdoll palettes, the colour-mod tail), `getAvatarStruct`/`getAvatarsCount` (optional seams **with local fallbacks** — benign). W18-S5-09 owner strings **confirmed fixed** |
| `core/ScriptedAnimation.js` (759)                                                                                                           | `ScriptedAnimation.cpp` (746)                                                       | 27 / 0                            | C           | wave-14/17 case-pinned (`Draw` 6 cases, `UpdatePhase` 11); not re-read                                                                                                                                                                                                                                                                                             |
| `core/AreaAnimation.js` (250)                                                                                                               | `AreaAnimation.cpp` (129+)                                                          | 9 / 0                             | C           | wave-18 S2 row (`W18-S2-01`) cites re-anchored; not re-read                                                                                                                                                                                                                                                                                                        |
| `core/Palette.js` (255)                                                                                                                     | `Palette.cpp` (95+)                                                                 | 12 / 3 (`cbegin`,`cend`,`copy_n`) | **M**       | `fromBGRA` ↔ `BAMImporter.cpp:104–121`'s `a ? a : 255` law; `applyPalette` ↔ `Pixels.cpp:175–185` (paletted colour key `idx === key ? 0 : c.a`). Faithful                                                                                                                                                                                                          |
| `core/Polygon.js` (182)                                                                                                                     | `Polygon.cpp`                                                                       | 10 / 0                            | C           | —                                                                                                                                                                                                                                                                                                                                                                  |
| `core/Particles.js` (429)                                                                                                                   | `Particles.cpp`                                                                     | 7 / 0                             | C           | —                                                                                                                                                                                                                                                                                                                                                                  |
| `core/MoviePlayer.js` (505)                                                                                                                 | `MoviePlayer.cpp`                                                                   | 10 / 0                            | C           | —                                                                                                                                                                                                                                                                                                                                                                  |
| `core/AnimationFactory.js` (94)                                                                                                             | `AnimationFactory.cpp`                                                              | 5 / 0                             | C           | hosts `getCycleSize`/`getFrameWithoutCycle` (the BAM folds)                                                                                                                                                                                                                                                                                                        |
| `core/ImageFactory.js` (32) · `core/ImageMgr.js` (51) · `core/FontManager.js` (29) · `core/Light.js` (83) · `core/PalettedImageMgr.js` (31) | same names                                                                          | 1/2/0/0/0                         | C           | headers-only upstream; no bespoke law                                                                                                                                                                                                                                                                                                                              |
| `core/Avatars.js` · `core/Paperdoll.js` · `core/Bitmap.js` · `core/Sprite2D.js` · `core/ImageWriter.js`                                     | _no oracle `.cpp`_ — folds of `CharAnimations.cpp:219–227,2930,2989` and `Bitmap.h` | —                                 | C           | documented folds in each header; `Avatars` = `AvatarTableLoader`, `Paperdoll` = `SetupPaperdollColours`/`GetPaperdollImage`                                                                                                                                                                                                                                        |

### plugins (13)

| Engine file                                       | Oracle                                 | defs/unmatched                                    | Depth                 | Result                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | -------------------------------------- | ------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugins/BAMImporter/BAMImporter.js` (479)        | `BAMImporter.cpp` (330)                | 11 / 3 (`GetCycleSize`,`GetFrameInternal`,`fill`) | **D** (new)           | V1/V2 header order, the `RLE8Bit`/signed-point frame table, `ReadRLESource`'s `min(Remains, 2·w·h)`, `CacheFLT`'s `index_t` sum + 0xffff hole, palette `a ? a : 255`, `decodeFrame`'s paletted colour key — all faithful (§5). `GetCycleSize`/`GetFrameInternal` fold onto `AnimationFactory.getCycleSize` + `#decodeV1`                                                           |
| `plugins/PLTImporter/PLTImporter.js` (132)        | `PLTImporter.cpp` (95)                 | 2 / 0                                             | **D**                 | W18-S5-04's constant **confirmed fixed** (`:76` `format.ColorKey = format.Gmask`); the decoder-side green skip (`:59`) and the "in both engines" sentence (`:72`) are **W19-S5-08**                                                                                                                                                                                                |
| `plugins/BMPImporter/BMPImporter.js` (281)        | `BMPImporter.cpp` (240)                | 6 / 1 (`Read8To8`)                                | **M**                 | palette seek `14+headerSize` ↔ `Seek(Size-24, CURRENT)`, `a==0→0xff`, `PaddedRowLength` pad, `BI_*` refusals, bit-depth switch. Faithful                                                                                                                                                                                                                                           |
| `plugins/PVRZImporter/PVRZImporter.js` (406)      | `PVRZImporter.cpp` (150)               | 8 / 3 (`fill`,`getSprite2DDXT5`,`GetPalette`)     | **M**                 | W18-S5-06 (`fmtHi`) **confirmed fixed**; W18-S5-07's refusal **confirmed kept + recorded** (`decisions.md:11040`). DXT decode folded into one `getSprite2D`                                                                                                                                                                                                                        |
| `plugins/MOSImporter/MOSImporter.js` (296)        | `MOSImporter.cpp` (200)                | 7 / 4 (`Blit`,`copy`,`GetSprite2Dv2`,`fill`)      | **M**                 | W18-S5-05 **confirmed fixed** — the colour key is now emulated on the whole word incl. the palette's `a` byte (`:110–127`), matching `Pixels.cpp:196` + `Amask == 0`                                                                                                                                                                                                               |
| `plugins/CHUImporter/CHUImporter.js` (737)        | `CHUImporter.cpp` (600)                | 4 / 0                                             | C                     | **never read by any wave**; §6                                                                                                                                                                                                                                                                                                                                                     |
| `plugins/PNGImporter/PNGImporter.js` (615)        | `PNGImporter.cpp` (620)                | 6 / 1 (`Close`)                                   | C                     | inflate/unfilter half never read; §6                                                                                                                                                                                                                                                                                                                                               |
| `plugins/TTFImporter/TTFFont.js` (94)             | `TTFFont.cpp` (60)                     | 5 / 0                                             | C                     | wave-16 fixes hold; rest unread                                                                                                                                                                                                                                                                                                                                                    |
| `plugins/TTFImporter/TTFFontManager.js` (152)     | `TTFFontManager.cpp` (120)             | 3 / 0                                             | C                     | §6                                                                                                                                                                                                                                                                                                                                                                                 |
| `plugins/BAMImporter/BAMFontManager.js` (78)      | `BAMFontManager.cpp` (70)              | 3 / 0                                             | C                     | —                                                                                                                                                                                                                                                                                                                                                                                  |
| `plugins/GUIScript/GUIScript.js` (4 768)          | `GUIScript.cpp` (13 000+)              | 18 / 9                                            | **M** (bridge census) | `Init`/`LoadScript`/`RunFunction`/`RunPyFunction`/`ExecFile`/`ExecString`/`AssignViewAttributes`/`ConstructObject*` are the `ScriptEngine` interface, folded into boot's `guiScriptEngine` (`boot.js:6658+`). **All 40 `gs.*` reads in the binding bodies are supplied** (facade literal `boot.js:6113` + `dialogGuiSvc`:5801 + `scriptCoreSeams`) — W18-S5-03 **confirmed fixed** |
| `plugins/TGAImporter/*` · `plugins/VVCImporter/*` | _no oracle plugin dirs at this commit_ | —                                                 | C                     | port-only importers; their absence upstream is a recorded engine addition (`ports/port-files.md`), not a gap                                                                                                                                                                                                                                                                       |

---

## §3 Findings

| #         | Sev    | Kind           | Port (file:line)                                             | Oracle cite                                                                                                                                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                          | Evidence                                                                                                                                                                                 | Conf |
| --------- | ------ | -------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| W19-S5-01 | **P2** | PARITY         | `core/GUI/GameControl.js:2388`, `:2855`                      | `GameData.h:59` (`AreaTarget = 32`); `GameControl.cpp:2368`, `:1470` (`gamedata->GetSpecialSpell(spellName) & SpecialSpell::AreaTarget`)                                       | both click-to-cast gates mask the special-spell word with the literal `1` — that is `SpecialSpell::Identify` (`GameData.h:54`), not `AreaTarget` (32). The port's own enum at `core/GameData.js:98` says `AreaTarget: 32` and `SPLImporter.js:38` uses it correctly; only these two sites are wrong                                                                                                                                              | both mask sites read against the header; the enum home grepped tree-wide                                                                                                                 | high |
| W19-S5-02 | **P2** | SILENT-FAILURE | `core/GUI/GameControl.js:2514`; supplier `boot.js:4482–4573` | `GameControl.cpp:2212–2213` (`CheckVariable(pc, "AR0500_Visited", "GLOBAL") == 1`)                                                                                             | `services.checkVariable` is on **no** bag the control is built with (`boot.js:4808` and `:5404` carry it on other bags), so `undefined === 1` is always false and `ShouldTriggerWorldMap` is **always false**: PST's whitelist world-map travel (`ar0100`…`ar0600`/`toNNNN`) never fires from an exit click                                                                                                                                      | bag census (`this.services.<name>` diff vs the ctor literal) + both bodies read                                                                                                          | high |
| W19-S5-03 | **P2** | SILENT-FAILURE | `core/GUI/GameControl.js:579`, `:589`                        | `GameControl.cpp:2736` (`dialoghandler->EndDialog()`), `:2747` (`if (!core->InCutSceneMode())`)                                                                                | two more unsupplied names in `ChangeMap`: the area change never ends the active dialogue (leaving `DF_IN_DIALOG` → `IgnoreEvents` set on the control), and the cut-scene guard is **inverted** by `!undefined` — every map change forces `ScreenFlags::CenterOnActor`, so a scripted viewport move during a cutscene is overridden. Same shape as the closed `W18-S5-01`                                                                         | both bodies read; `DialogHandler.endDialog` exists (`core/DialogHandler.js:161`) but nothing routes it here; `inCutSceneMode` lives on 6 other bags (`boot.js:4662,4772,4975,5077,5115`) | high |
| W19-S5-04 | **P3** | DEAD           | `core/GUI/GameControl.js:299`, `:464`                        | `GameControl.cpp:103` (`AlwaysRun = GetDictionary().Get("Always Run", 0)`), `:108–110` (`"Center"` → `AlwaysCenter`), `:2890` (`GetDictionary().Set("Always Run", AlwaysRun)`) | the "Always Run" and "Center" options are inert: the ctor hard-codes `AlwaysRun = false` and never reads `"Center"`, and `toggleAlwaysRun` writes through an unsupplied `services.setDictionary` (the bag has `getDictionary` only)                                                                                                                                                                                                              | both sides read; `pst/GUIOPT.js:388` binds the checkbox to the same variable nothing writes                                                                                              | high |
| W19-S5-05 | **P3** | DEAD           | `core/GUI/GameControl.js:754`, `:501`                        | `GameControl.cpp:1220–1223` (`displaymsg->DisplayString(...)`), `View.h:183` (`IsDisabled()`)                                                                                  | `DisplayString`'s "Duplicate Floating Text" subtitle branch reads an unsupplied `services.displayString`; `isDisabled()` ORs an unsupplied host seam (`services.isDisabled`) onto the View flag, where upstream `GameControl` has no override at all — two dead reads                                                                                                                                                                            | bag census + both bodies                                                                                                                                                                 | high |
| W19-S5-06 | **P3** | PARITY         | `core/GUI/GameControl.js:2928`                               | `GameControl.cpp:443` (`} else if (!window->IsDisabled()) {`)                                                                                                                  | `WillDraw` guards the scroll-cursor clear on the **control's** `isDisabled()` where upstream tests the **window's**. With a top window open (inventory/options) the port clears the game window's cursor; upstream leaves it. The port's own `dispatchEvent` comment (`:728–733`) calls this exact confusion out as fixed — the second site was missed                                                                                           | both bodies read                                                                                                                                                                         | high |
| W19-S5-07 | **P3** | PARITY         | `core/GUI/GameControl.js:1832–1840`                          | `GameControl.cpp:1155–1161`                                                                                                                                                    | `OnKeyRelease` branch order inverted: upstream dispatches `GEM_MOD_CTRL` to `OnCheatKeyRelease` **first** and only then switches on the keycode; the port tests `GEM_TAB` first and returns, so **CTRL+TAB** hides the overhead names and never reaches the cheat-key handler                                                                                                                                                                    | both bodies read line by line                                                                                                                                                            | high |
| W19-S5-08 | **P3** | PARITY / STALE | `plugins/PLTImporter/PLTImporter.js:59`, `:72`               | `PLTImporter.cpp:44–70` (no per-pixel skip; `fmt(…, 0)` → **Amask 0**), `Pixels.cpp:196` (`else if (HasColorKey && pixel == ColorKey) a = 0`)                                  | the PLT colour key is folded into the decoder with an invented predicate (`color.r===0 && color.g===255 && color.b===0` → skip) that upstream does not have, and the fix comment's "**metadata only in both engines**" is false: upstream's format has `Amask 0`, so the key **does** apply — a pure-green entry at `intensity != 0xff` is opaque upstream and transparent here. (W18-S5-04's _constant_ is right; the surrounding claim is not) | both decoders read; `PixelFormat` ctor args `:163–169`; `rgba32Bit()` masks `Pixels.js:101`                                                                                              | high |
| W19-S5-09 | P3     | STALE          | `scripts/report-unsupplied-services.mjs`                     | — (instrument, not oracle)                                                                                                                                                     | the gate still cannot see `this.services.<name>?.(`: at `56df0800` it reports **17** unsupplied names tree-wide and **none** of W19-S5-02…05's six, which is why the family has now survived four waves in two different files. **Not** the open `DOC-10` (bare `:NNNN` cites) or `GUI-5` (named cites → definition) rows: this is the third gate, and neither covers it                                                                         | instrument run (output above), plus the six names grepped in `boot.js`                                                                                                                   | high |

Severity: **P0 0 · P1 0 · P2 3 · P3 6.**
Kind: **PARITY 4 · SILENT-FAILURE 2 · DEAD 2 · STALE 2** — nine rows across four kinds; W19-S5-08 is both
PARITY and STALE and is counted in each.

---

## §4 Detail

### W19-S5-01 — `SpecialSpell::AreaTarget` masked with `Identify`'s bit (P2, PARITY)

Oracle, `core/GameData.h:53–62`:

```cpp
enum SpecialSpell {
	Identify = 1, // any spell that cannot be cast from the menu
	...
	AreaTarget = 32, // any spell that requires their ability header targets changed to area (knock)
```

Oracle, `core/GUI/GameControl.cpp:2368` (`PerformSelectedAction`) and `:1470` (`UpdateCursor`):

```cpp
if (targetMode == TargetMode::Cast && !(gamedata->GetSpecialSpell(spellName) & SpecialSpell::AreaTarget)) {
	//the player is using an item or spell on the ground
	targetTypes |= GA_POINT;
	TryToCast(selectedActor, p);
...
		bool ignoreSM = gamedata->GetSpecialSpell(spellName) & SpecialSpell::AreaTarget;
```

Port, `core/GUI/GameControl.js:2385–2391` and `:2852–2856`:

```js
		if (
			this.targetMode === TargetMode.Cast &&
			!((this.services.getSpecialSpell?.(this.spellName) & 1) /* SpecialSpell::AreaTarget */)
		) {
			// the player is using an item or spell on the ground
			this.targetTypes |= GA.POINT;
			this.tryToCast(selectedActor, p);
...
			const ignoreSM = Boolean(this.services.getSpecialSpell?.(this.spellName) & 1); // AreaTarget
```

The comment names the right constant; the literal is the neighbour's. `1` is `Identify`, and the port already
has the correct home (`core/GameData.js:98` `AreaTarget: 32`, used correctly at
`plugins/SPLImporter/SPLImporter.js:38`).

**Consequence.** `PerformSelectedAction` runs for every click that is not on a targetable actor (a door, a
container, a travel region, the ground). For an **AreaTarget** spell (Knock is the canonical one) upstream
skips the ground-cast branch and routes to `HandleDoor`/`HandleContainer`; the port takes the ground-cast
branch, sets `GA_POINT` and casts at the click point. For an **Identify**-flagged spell the port does the
opposite — it refuses the ground cast upstream allows. The `UpdateCursor` twin then greys (or fails to grey)
the cast cursor on blocked tiles: knock shows a grey/invalid cast cursor where upstream shows the valid one,
which is the visible half of the same wrong bit. This is the click-to-cast path wave 18 ranked first; the
`SpecialSpell` mask was the one line in it nobody opened.

### W19-S5-02 — `checkVariable` is unsupplied, so PST whitelist travel is dead (P2, SILENT-FAILURE)

Oracle, `core/GUI/GameControl.cpp:2208–2213`:

```cpp
bool GameControl::ShouldTriggerWorldMap(const Actor* pc) const
{
	if (!core->HasFeature(GFFlags::TEAM_MOVEMENT)) return false;
	bool keyAreaVisited = CheckVariable(pc, "AR0500_Visited", "GLOBAL") == 1;
	if (!keyAreaVisited) return false;
	...
```

Port, `core/GUI/GameControl.js:2512–2517`:

```js
	shouldTriggerWorldMap(pc) {
		if (!this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT)) return false;
		const keyAreaVisited = this.services.checkVariable?.(pc, "AR0500_Visited", "GLOBAL") === 1;
		if (!keyAreaVisited) return false;
```

`checkVariable` is not a key of the object `new GameControl(screen, {…})` builds (`boot.js:4482–4573`); the
name exists on two _other_ bags (`boot.js:4808` `scriptCoreSeams`-adjacent, `:5404` `actorServices`) — the
wave-18 "seam supplied on a sibling bag" family verbatim. `undefined === 1` is false, so the function returns
before the `pstWMapExits` whitelist is ever consulted and the whole PST exit→world-map path
(`ar0100/to0300`, `ar0200/to0400`, …) is unreachable. The port's comment calls this law "verified,
unit-tested (gamecontrol-handle.test.js)" — the test supplies the seam by hand, which is exactly how the
silence survived.

### W19-S5-03 — `ChangeMap`'s dialog and cut-scene guards (P2, SILENT-FAILURE)

Oracle, `core/GUI/GameControl.cpp:2733–2752`:

```cpp
		SetDisabled(true);
		ClearMouseState();

		dialoghandler->EndDialog();
		overMe = nullptr;
		...
		if (!core->InCutSceneMode()) {
			// don't interfere with any scripted moves of the viewport
			screenFlags.Set(ScreenFlags::CenterOnActor);
		}
```

Port, `core/GUI/GameControl.js:576–592`:

```js
			this.setDisabled?.(true);
			this.clearMouseState();
			this.services.endDialog?.();
			this.overMe = null;
			...
			if (!this.services.inCutSceneMode?.()) {
				// don't interfere with any scripted moves of the viewport
				this.screenFlags |= 1 << ScreenFlags.CenterOnActor;
			}
```

Both names are absent from the bag (`inCutSceneMode` is supplied on six other bags — `boot.js:4662`,
`:4772`, `:4975`, `:5077`, `:5115`, and `dialogHandler?.endDialog()` is called at `boot.js:4752`, in a
different function). Two consequences:

1. **`endDialog`** — a `MoveBetweenAreas*` executed while a dialogue is open (dream sequences, the Irenicus
   dungeon transitions, a banter that changes area) leaves the dialogue running. `GameControl`'s
   `DialogueFlags` keep `DF_IN_DIALOG`, hence `IgnoreEvents` (`GameControl.cpp:2783–2787`), so the new area
   renders but the control swallows keys and clicks until something else ends the dialogue.
2. **`inCutSceneMode`** — `!undefined` is `true`, so the guard **always** takes the branch: every map change
   sets `CenterOnActor`, including the cut-scene case upstream deliberately excludes. This is the inverted
   `!services.exists?.(…)` shape of `W18-S5-01` again, in the same file, one screen further down.

### W19-S5-04 — the "Always Run"/"Center" options are inert (P3, DEAD)

Oracle `GameControl::GameControl` (`:100–110`) and `ToggleAlwaysRun` (`:2887–2891`):

```cpp
	: View(frame), viewport(Point { 0, 0 }, frame.size)
{
	this->AlwaysRun = core->GetDictionary().Get("Always Run", 0);
	ResetTargetMode();
	SetCursor(nullptr);
	int lookup = core->GetDictionary().Get("Center", 0);
	if (lookup) {
		screenFlags.Set(ScreenFlags::AlwaysCenter);
	}
...
void GameControl::ToggleAlwaysRun()
{
	AlwaysRun = !AlwaysRun;
	core->GetDictionary().Set("Always Run", AlwaysRun);
}
```

Port ctor `:299` (`this.AlwaysRun = false;`) — no dictionary read; nothing reads `"Center"` anywhere in the
port (`grep '"Center"'` = 0 hits in `packages/engine/src`); `toggleAlwaysRun` `:462–465` writes through
`this.services.setDictionary?.("Always Run", …)`, and the bag has `getDictionary` (`boot.js:4535`) but no
`setDictionary`. So the ini keys never reach the control and the control never writes them back:
`pst/GUIOPT.js:388`'s checkbox reads a variable that stays at its `defaults.ini` value forever, and
`createMovement`'s `tryToRun || this.AlwaysRun` (`:649`) can never take the "always run" branch.
`"Center"` is read at exactly one place upstream (`GameControl.cpp:108`, a user ini key) and at none here.

### W19-S5-05 — two more dead reads in `GameControl` (P3, DEAD)

`DisplayString` (`GameControl.cpp:2711–2726`) adds the hovered actor's overhead text to the message window
when `"Duplicate Floating Text"` is set; the port's `displayString` (`:750–757`) reads
`this.services.displayString?.()` — absent from the bag — so the option is a no-op. `isDisabled()` (`:500–503`)
ORs `this.services.isDisabled?.() ?? false`, a name that exists on no bag and that upstream does not have at
all (`View.h:183` is the only `IsDisabled`; `GameControl.h` declares no override), so the extra clause is dead
weight in the engine — a host-shaped convenience with zero writers (`grep services.isDisabled` = this line
only).

### W19-S5-06 — `WillDraw`'s cursor clear tests the control, not the window (P3, PARITY)

```cpp
// GameControl.cpp:443–445
	} else if (!window->IsDisabled()) {
		window->SetCursor(nullptr);
	}
```

```js
// GameControl.js:2928
		} else if (!this.isDisabled()) {
			this.services.setScrollCursor?.(null);
```

`window->IsDisabled()` is the _window's_ `Disabled` flag — set by `Window::DisplayModal`/`WindowManager` while
a top window is open — whereas `View::IsDisabled()` is this control's own flag, which only `changeMap`
toggles (transiently, `GameControl.js:576`/`:594`). So while a top window is open the port clears the game window's scroll cursor where upstream
leaves it, and the cursor can flicker as the viewport settles. The port already knows this distinction: the
`dispatchEvent` comment at `:728–733` records fixing exactly this confusion for the dispatch gate
(`W18`-era r1694e) and cites `GameControl.cpp:687–690`; `WillDraw` was not swept with it.

### W19-S5-07 — `OnKeyRelease` checks TAB before the cheat-key dispatch (P3, PARITY)

```cpp
// GameControl.cpp:1153–1161
bool GameControl::OnKeyRelease(const KeyboardEvent& key, unsigned short mod)
{
	if (mod & GEM_MOD_CTRL) {
		return OnCheatKeyRelease(key, mod);
	}
	switch (key.keycode) {
		case GEM_TAB: // remove overhead partymember hp/maxhp / names
			DisplayHeadHPNames(false, viewport);
```

```js
// GameControl.js:1831–1840
	onKeyRelease(key, mod) {
		if (key.keycode === GEM_KEY.TAB) { … this.services.displayHeadHPNames?.(false, this.viewport); this.tabReveal = false; return true; }
		if (mod & GEM_MOD.CTRL) return this.onCheatKeyRelease(key, mod);
```

Releasing CTRL+TAB upstream runs the cheat-key handler (which consumes everything, `:1148–1150`); the port
hides the overhead names and returns before it. Narrow (TAB has no cheat-key arm), but it is a branch-order
divergence in a machine where order is the law, and the `tabReveal` state it also clears is a port addition
that the CTRL path never reaches.

### W19-S5-08 — the PLT colour key lives in the decoder, and the fix comment overstates (P3, PARITY/STALE)

Oracle `PLTImporter::GetSprite2D` (`:37–70`) writes **every** pixel (`*dest++ = .b/.g/.r` then
`0x00`/`0xff`), and publishes the key on the format — whose `Amask` is the literal `0`
(`PixelFormat fmt(4, red_mask, green_mask, blue_mask, 0)`), so `Pixels.cpp:196`'s
`else if (format.HasColorKey && pixel == format.ColorKey) a = 0;` **is** live for these sprites.

Port `plugins/PLTImporter/PLTImporter.js:55–60, 67–76`:

```js
					if (intensity === 0xff) continue;
					const color = palettes[bytes[src + 1]]?.colors[intensity];
					if (!color || (color.r === 0 && color.g === 255 && color.b === 0)) continue;
					pixels.set([color.r, color.g, color.b, 255], (y * width + x) * 4);
...
			// The key is metadata only in both engines: `ReadRGBA` tests `format.Amask` first …
			format.HasColorKey = true;
			format.ColorKey = format.Gmask; // == green_mask 0x0000ff00
```

The **constant** is now right (W18-S5-04 confirmed fixed, and deriving it from `Gmask` is the right shape),
but two claims in the same block are not: (a) the pure-green skip is a decoder-level invention upstream does
not have — and it also zeroes the RGB, where upstream stores the palette colour with alpha 0; (b) "metadata
only **in both engines**" is false. Upstream's format has `Amask 0`, so the key applies and a pure-green
palette entry with `intensity != 0xff` renders **opaque** there while the port drops it. In the port the key is
dead (`rgba32Bit()` sets `Amask 0xff000000`, `Pixels.js:101`), which the sentence states correctly for the
port alone. Shipped PLT art is unlikely to carry opaque pure green, so this is cosmetic in practice — the
finding is the unmarked second decoder-side key and the wrong cross-engine claim.

### W19-S5-09 — the supply-side gate still cannot see `this.services.<name>?.(` (P3, STALE, instrument)

`node --max-old-space-size=1024 scripts/report-unsupplied-services.mjs` at `56df0800` reports **17** names
tree-wide, of which exactly one is in this slice (`ignoreEvents`, a false positive from a _comment_ at
`core/GUI/GameControl.js:733`). None of `checkVariable`, `endDialog`, `inCutSceneMode`, `setDictionary`,
`displayString`, `isDisabled` appears — the six dead reads of W19-S5-02…05. The wave-18 master already names
this blindness as the reason `W18-S5-01/02` survived three waves; it is still there, so the next instance
survives too. The shape the gate needs is `(?:this\.)?services\.<name>?\.\(` diffed against the object literal
the consumer is constructed with (the probe parked at `grb-tmp/audit19/s5/bag-census.mjs` does exactly this
for one file: 40 reads, 6 missing).

---

## §5 Verified clean (do not re-derive) + wave-18 spot-checks

**`GameControl`'s whole remaining 1 900 lines — wave-18 §9 #1, executed.** `tryToCast` (`:2600–2646`) ↔
`GameControl.cpp:1853–1907` and `#tryToCastActor` (`:2609–2714`) ↔ `:1909–1976`: the `spellCount >= 1000`
PST sentinel (`-= 1000`, `aural = false`), the `!spellCount → ResetTargetMode` guard **before** `stop()`, the
`source !== tgt && tgt.untargetable(spellName, source)` gate with `DisplayConstantStringName(NoSeeNoCast, RED,
source)`, `spellCount--`, the `NIDSpecial5/6/7` triple, `resref0Parameter = spellName | si.SpellResRef`,
`int0/1/2 = spellSlot/spellIndex/UI_SILENT`, `if (!aural) |= UI_NOAURA`, `if (spellCount) |= UI_NOAURA |
UI_NOCHARGE`, and the trailing `if (!spellCount) ResetTargetMode()`. The point overload's
`targetTypes & GA_POINT` gate and the `SpellPointNoDec/SpellPoint/UseItemPoint` triple match. Both
"GenerateAction failed" logs are marked rule-12 port additions over upstream's null dereference.
`tryToAttack`/`tryToDefend`/`tryToPick`/`tryToDisarm`/`tryToTalk` ↔ `:1803–1851,1978–1991` exact
(`SEX_ILLUSION`, `puppet_ref` param 3, `NIDSpecial3/4/1`, `RemoveTraps/PickLock/PickPockets`, the
`ST_PROXIMITY` guard, `setTarget` on the dialog handler).

**The cheat-key machine (`onCheatKeyRelease`, `:1378–1627`)** — all 40 limbs vs `:886–1151`: the three
static cycle tables (`fogFlags`/`wallFlags`/`mapFlags`), `'c'`'s `SetSpellResRef(TestSpell)` +
`CastSpell`/`CastSpellEnd`/`CastSpellPointEnd`, `'i'`'s `core->Roll(1,size,0)` + `MC_EXPORTABLE` skip loop,
`'j'`'s `MoveBetweenAreasCore`, `'r'`/`'Y'`/`'y'` effect creation, `'v'`'s `RAND(0,29)` +
`ExploreMapChunk`, `'1'`'s `NewStat(IE_ARMOR_TYPE,1,MOD_ADDITIVE)`, the `'4'..'7'` debug flag cycles with
`DebugPropVal = 0`, the `'Y'`→`'y'` fallthrough, and the unconditional `return true`.

**`View`'s draw + clip stack — wave-18 §9 #9, executed.** `draw` ↔ `View.cpp:237–308` (invisible gate,
`clip ∩ drawingFrame`, empty-frame cull, clip push/restore, `invalidateDirtySubviewRegions` **before**
`needsDraw`, `needsDraw` **before** `willDraw`, `invalidateSubviews(invalidationRegion())` +
`drawBackground` + `drawSelf`, unconditional `drawSubviews`, `drawAfterSubviews`, `didDraw`, `dirty = false`,
DebugMode::VIEWS overlay incl. the `0xffffffff` id mask and the literal `\\n` in the format string);
`drawBackground`'s bg-rect-then-sprite order and `BlitFlags::NONE`; `DrawingFrame`; `HasBackground`;
`IsOpaque`; `HitTest`; `SubviewAt`'s reverse order + recursive descent; `AddSubviewInFrontOfView`'s
front-after-back splice; `MarkDirty`'s ancestor bubble (the recorded boolean-flag deviation);
`DirtySuperViewRegions`; `InvalidateSubviews`' intersect-then-recurse; `NeedsDraw`; `ResizeSubviews`' four
autoresize pairs + the parent `MarkDirty`. **Window**: `RecreateBuffer`/`UseScaleBuffer`/`DrawWithoutComposition`/
`WillDraw` (push back buffer, then scale buffer)/`DidDraw` (pop + `BlitVideoBufferFully`)/`DrawAfterSubviews`
(half-trans black, scaled size)/`IsOpaque` (AlphaChannel)/`SetFocused`'s guard triple/`SubviewRemoved`'s
re-focus sweep/`RegisterHotKeyCallback`'s `< 0x20` refusal/`DispatchKey` (hotkeys → keyView → window)/
`OnKeyPress` (IgnoreEvents, ESCAPE+mod 0, ScrollView super, eventProxy).

**`WindowManager`'s draw half.** `DrawMouse`'s `MOUSE_NONE` gate + the PST `IsOverLastActor`/`GetOverheadOffset`
lift; `DrawCursor`'s four-step priority and the GREY+BLENDED pair; `DrawTooltip`'s `trackingWin` clock reset,
`empty ? ToolTipDelay : 0`, the `tooltip.reset` text-change test, the `DS_TOOLTIP` stop-then-play pair, the
`halfW`/`halfH` bounds **including the upstream y-lower-bound-`halfW` quirk** (`:580`, preserved and
commented), the `MOUSE_NO_TOOLTIPS` gate; `DrawWindowFrame`'s `STON` edge maths + `SetScreenClip(nullptr)`;
`GetScreenshot`/`GetScreenshotPreview`; `DrawTooltip`'s audio handle. **No HOST-LEAK**: the tooltip is the
engine's own `Tooltip`/`TooltipBackground` with the engine's `Font`, and the only seam is
`getAudioPlayback()` → `PlayDefaultSound` (an engine mechanism behind a host port, rule 14-clean).

**`Control`** — ctor defaults (`Value = INVALID_VALUE`, `MaxValueRange`, `repeatDelay 0`), the
`SetValue`→`UpdateDictValue`→`PerformAction(ValueChange)`→`MarkDirty` order, `SetValueRange`'s
`Value != INVALID` re-clamp, `BindDictVariable`'s blank-name-then-range-then-value-then-name sequence with
the `SET` vs lookup split, `UpdateDictValue`'s `curVal = SET ? INVALID : 0` + `win->RedrawControls` vs
`UpdateStateForVar`, `PerformAction`'s no-window WARNING (SCROLLBAR exempt) and the responder-stack push/pop,
`StartActionTimer`'s `delay || ActionRepeatDelay` + `SetActionInterval` first-fire retime, `OnMouseUp`'s
`repeats > 1 → repeats = 1` recursion, `OnTouchDown/Up`'s 500 ms + `GEM_MB_MENU` long press, `OnKeyPress`'s
`GEM_RETURN → PerformAction()` (the `View::OnKeyPress` tail is `false`, so the JS `&&` is equivalent).

**`Tooltip`** — `TooltipBackground` (ctor asserts as throws, `Reset`'s two `animationPos` cases,
`MaxTextSize`'s `margin*2`, `Draw`'s `dp` centring + `bgclip` + the unroll advance with the `maxw` clamp) and
`Tooltip` (`setText`'s `StringSizeMetrics` with `background->MaxTextSize()` or `Size(128,128)`, `Draw`'s
centre-then-`maxs.h` re-seat, the `IE_FONT_ALIGN_CENTER|MIDDLE` print).

**`Font`'s measurement half** — `StringSize` (`:569–665`) is a literal translation, `ieWord` 16-bit wraps
included (the port keeps `& 0xffff` on `lineW`/`wordW`/`spaceW`, which is easy to "fix" away);
`StringSizeWidth` (`:539–567`) with the `chrW -= kerning` wrap; `RenderText` (`:246–385`) with the
`find_first_not_of(WHITESPACE_STRING_W)` walk (`\n\t\r `, `String.h:21`), the word-by-word rewind loop
(`find_last_of(' ')`/`substr`/`prevPos = linePos - 1`), `linePos == 0` bail, `dp` accumulation and the
trailing-newline `point` adjustment.

**`Animation::NextFrame`** — everything at `:71–124`, `paused` re-anchor included, plus
`& 0xffff` on `frameIdx` (`Animation.h:38`); `GetSyncedNextFrame` (`:126–143`).

**`BAMImporter`'s read/decode half (never read by waves 16–18)** — V1 header order
(frameCount `ieWord`/cycleCount `ieByte`/`CompressedColorIndex` `ieByte`/Frames/Palette/FLT) ↔ `:40–70`;
V2 (frames/cycles/blocks + Frames/Cycles/DataStart) ↔ `:39–69`; the frame table `ReadSize` then
**signed** `ReadPoint` + the `0x80000000` RLE bit ↔ `:78–93`; the V2 `dataBlockIdx/dataBlockCount` pair; the
palette's `b,g,r,a` with `a = a ? a : 255` ↔ `:104–121` (`Palette.fromBGRA`); `ReadRLESource`'s
`min(Remains, 2·Area)` ↔ `:134–141`; `decodeRLEData(raw, {w,h}, key)` ↔ `DecodeRLEData`; `CacheFLT`'s
`index_t` sum with the 0xffff hole ↔ `:233–247`; and `applyPalette`'s `idx === colorKey ? 0 : c.a` ↔
`Pixels.cpp:175–185`, which is the paletted branch **before** the `Amask` test and therefore correct in
upstream too.

**`Palette.fromBGRA`**, **`BMPImporter`'s colour table** (`Seek(Size-24, CURRENT)` == `14 + headerSize`,
`a == 0 → 0xff`, `PaddedRowLength` pad, the `BI_*` refusals), **`TextArea::UpdateTextFrame`/`UpdateScrollview`**
(the `cr` read at entry, one `Update()`, `h = 0`, the speaker-picture shift, the DIALOGUE_SCROLLS pair, the
blank-space option growth, the `dialogScrollTarget >= 0` split), **`CharAnimations::SetupColors`**' top half
(PST `COLORCOUNT` slots of 32 from the end backwards, the `MBER_BL`/`NINE_FRAMES` special-palette refs, the
paperdoll branch, the colour-mod tail).

**The Python bridge (facade side, this wave's census).** All **40** distinct `gs.<name>` reads inside
`GUIScript.js`'s binding bodies resolve on the object `installPythonBindings` receives — `guiScriptSvc()`
(`boot.js:6113`, 316 literal keys) + `dialogGuiSvc()` (`:5801`) + `scriptCoreSeams` (`:6041–6059`). The three
apparent misses are a comment (`gs.cache`, `:418`), another comment (`gs.clearMessageLabel`, `:946–949`) and a
self-written memo (`gs._actionButtons`, `:1496–1514`). Two `GemRB.*` bindings whose `?.` would have hidden a
miss are exact: `CreateView`'s inner bag now carries `getAnimationFactory` (`:6190`),
`getScrollbarTemplate` (`:6185`), `getFont`, `getButtonFont`, `getWorldMap`; `LoadSymbol` reaches
`cache.peekIds` (`boot.js:3531`); `TextArea_ListResources` reaches `getResourceDirectory` (`:6647`).

**Wave-18 row spot-checks — 9 re-checked, all confirmed (none re-reported).**

| Row                                  | Verdict                       | Evidence at `56df0800`                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S5-01 `services.exists`          | **confirmed fixed**           | bag now carries `exists` with a lazy `actorServices.gameData` resolution and a rule-12 log when GameData is absent (`boot.js:3476–3488`); the negative test can no longer fire                                                                                                                                                                           |
| W18-S5-02 `randomFlip`/`rand`        | **confirmed fixed**           | `boot.js:3490–3491` (`() => RandomFlip()` / `(min,max) => RAND(min,max)`); the census finds no other missing draw                                                                                                                                                                                                                                        |
| W18-S5-03 eight facade names         | **confirmed fixed**           | `loadSymbol` `:3531`, `getAnimationFactory` `:6190`, `getScrollbarTemplate` `:6185`, `getWorldMap` (facade key), `closeCurrentContainer` `:6645`, `getResourceDirectory` `:6647`; `worldMapSeams` no longer read; the 40-read census is clean                                                                                                            |
| W18-S5-04 PLT `ColorKey` word        | **confirmed fixed**           | `PLTImporter.js:76` `format.ColorKey = format.Gmask` == `0x0000ff00` == `green_mask` (`PLTImporter.cpp:63–66`). The _comment_ beside it is now the subject of W19-S5-08                                                                                                                                                                                  |
| W18-S5-05 MOS colour key             | **confirmed fixed**           | `MOSImporter.js:110–127` rebuilds the whole `Col.a`-inclusive word and compares it to `GREEN_KEY`, matching `Pixels.cpp:196` with `Amask == 0`; the fold is now documented at the limb                                                                                                                                                                   |
| W18-S5-06 PVRZ `fmtHi`               | **confirmed fixed**           | `PVRZImporter.js:76–83` reads both halves in stream order and refuses on `fmtHi !== 0`                                                                                                                                                                                                                                                                   |
| W18-S5-07 PVRZ dimension refusal     | **confirmed kept + recorded** | `decisions.md:11040` (**W18-S5-07** section) states the deviation and the rule-21 reason                                                                                                                                                                                                                                                                 |
| W18-S5-08 ScrollBar invented members | **confirmed fixed**           | `grep -n 'textarea' core/GUI/ScrollBar.js` = 0 hits; `setScrollbar` no longer calls `setTextarea`                                                                                                                                                                                                                                                        |
| W18-S5-09 logger owner string        | **confirmed fixed**           | the oracle has **both** spellings — singular at its 16 `unhandled stance` sites, plural at `CharAnimations.cpp:59`, `:1145`, `:1365`, `:1385`. The port has 18 singular + 4 plural, and the four plural ones are exactly the oracle's four: `CharAnimations.js:987`, `:2316`, `:2342` and `Avatars.js:134` (the loader fold's "critical animation file") |

**Ledger cross-check.** The only rows open in my slice are cite-truthfulness ones and are left alone per the
brief: `DOC-10`'s bare-cite ratchet (44 suspects, 3 of them in `core/GUI/GameControl.js`) and `GUI-5`'s
named-cite backlog (8 left, 5 of them in `core/GUI/GameControl.js`). Nothing in this report re-states either;
W19-S5-09 is a different gate (`report-unsupplied-services.mjs`), which neither row covers.

Census resolutions (why no missing method is reported): `GetCycleSize` → `AnimationFactory.getCycleSize`
(`CharAnimations.js:62`, `WorldMap.js:111`); `GetFrameInternal` → `#decodeV1`; `Blit`/`GetSprite2Dv2` (MOS) →
the block loop; `getSprite2DDXT5`/`GetPalette` (PVRZ) → one `getSprite2D`; `Read8To8` (BMP) → the indexed
row loop; `Close` (PNG) → `dispose`; `TextArea::InsertText` is **commented out upstream**
(`TextArea.cpp:512–518`); `AvatarTableLoader::Get` → `getAvatarStruct`; `Palette::cbegin/cend` and every
`std::` name (`transform`, `sort`, `fill`, `copy`, `copy_n`, `make_pair`, `swap`, `Get`) are library calls, not
class definitions; `EventMgr::Register/UnRegisterEventMonitor` exist at `EventMgr.js:410`/`:415`;
`SDL20VideoDriver::ProcessEvent` and `GUIScript::Init/LoadScript/RunFunction/RunPyFunction/ExecFile/ExecString/
AssignViewAttributes/ConstructObject*` are the driver/`ScriptEngine` interface, folded into boot.

---

## §6 Blind spots (unverified — do not read as clean)

| Area                                                                                                                                         | Why, and what to read                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/TextSystem/TextContainer.js:1–1115`                                                                                                | **never read by any wave.** 53 oracle definitions; the whole line-box/wrap/anchor layout (`TextContainer.cpp` 1 010 lines) is unverified — and it is the layout engine `renderText` defers to. Highest-value unread file in this slice. Start at `SplitLines`/`LayoutRun`/`PlaceGlyph` and the `ContentContainer` margin arithmetic |
| `plugins/CHUImporter/CHUImporter.js:1–737`                                                                                                   | never read; 4 oracle defs but the file is 737 lines of layout + `ScrollView`/`SBGLOB` clone logic. Check the control-record field order, the id/`ControlID` assignment, the `WindowPosition` pack and the `0-size` guards (rule 21)                                                                                                 |
| `plugins/PNGImporter/PNGImporter.js` inflate/unfilter half (`:200–615`)                                                                      | wave-18 §6 item, still open. The zlib/inflate + Paeth unfilter path has no decode vector; only `getPalette`'s `num_alpha` law was ever checked                                                                                                                                                                                      |
| `plugins/TTFImporter/TTFFont.js` / `TTFFontManager.js` (94 + 152)                                                                            | census only; wave-16's `W16-S5-08/09` fixes hold but no other body has been read (metrics, `RenderText`-vs-Font parity, the `AliasBlank` fold)                                                                                                                                                                                      |
| `plugins/GUIScript/GUIScript.js`'s ~160 inline binding bodies                                                                                | this wave censused the _supply_ side (40 reads, clean) and read `CreateView`/`ReadActionButtons`/`SetFont`/`DropDraggedItem`; the argument shapes and return conventions of the rest are still unverified — sample 20–30 against `GUIScript.cpp` per binding                                                                        |
| `core/GUI/Button.js:1–881` (45 defs)                                                                                                         | last read in waves 16/17; not re-read this wave. The `BUTTON_PICTURE`/`PULSATING` frame-pair maths and `DrawSelf`'s `setState` ordering are the parts a fix round could have drifted                                                                                                                                                |
| `core/GUI/ScrollView.js:1–408`                                                                                                               | not re-read. `ScrollTo(Point, ieDword)`'s animation timer and `ContentRegion`/`Update`'s scroll-bar sync are the risky halves (they feed `TextArea`'s `updateTextFrame`, which this wave _did_ verify)                                                                                                                              |
| `core/GUI/WorldMapControl.js:1–524`                                                                                                          | never read by any wave; its `getWorldMap` seam is now supplied, so the link-geometry law (`ConvertPointToMap`/`DrawLinks`/travel-click) is verifiable but unverified                                                                                                                                                                |
| `core/GUI/TextSystem/GemMarkup.js:1–192` vs 251                                                                                              | unchanged since the wave-13 read; colour-tag parsing is unverified against `GemMarkup.cpp`                                                                                                                                                                                                                                          |
| `core/ScriptedAnimation.js:1–759`, `core/AreaAnimation.js:1–250`, `core/CharAnimations.js:1050–2599`                                         | cited as case-pinned in waves 14–18 and taken as read here; this wave only re-read `setupColors`, the two `exists` sites and the owner strings                                                                                                                                                                                      |
| `core/MoviePlayer.js`, `core/Particles.js`, `core/Polygon.js`, `plugins/MOSImporter.js` decode body, `plugins/BMPImporter.js` 4-bit/RLE rows | mechanical only                                                                                                                                                                                                                                                                                                                     |
| A live boot / live window tree                                                                                                               | every claim here is static. `View::Draw`'s clip stack, `WillDraw`'s cursor clear and the `GameControl` seams were never exercised through `WindowManager.DrawWindows` on a real pack; a `?game=bg2` boot after the W19 fixes is the only way to see the endDialog/cut-scene pair bite                                               |
| The six dead seams' _reachability_ proof                                                                                                     | W19-S5-02/03 are unreachable-_on-PST_-or-cutscene-only in the shipped content I could read (`unhardcoded/`), but I did not census the PST exit names against `ar0100`/`ar0500`'s WED, so the "PST travel always dies" claim is a code-path claim, not a content census                                                              |
| `plugins/TGAImporter/` and `plugins/VVCImporter/`                                                                                            | present in the port, absent from the oracle at `cf82209b`; I did not read their port-manifest rows to confirm the addition is recorded (rule 2) — a cheap wave-20 check                                                                                                                                                             |

Nothing in this report is inferred from a JS comment alone: every finding quotes an oracle line opened in
`_blobs_/gemrb-master/gemrb/` and a port line read at `56df0800`. Parked, unapplied helper scripts (read-only,
under `grb-tmp/audit19/s5/`): `census.mjs`, `table.mjs`, `bag-census.mjs`, `facade-census.mjs`,
`facade2.mjs`.
