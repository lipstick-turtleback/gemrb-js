# S5 — the GUI engine (all 26 core/GUI files), animation & render law, the image/CHU/BAM/PLT/TTF/PVRZ/MOS/BMP plugins, and the Python-bridge surface

Wave-18 parity audit · 2026-12-08 · slice S5 · **verification only** (no engine/test/docs edit; AGENTS.md rule 20).

**Tree state.** `git rev-parse --short HEAD` = **`c2a0dbe5` (r2199)**, `git status --short` shows only the wave-18
report directory (untracked, created by this wave); no engine/test/docs file was dirty. Every port line below
was read at `c2a0dbe5`. Oracle: `_blobs_/gemrb-master/gemrb/` @
`cf82209b9b668ffb3ff888dc64080214044cc304`, cited relative to `gemrb/`. Method: `grb-tmp/audit18/BRIEF.md`
§Method 1–5. Laws: `AGENTS.md`; error families: `docs/engine/verification/lessons-learned.md`.

**Scope (58 engine files I owned).**

- `core/GUI/` (26): `Button` `Console` `Control` `EventMgr` `GUIAnimation` `GUIFactory` `GUIScriptInterface`
  `GameControl` `GameControlDefs` `Label` `MapControl` `Progressbar` `ScrollBar` `ScrollView` `Slider`
  `TextArea` `TextEdit` `Tooltip` `View` `ViewInterfaces` `Window` `WindowManager` `WorldMapControl` +
  `TextSystem/{Font,GemMarkup,TextContainer}`
- `core/` render/animation (16): `Animation` `AnimationFactory` `CharAnimations` `Avatars` `Bitmap`
  `ImageMgr` `ImageFactory` `ImageWriter` `Palette` `PalettedImageMgr` `Sprite2D` `SpriteSheet`
  `FontManager` `Particles` `VEFObject` `RGBAColor`
- `plugins/` (12): `CHUImporter/CHUImporter`, `BAMImporter/{BAMImporter,BAMFontManager}`,
  `PLTImporter/PLTImporter`, `TTFImporter/{TTFFont,TTFFontManager,Freetype}`, `PNGImporter/PNGImporter`,
  `MOSImporter/MOSImporter`, `BMPImporter/BMPImporter`, `BMPWriter/BMPWriter`, `PVRZImporter/PVRZImporter`
- `plugins/GUIScript/` (4): `GUIScript.js` (the bridge + facade bag + `PY_BINDINGS`),
  `PythonCallbacks.js`, `PythonConversions.js`, `PythonErrors.js`

Out of slice, used only as provider/caller: `boot.js` (S1 — every `boot.js` line quoted here is a **joint**
finding with S1, supplier location given), `GUIScripts/**` (S6 — the caller side of §4/W18-S5-03),
`apps/game/**` hosts, `core/Video/{Video,Pixels}.js`.

---

## §1 Verdict

**This slice is still a faithful port at the level of law, and the wave-17 fix rounds hold** — the six
`W17-S5-*` rows I re-checked are genuinely closed (§5), the 278-name Python surface is again an exact set
match with **0 missing, 0 invented**, every one of its 278 bindings declares at least the arity the oracle's
`PARSE_ARGS` requires, and `CharAnimations`' 19 suffix builders are literal-for-literal faithful (the wave-17
blind spot, now closed — §5).

**Three defects are real and new.** (a) One seam, `CharAnimations.services.exists`, is read **non-optionally
in effect** at `CharAnimations.js:623` and the only production bag (`boot.js:3449–3458`) does not carry it, so
the inverted test `!undefined` fires and **every TYPE-6 avatar forces `WeaponType = 0`** — drider, elemental,
monk, skeleton, demigorgon (`avatars.2da:131–137`), i.e. a shapeshifted druid's two-hander uses the one-handed
attack animation set (W18-S5-01). (b) The closed `W17-S5-02` fixed **three of the thirteen** lines it cited;
eight facade names its binding bodies read are still absent, so `GemRB.LoadSymbol` is dead (and PST's
`GUIREC.js:352` calls it), `GemRB.CreateView` builds its controls from a sub-bag with no BAM factory and no
scrollbar template although the facade carries working homes for both, and `GemRB.UpdateWorldMap` runs with an
empty seam bag (W18-S5-03). (c) The wave-17 PLT fix (`r2195`) writes the wrong `ColorKey` word —
`0x00ff00ff` is magenta/alpha-0 under `rgba32Bit`, not "green, alpha 0xff" as its own comment says — and the
new pin asserts the wrong constant (W18-S5-04).

**The dominant failure class is unchanged: the supply side of a seam.** `CharAnimations`' bag lacks `exists`,
`randomFlip` and `rand`; the Python facade lacks eight names. Every one of them is an optional call, so nothing
logs and nothing fails. Everything else I read — `GameControl`'s target-mode machine, `MapControl`, `Console`,
`TextEdit`, `TextArea`'s option law, `MOSImporter`, `BMPImporter`, `PVRZImporter`'s DXT maths — matches the
oracle branch for branch.

Residual risk is concentration, not breadth: `GameControl.js`'s ~2 000 lines beyond the input/target hunks,
`View`/`Window`'s draw+clip stack, `WorldMapControl`'s link geometry, `GUIScript.js`'s ~160 inline binding
bodies, and the PNG decoder's inflate/unfilter half (§6).

---

## §2 Coverage

Legend — **D** deep (every body read against the oracle), **M** medium (the file's bespoke law read, the rest
censused + cite-checked), **C** mechanical (method census + cite check + spot sample). `defs` = distinct
`Class::method(` definitions in the oracle TU; `miss` = names with no port counterpart after folds.
Census: `grb-tmp/audit18/census-s5.mjs` (parked, read-only) — **710 oracle definitions across 57 TUs, 65
unmatched by the naive matcher, every one opened and classified** (§5). No port file is missing, no oracle TU
in scope lacks a port module.

### core/GUI (26 files)

| Engine file                                                                                                                                                                                                                                 | Oracle                      | defs/miss           | Depth       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/GameControl.js`                                                                                                                                                                                                                   | `GameControl.cpp` (2 930)   | 86 / 0              | **M** (new) | This wave: `performActionOn` ↔ `:2552–2648` (every EA→ACT mapping, the `targetMode` override chain, the `ResetTargetMode` guard, all six `case` arms), `performSelectedAction` ↔ `:2352–2400`, `onGlobalMouseMove` ↔ `:1667–1714`, `dispatchEvent` ↔ `:687–701`, `resetTargetMode`, `cursor`, the services bag ↔ `boot.js:4442–4560`. All faithful (§5). ~1 900 lines (cheat keys, draw/reticle, `tryToCast`, outlines) still **not** read → §6 |
| `core/GUI/MapControl.js`                                                                                                                                                                                                                    | `MapControl.cpp` (378)      | 17 / 0              | **D** (new) | All 416 lines vs all 378: `updateMap`, `drawFog`, `convertPointTo/FromGame`, `willDraw`'s centred MOS rect, `getViewport`, `drawSelf` (fog gate, party ellipses, note sprites), `clickHandle`, `updateViewport`, `updateCursor`, `mapNoteAtPoint`'s radius, the whole mouse state machine, `onKeyPress`. Faithful (§5)                                                                                                                          |
| `core/GUI/Console.js`                                                                                                                                                                                                                       | `Console.cpp` (165)         | 9 / 0               | **D** (new) | All 220 lines: history recall/execute, `historySetPos` clamp, `saveHistory`/`loadHistory` order, `size_t` wrap. Faithful; the string-for-pair fold is documented in-file                                                                                                                                                                                                                                                                        |
| `core/GUI/TextEdit.js`                                                                                                                                                                                                                      | `TextEdit.cpp` (140)        | 10 / 0              | **D** (new) | Every body: ctor, `setText`, `setBufferLength`, `onTextInput` (the `max - len` underflow, the Alpha/Numeric loop), `setBackground` pair. Faithful                                                                                                                                                                                                                                                                                               |
| `core/GUI/Button.js`                                                                                                                                                                                                                        | `Button.cpp` (724)          | 35 / 0              | M           | `setState`/`updateState`/`getDictOp`/`doToggle` read this wave against `:315–335,560–595`; the rest wave-16/17                                                                                                                                                                                                                                                                                                                                  |
| `core/GUI/TextArea.js`                                                                                                                                                                                                                      | `TextArea.cpp` (753)        | 47 / 4              | M           | `setScrollbar` re-read (W17-S5-04 fix, now faithful); `setSelectOptions`/`clearSelectOptions`/`selectAvailableOption` ↔ `:679–722`; `ContentContainer::Margin` ctor semantics verified                                                                                                                                                                                                                                                          |
| `core/GUI/ScrollBar.js`                                                                                                                                                                                                                     | `ScrollBar.cpp` (264)       | 15 / 0              | M           | found W18-S5-08 (invented write-only members)                                                                                                                                                                                                                                                                                                                                                                                                   |
| `core/GUI/WindowManager.js`                                                                                                                                                                                                                 | `WindowManager.cpp` (807)   | 29 / 0              | M           | `closeWindow` re-read (W17-S5-03 fix holds); §5 lists the equivalences                                                                                                                                                                                                                                                                                                                                                                          |
| `core/GUI/View.js`                                                                                                                                                                                                                          | `View.cpp` (966)            | 77 / 3              | M           | `keyPress`/`keyRelease`/`#enter`/`setEventProxy` re-read; the documented `convertPointFromWindow` deviation still stands (not re-flagged)                                                                                                                                                                                                                                                                                                       |
| `core/GUI/TextSystem/TextContainer.js`                                                                                                                                                                                                      | `TextContainer.cpp` (1 010) | 40 / 0              | M           | `setMargin` overloads verified against `Margin`'s four ctors                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/GUI/TextSystem/Font.js`                                                                                                                                                                                                               | `Font.cpp` (667)            | 15 / 1              | C           | census; the `GlyphAtlasPage` "miss" is an inline class                                                                                                                                                                                                                                                                                                                                                                                          |
| `core/GUI/Control.js`                                                                                                                                                                                                                       | `Control.cpp` (352)         | 27 / 0              | C           | census + `UpdateDictValue` read (`:148–170`, reads no button state)                                                                                                                                                                                                                                                                                                                                                                             |
| `core/GUI/EventMgr.js`                                                                                                                                                                                                                      | `EventMgr.cpp` (535)        | 21 / 6              | C           | the six "misses" are the static accessors ported as module functions (`mouseButtonState`, `modState`, …) — confirmed                                                                                                                                                                                                                                                                                                                            |
| `core/GUI/Label.js` `GUIAnimation.js` `ScrollView.js` `Slider.js` `Tooltip.js` `Progressbar.js` `Window.js` `WorldMapControl.js` `GUIFactory.js` `GUIScriptInterface.js` `GameControlDefs.js` `ViewInterfaces.js` `TextSystem/GemMarkup.js` | same-named TUs              | 0–8 / 0 after folds | C           | census only this wave; `Window`'s 8 + `ScrollView`'s 1 + `WindowManager`'s 2 "misses" are the known inline/fold set (§5)                                                                                                                                                                                                                                                                                                                        |

### core render / animation (16 files)

| Engine file                                                                                                                                       | Oracle                                                     | defs/miss           | Depth       | Result                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/CharAnimations.js`                                                                                                                          | `CharAnimations.cpp` (3 030)                               | 58 / 1              | **D** (new) | All 19 suffix builders read against `:1406–2721` — `AddPST/VHR/VHR2/VHR3/FF/FF2/NF/HL/LR/LR2/LR3/MHR/MMR/MMR2/Six/TwoFile/TwoFiles5/TwoPiece`; every prefix array, cycle offset, template and `Part+'1'` tail verified. Faithful, except W18-S5-01/02 (seams) and W18-S5-09 (log owner). The `AvatarTableLoader` "miss" is an inline struct |
| `core/Particles.js` `core/VEFObject.js` `core/Palette.js` `core/Sprite2D.js` `core/SpriteSheet.js` `core/Animation.js` `core/AnimationFactory.js` | same-named TUs                                             | 0–3 / 0 after folds | C           | census; `Particles`/`SpriteSheet`'s `videoDriver?.` seam names confirmed present on `Video` (`Video.js:415,470`)                                                                                                                                                                                                                            |
| `core/Avatars.js` `core/Bitmap.js` `core/RGBAColor.js`                                                                                            | _(no oracle TU; `AvatarStruct` is `CharAnimations.h:118`)_ | n/a                 | C           | documented fold / port types                                                                                                                                                                                                                                                                                                                |
| `core/ImageMgr.js` `ImageFactory.js` `ImageWriter.js` `PalettedImageMgr.js` `FontManager.js`                                                      | same-named TUs                                             | 0–2 / 0             | C           | census                                                                                                                                                                                                                                                                                                                                      |

### plugins (12 + 4)

| Engine file                                                             | Oracle                                                                             | defs/miss               | Depth             | Result                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugins/GUIScript/GUIScript.js` (4 752)                                | `GUIScript.cpp` (13 587)                                                           | 11 / 11 (module-shaped) | M (surface **D**) | **278/278 names exact**; 278 `PY_BINDINGS` entries, 0 missing / 0 invented; every binding's declared arity ≥ the oracle's required count (**0 under-supplied**). New this wave: the `gs.` seam-supply census, `CreateView`'s sub-bag, `setKeymapHotKey`, `loadSymbol`, `updateWorldMap` → W18-S5-03. ~160 inline bodies still unread → §6 |
| `plugins/GUIScript/{PythonCallbacks,PythonConversions,PythonErrors}.js` | `PythonConversions.cpp` (0 defs), `PythonErrors.cpp` (0 defs), `PythonCallbacks.h` | 0                       | C                 | 8-line header-only stubs, `Readiness: replaced`, no exports — see §6                                                                                                                                                                                                                                                                      |
| `plugins/PVRZImporter/PVRZImporter.js`                                  | `PVRZImporter.cpp` (7)                                                             | 7 / 7                   | **D** (new)       | All 383 lines vs 397: the PVRZ v3 header walk, big-endian `rawFormat`, the four `!= 1` guards, `extractPalette`, `getBlockPixelMask`, the whole DXT1/DXT5 block maths (interpolation arms, `col1IsGreater`, the 48-bit alpha block, `>>> 0` wrap), `PvrzBlockReader`. Faithful except W18-S5-06/07                                        |
| `plugins/MOSImporter/MOSImporter.js`                                    | `MOSImporter.cpp` (5)                                                              | 4 / 4                   | **D** (new)       | All 270 lines: MOSCV1 inflate at offset 12, V1 block/palette/offset table algebra, the nibble-free V1 pixel loop, V2 through `PvrzBlockReader`. Found W18-S5-05                                                                                                                                                                           |
| `plugins/BMPImporter/BMPImporter.js`                                    | `BMPImporter.cpp` (5)                                                              | 2 / 2                   | **D** (new)       | `Read8To8`/`Read4To8` are folded into `decodeBmp` (`:141` reproduces the `>>4`/`&15` nibble law); `getSprite2D`'s 32-bit masks + `HasColorKey/ColorKey` pair, the `ColorGreen` keyed test, `getPalette`'s `i % NumColors` + `a=0xff`. Faithful                                                                                            |
| `plugins/PLTImporter/PLTImporter.js`                                    | `PLTImporter.cpp` (2)                                                              | 1 / 1                   | **D**             | band permutation, bottom-up rows, `>> 8*type`, the `0xff` intensity, the W17-S5-05 format pair → W18-S5-04                                                                                                                                                                                                                                |
| `plugins/CHUImporter/CHUImporter.js`                                    | `CHUImporter.cpp` (4)                                                              | 1 / 1                   | M                 | `getScrollbar`/`getLinkedControl`/the `GetWindow` dispatch read; `bar.textareaId` write → W18-S5-08                                                                                                                                                                                                                                       |
| `plugins/BAMImporter/{BAMImporter,BAMFontManager}.js`                   | `BAMImporter.cpp` (9) + `BAMFontManager.cpp` (2)                                   | 9 / 9                   | C                 | the 9 "misses" are the `readBamV1/V2`/`readFrames`/`readFlt`/`readCycles`/`decodeFrame` folds; census only → §6                                                                                                                                                                                                                           |
| `plugins/TTFImporter/{TTFFont,TTFFontManager,Freetype}.js`              | 3 + 3 + 0                                                                          | 1 / 1                   | C                 | `AliasBlank` is the documented `getGlyph` fold (`port-methods --audit` lists it)                                                                                                                                                                                                                                                          |
| `plugins/BMPWriter/BMPWriter.js`                                        | `BMPWriter.cpp` (1)                                                                | 0                       | C                 | census                                                                                                                                                                                                                                                                                                                                    |

**Mechanical whole-slice evidence (re-baselined this wave, not carried over).**
`check-oracle-cites` → _21 326 cites, 0 stale_; `--strict-names` → _7 875 named cites, **0** off their
definition_ (the five `GameControl.h` accessor cites wave-17 reported are fixed — GUI-5's residue in this slice
is gone). `port-methods --audit` → _1 259/1 259_. `engine-purity` → _0 errors, 0 host-vocabulary warnings in
505 files_. `port-depth --check` → _0 drifted, 0 unmeasured, 0 unresolved_. `check-bare-cites --check` → _6 752
spans, 29 suspects (ceiling 29)_. `check-spec-cites` → _2 650 cites, 0 unresolvable_. `check-found-issues` →
_0 problems_. `check-catch-logs` _147 bodies, 0 silent_; `check-refusal-logs` _37 sites, 0 unlogged_;
`check-loop-bounds` _20 loops, 0 without `bound:`_; `check-annotated-literals` _no mismatches_.
`report-unsupplied-services` → 18 names; I re-derived the slice's own census
(`grb-tmp/audit18/services-supply.mjs`, `undefined-optional.mjs`) because that script does not see
`randomFlip`/`exists` (W18-S5-01/02 are its blind spot).

---

## §3 Findings

| #         | Sev    | Kind                   | Port (file:line)                                                                                                              | Oracle cite                                                                                                                                                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Evidence                                                                                                                     | Conf                                                          |
| --------- | ------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| W18-S5-01 | **P2** | SILENT-FAILURE         | `core/CharAnimations.js:623`, `:1757`; supplier `boot.js:3449–3458`                                                           | `CharAnimations.cpp:396` (`SetWeaponType`), `:1463–1471` (`AddPSTSuffix` HEAD_TURN)                                                                                                                   | `services.exists` is the only optional call whose **absence flips a branch instead of skipping it**: `!undefined` is `true`, so `setWeaponType` forces `WeaponType = 0` for every `IE_ANI_TWENTYTWO` avatar and `addPSTSuffix`'s head-turn probe never runs. Reachable on the default BG2:EE path                                                                                                                                                                                                                                                                                                                                                                              | the only production bag (7 keys) has no `exists`; 7 TYPE-6 rows in `unhardcoded/bg2/avatars.2da:131–137`                     | high                                                          |
| W18-S5-02 | P3     | SILENT-FAILURE         | `core/CharAnimations.js:1701`, `:2169`, `:2245`; supplier `boot.js:3449–3458`                                                 | `CharAnimations.cpp:1411`, `:1839`, `:1274`                                                                                                                                                           | the same bag has neither `randomFlip` nor `rand`, so three `RandomFlip()`/`RAND(0,8)` draws are constants: PST head-turn always tries `sf2` first, VHR head-turn always takes `g18`/`+72`, a 0x0100 fragment always gets cycle 0. A unit test supplies `randomFlip` (`r1455-parity-log-gaps.test.js:100`), which is why the silence was never caught                                                                                                                                                                                                                                                                                                                           | bag census; three call sites read; each is `?.`                                                                              | high                                                          |
| W18-S5-03 | **P2** | DEAD                   | `plugins/GUIScript/GUIScript.js:1355,1595,1602,2469,2593,4152,4153,4155,4491`; bags `boot.js:6063/5749`                       | `GUIScript.cpp:923–935` (`LoadSymbol`), `:1984–2116` (`CreateView`), `:2810–2823` (`UpdateWorldMap`), `:2950–3005` (`SetHotKey`), `:4626` (`TextArea_ListResources`), `:6726–6729` (`LeaveContainer`) | the closed **W17-S5-02** fixed 3 of the 13 lines it cited; the other 8 still read names the object `installPythonBindings` installs on does not carry — and 4 of them (`loadSymbol`, `getWorldMap`, `worldMapSeams`, `cache`) exist on **no** bag in the tree. `GemRB.LoadSymbol` always answers null (PST `GUIREC.js:352` calls it); `GemRB.CreateView` builds controls from a sub-bag with no BAM factory and no scrollbar template although the facade carries working `getAnimationFactory` (`apps/game/gui-window.js:281`) and `getScrollbarTemplate` (`boot.js:6133`); `GemRB.UpdateWorldMap` runs with `{}`; the `SetHotKey("Inventory", True)` string form never binds | facade/`guiScript`/`dialogGuiSvc` membership censuses (`boot.js:6041–6593`, `:6786–7000`, `:5749–5935`); each call site read | high                                                          |
| W18-S5-04 | P3     | BUG                    | `plugins/PLTImporter/PLTImporter.js:72`; pin `packages/engine/test/wave17-s5-plt.test.js:50–54`                               | `PLTImporter.cpp:63–66`                                                                                                                                                                               | the r2195 fix's `ColorKey` word is wrong: under `rgba32Bit` (`Pixels.js:102`, `Rmask 0xff`, `Amask 0xff000000`) `0x00ff00ff` decodes to **r=255 g=0 b=255 a=0** — magenta and transparent — not the "green, alpha 0xff" (`0xff00ff00`) its own comment and the pin's message claim. The pin asserts the wrong constant, so a future correct fix turns the pin red                                                                                                                                                                                                                                                                                                              | both sides read; `Pixels.js:262–285` word layout; the pin read                                                               | high                                                          |
| W18-S5-05 | P3     | PARITY                 | `plugins/MOSImporter/MOSImporter.js:109–110`                                                                                  | `MOSImporter.cpp:146–170`                                                                                                                                                                             | the MOS V1 colour key is folded into the decoder (a pure-green palette entry becomes alpha 0, every other pixel alpha 255, the palette's own `a` byte discarded) where upstream copies `Col[*bp].a` verbatim and publishes `HasColorKey = true; ColorKey = green_mask` **on the `PixelFormat`**. The in-code cite "MOSImporter.cpp:164–170 applies a pure-green color key" describes those five lines as a per-pixel test; they are the format construction. Same shape as the closed W17-S5-05, never applied to the sibling importer                                                                                                                                         | both bodies read; `PixelFormat` ctor args at `:163–169`                                                                      | high                                                          |
| W18-S5-06 | P3     | PARITY                 | `plugins/PVRZImporter/PVRZImporter.js:76–79`                                                                                  | `PVRZImporter.cpp:37–47`; default `PVRZImporter.h:40`                                                                                                                                                 | in the little-endian branch `fmtHi` is hard-coded `0`, so the `rawFormat` high half is never examined: a file whose upper 32 bits are non-zero decodes as DXT1/DXT5 where upstream leaves `format = UNSUPPORTED` and refuses with "Unsupported texture format". Big-endian mode is handled correctly                                                                                                                                                                                                                                                                                                                                                                           | both bodies read; `readU32BE`/`u32` read                                                                                     | high                                                          |
| W18-S5-07 | P3     | DEVIATION-UNDOCUMENTED | `plugins/PVRZImporter/PVRZImporter.js:74–75`                                                                                  | `PVRZImporter.cpp:76–78`                                                                                                                                                                              | a negative/overflown dimension is `Log(ERROR, …)` **and the import continues** upstream (`data.resize`/`Remains` then `GetSprite2D`'s own bounds check); the port throws `BinaryFormatError` and refuses the file. A deliberate hardening with no marker, while the four sibling refusals in the same function are exact translations of `return false`                                                                                                                                                                                                                                                                                                                        | both bodies read                                                                                                             | high                                                          |
| W18-S5-08 | P3     | DEAD                   | `core/GUI/ScrollBar.js:42`, `:43`, `:68–70`; writers `core/GUI/TextArea.js:305,796`, `plugins/CHUImporter/CHUImporter.js:515` | `core/GUI/ScrollBar.h:32–104` (no such member; the bar↔area link is the CHU record, resolved at import)                                                                                               | `ScrollBar.textarea`, `ScrollBar.setTextarea()` and `ScrollBar.textareaId` are invented members: four write sites, **zero** read sites in `packages/engine/src` or `packages/engine/test`. `setTextarea` is even called from `setScrollbar`, which is the very function the r2187 fix rewrote to stop inventing detach semantics                                                                                                                                                                                                                                                                                                                                               | `grep -rnE "\.textarea\b                                                                                                     | \.textareaId\b"`over`packages/engine/src`; oracle header read | high |
| W18-S5-09 | P3     | STALE                  | `core/CharAnimations.js:987,1114,1171,1218,1261,1320,1389,1458,1556,1623,1681,1830,1981,2048,2109,2205,2316,2342`             | `CharAnimations.cpp` — all 18 `error("CharAnimation", …)` sites                                                                                                                                       | the logger owner string was renamed from upstream's `"CharAnimation"` to `"CharAnimations"` at 17 of the 18 fatal-stance sites (`:708` still has the upstream spelling). Upstream's owner is a log-filter key; the port's own `log` seam forwards it verbatim (`boot.js:3456–3457`)                                                                                                                                                                                                                                                                                                                                                                                            | `grep -c '"CharAnimation"'` = 18 oracle / 1 port; `grep -c '"CharAnimations"'` = 0 oracle / 18 port; each call opened        | high                                                          |

Severity: **P0 0 · P1 0 · P2 2 · P3 7.**
Kind: **PARITY 2 · DEAD 2 · SILENT-FAILURE 2 · BUG 1 · STALE 1 · DEVIATION-UNDOCUMENTED 1.**

---

## §4 Detail

### W18-S5-01 — `services.exists` is absent, and its absence _inverts_ a test (P2, SILENT-FAILURE)

Oracle, `CharAnimations.cpp:388–402`:

```cpp
void CharAnimations::SetWeaponType(unsigned char wt)
{
	if (wt == IE_ANI_WEAPON_INVALID) return;
	if (GetAnimType() == IE_ANI_TWENTYTWO) {
		ResRef test = ResRefBase;
		test.Append(SlashPrefix[wt]);
		if (!gamedata->Exists(test, IE_BAM_CLASS_ID, true)) {
			wt = 0;
		}
	}
	if (wt != WeaponType) { WeaponType = wt; DropAnims(); }
}
```

Port, `core/CharAnimations.js:617–629`:

```js
	setWeaponType(wt) {
		if (wt === WeaponType.WEAPON_INVALID) return;
		let w = wt;
		if (this.getAnimType() === AnimCode.TWENTYTWO) {
			const test = this.ResRefBase + SlashPrefix[w];
			if (!this.services.exists?.(test, SClassID.IE_BAM_CLASS_ID, true)) w = 0;
		}
```

`services.exists` is never supplied. The only bag a production `CharAnimations` is built with is
`boot.js:3449–3458`:

```js
	const charAnimationsFactory = createCharAnimationsFactory(cache.peekAvatarRows(), {
		getFactoryResource: (ref) => cache.peekBamFactory(ref),
		getPalette16: (idx) => palettes16At(idx),
		getPalette32: (idx) => palettes32At(idx),
		getPalette: (ref) => actorServices.gameData?.getPalette?.(ref) ?? null,
		getMilliseconds,
		hasFeature: hf,
		log: (level, message) => logTo(...),
	});
```

So `this.services.exists?.(…)` evaluates to `undefined`, `!undefined` is `true`, and **`w` is assigned `0` on
every call** for a TYPE-6 avatar. This is worse than a skipped law: a skipped law leaves the value alone, the
missing seam _forces_ the wrong one.

Reachability on the default BG2:EE path: `IE_ANI_TWENTYTWO` = `6` (`CharAnimations.h:60`), and the engine's
vendored `unhardcoded/bg2/avatars.2da:131–137` is exactly the seven TYPE-6 rows — `0x6400 UDRZ1` (drider),
`0x6401 UELM1` (elemental), `0x6402 CMNK1`, `0x6403 MSKL1`, `0x6404 USAR1`, `0x6405/0x6406 MDGU1`
(demigorgon). A druid's shapeshift to elemental, the demigorgon fight, and the monk form all reach it. The
`SlashPrefix`/`BackPrefix`/`JabPrefix` selects then index `[0]` — `a1`/`a3`/`a5` — so a two-handed or off-hand
weapon on those avatars plays the one-handed attack cycle, and `EquipData.Suffix` carries the same wrong prefix
into `GetVHREquipmentRef`.

Second site, same cause: `core/CharAnimations.js:1757` inside `addPSTSuffix`'s `IE_ANI_HEAD_TURN` arm, against
`CharAnimations.cpp:1463–1471`:

```cpp
		case IE_ANI_HEAD_TURN:
			Cycle = SixteenToFive[Orient];
			for (int i = flip; i < 2 + flip; ++i) {
				dest.Format("{}{}{}", ResRefBase[0], prefixes[i % 2], ResRefBase.begin() + 1);
				if (gamedata->Exists(dest, IE_BAM_CLASS_ID, true)) {
					return;
				}
			}
```

Here the missing seam makes the probe always miss, so every PST head-turn falls through to
`MaybeOverrideStance(READY)` + a recursive `addPSTSuffix(READY)` — PST only, hence folded into this row rather
than split out.

Fix shape: supply `exists: (ref, type, silent) => cache.hasResource(ref, type, silent)` on the bag at
`boot.js:3449–3458` (the engine already has the capability behind `services.getFactoryResource` /
`gamedata->Exists`), or — if a host bag cannot promise it — make the port test `!== false` instead of falsy so
an absent seam skips the probe rather than flipping it.

### W18-S5-03 — eight facade names the binding bodies read are still missing (P2, DEAD)

The object `installPythonBindings` installs on is `guiScriptSvc()` (`GUIScript.js:4717–4727` →
`boot.js:6062`), i.e. `{ ...dialogGuiSvc(), ...scriptCoreSeams, … }`. Wave-17's `W17-S5-01`/`W17-S5-02` found
seven throwing and eleven silently-dead reads there; `r2182`/`r2198` moved eight names onto one
`scriptCoreSeams` (`boot.js:6041–6059`, spread at `:6063`). The archive row says _"the eleven guarded reads in
the module are plain calls"_. Five of the thirteen lines it cited are (`:921` `setEventFlag`, `:1171`/`:1186`/
`:1270` `getCurrentContainer`, plus the seven `gs.log(...)` traces). **Eight are not:**

| Port line        | read                                                | on the facade?                                                                    | on `guiScript` (`boot.js:6786`)? | consequence                                                                                                                                                                                                                                                                              |
| ---------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:2593`          | `gs.loadSymbol?.(resref)`                           | no                                                                                | no                               | `GemRB.LoadSymbol` always logs `LoadSymbol: no IDS {}` and returns null; PST `GUIScripts/pst/GUIREC.js:352` calls it (`svc.LoadSymbol?.("ALIGN")`)                                                                                                                                       |
| `:4152`          | `gs.cache?.peekBamFactory`                          | no (but `gs.getAnimationFactory` **is** supplied — `apps/game/gui-window.js:281`) | no                               | `GemRB.CreateView`'s button/map sub-bag gets `getAnimationFactory: () => null`                                                                                                                                                                                                           |
| `:4153`          | `gs.cache?.peekScrollbarTemplate`                   | no (but `gs.getScrollbarTemplate` **is** — `boot.js:6133`)                        | no                               | a runtime `IE_GUI_EDIT` gets no scrollbar template (`GUIClasses.js:69`), so its bar has no images                                                                                                                                                                                        |
| `:4155`          | `gs.getWorldMap?.(area)`                            | no                                                                                | no                               | the same sub-bag's `getWorldMap` is always null                                                                                                                                                                                                                                          |
| `:4491`          | `gs.worldMapSeams ?? {}`                            | no                                                                                | no                               | `GemRB.UpdateWorldMap` runs with an empty seam bag                                                                                                                                                                                                                                       |
| `:1595`, `:1602` | `gs.keyMap?.lookupFunction`, `gs.runKeymapFunction` | no                                                                                | **yes**                          | `setKeymapHotKey` is dead _through the binding_ (`Button_SetHotKey(btn, "Inventory", True)` logs a DEBUG miss and binds nothing); the ported scripts sidestep it by passing `svc.gs` — which the host sets to `eng.guiScript` (`apps/game/gui-window.js:279`), the bag that carries both |
| `:2469`          | `gs.getLocalizedSoundDirectory?.(type)`             | no                                                                                | **yes**                          | same shape; `textAreaListResources(svc.gs ?? svc, …)` works, the binding does not                                                                                                                                                                                                        |
| `:1355`          | `gs.closeCurrentContainer?.()`                      | no                                                                                | **yes**                          | same shape                                                                                                                                                                                                                                                                               |

So the family splits in two: four names (`loadSymbol`, `getWorldMap`, `worldMapSeams`, `cache`) exist on **no**
bag at all, and four (`keyMap`, `runKeymapFunction`, `getLocalizedSoundDirectory`, `closeCurrentContainer`) are
one hop away on `guiScript`. Either way each call site is `?.`, so nothing fails — which is why the row closed
green while the law stayed dead.

Two of the four no-bag names have a **working second home on the facade itself** and the binding reads the
name that exists nowhere: `gs.getScrollbarTemplate` (`boot.js:6133`) and `gs.getAnimationFactory` (host,
`gui-window.js:281`). That is the r2053-r2058 "a law with two homes" family, one layer out: the ported home
works, the binding does not reach it.

---

## §5 Verified clean (do not re-derive)

**`GameControl`'s target-mode machine — the whole body, first read this wave.** `performActionOn` ↔
`GameControl.cpp:2552–2648`: the EA classification (`type >= 200 /* EA_EVILCUTOFF */ || type === 28 /*
EA_GOODBUTRED */` → 15 `ACT_ATTACK`; `> 6 /* EA_CHARMED */` → 7 `ACT_TALK`; else 100 `ACT_NONE`), the five
`targetMode` overrides (Attack/Talk/Cast 2/Defend 14/Pick 1), the single `type !== ACT_NONE && !ValidTarget`
gate, the `targetMode !== Cast || !spellCount → ResetTargetMode` guard, and all six arms including the
`charmed/summoned` `SELECT_REPLACE` limb and the `selected.length === 1 ? GetFirstSelectedActor :
GetSelectedPCSingle(true)` pair. Every one of those literals was re-read out of the oracle headers:
`includes/ie_stats.h:25,28,37` (`EA_CHARMED 6`, `EA_GOODBUTRED 28`, `EA_EVILCUTOFF 200`) and
`core/Scriptable/PCStatStruct.h:28–45` (`ACT_NONE 100`, `ACT_THIEVING 1`, `ACT_CAST 2`, `ACT_TALK 7`,
`ACT_DEFEND 14`, `ACT_ATTACK 15`). `performSelectedAction` ↔ `:2352–2400` exact (the `GA_POINT` arm, the
`TEAM_MOVEMENT` whole-party travel loop, the two `HandleActiveRegion`/`EF_RESETTARGET` arms).
`onGlobalMouseMove` ↔ `:1667–1714` exact including the `scrollKeysActive` clause, the middle-button
`vpVector.reset()`, the `EdgeScrollOffset` mask, `(mousescrollspd * GetScalePercent()) / 100` and the
`SetMoveViewPort(viewport.origin, 0, false)` cancel. `dispatchEvent` ↔ `:687–701`. Every seam these four read
(`getGame`, `getFirstSelectedActor` `boot.js:4529`, `getSpecialSpell` `:4494`, `hasFeature`, `setEventFlag`
`:4497`, `getMouseScrollSpeed`, `setMoveViewPort` `:4500`, `resetActionBar`, `edgeScrollOffset` `:4480`,
`cursorAt` `:4509`) **is** on the GameControl bag — the wave-15/W15-12 and wave-17 supply fixes hold.

**`MapControl` — all 416 lines** vs `MapControl.cpp`: `updateMap`'s `!==` + `SmallMap` pair, `drawFog`'s
`mapsize/mosRgn` division and the documented `Int32Array` fold, `convertPointToGame`'s
`ConvertPointToSuper(p) - mosRgn.origin`, `willDraw`'s `IgnoreEvents` NAND/OR pair + per-term int division +
`Origin() + center`, `getViewport`'s four truncations and `+= mosRgn.origin`, `drawSelf`'s
`DebugFlags & DEBUG_SHOW_FOG_UNEXPLORED` gate (`MapDebugFlags.SHOW_FOG_UNEXPLORED` = `0x0800` =
`Map.h:243`), the `GetValue() != NO_NOTES` note loop with the `PST_STATE_FLAGS`/`readonly` skip,
`mapNoteAtPoint`'s `float(mapsize.w)/mosRgn.w` × `mapFlags->GetFrame(0)->Frame.w/2 : 5` (the `5` fires only
when `mapFlags` is absent — the r1680 fix), and the four-event state machine including `OnMouseUp`'s five
`case` arms and the `ClickHandle` → `Control::OnMouseUp` → `UpdateCursor` order. `OnKeyPress` calls
`gc->KeyPress` (= `View::KeyPress`, `View.cpp:686–692`), which the port spells `gameControl.onKeyPress`; that
is equivalent because **no** `GameControl` ever gets an `eventProxy` (every `SetEventProxy` in the oracle is
on a `TextArea`/`TextEdit`/`Window`, `TextArea.cpp:371–377,741–745`, `TextEdit.cpp:32`),
so `KeyPress == OnKeyPress` there.

**`Console` — all 220 lines** vs `Console.cpp`: the `TextEdit(frame, -1, Point(3,3))` ctor (and `-1` → 65535),
the `Done` action, the `Select` handler's `size_t selected = histSize - val` (via `>>> 0`) and the ALT
execute-vs-recall split, `UpdateTextArea`'s 1-based values, `Execute`'s `HistoryAdd` regardless of success,
`HistorySetPos`'s `Clamp<size_t>(pos, 0, Size())` with the three-branch body, `HistoryBack`'s
`HistPos == Size() ? 0 : +1`, `HistoryForward`'s underflow-to-`Size()`, `HistoryAdd(force)`, `SaveHistory`'s
`min(Size(), HistoryMaxSize)` reverse dump and `LoadHistory`'s `StringFromUtf8` per line.

**`TextEdit` — all 189 lines** vs `TextEdit.cpp`, including `onTextInput`'s
`Math.min((max - len) >>> 0, te.text.length)` (the `size_t` underflow kept, commented) and the
`isalpha/ispunct`/`isdigit` → regex translation, `setBufferLength`'s two arms, `setText`'s
`DeleteContentsInRect`+clamp+`CursorEnd`.

**`TextArea`'s option law**: `setSelectOptions` ↔ `TextArea.cpp:681–713` — the `rbegin()` dialog node, the
`values` vector, the three `Margin` ctors (`speakerPic` → `Margin(10,20)`, `dialogBeginNode` →
`Margin(LineHeight(),40,10)`, `LineCount() > 0` → `Margin(0,3)` + `selectIdx = GetValue()`, else
`textMargins`), the `SpanSelector` construction + `AddSubviewInFrontOfView` + `MakeSelection` +
`UpdateScrollview`. The `Margin` overloads were verified against `TextContainer.h:116–136` (`(top,right)` sets
`bottom=top,left=right`; `(top,right,bottom)` sets `left=right`) and the port's object literals match all
three.

**`CharAnimations`' 19 suffix builders — the wave-17 blind spot, now closed.** Every one read against
`CharAnimations.cpp:1406–2721`: `AddPSTSuffix` (the `sf2`/`sf1` table, the `RUN && !RunScale → WALK`
substitution, the 14-arm prefix/cycle matrix, the HEAD_TURN loop, `MaybeOverrideStance(READY)` recursion),
`AddVHRSuffix` (local `SlashPrefix {a1,a2,a7}` / `BackPrefix {a3,a4,a8}` / `JabPrefix {a5,a6,a9}` /
`RangedPrefix {sa,sx,ss}` — all four re-read out of `:382–385` — plus every `Cycle +=` offset 63/9/36/45/81/
18/72/27/9/54 and `WeaponType === 1 /* IE_ANI_WEAPON_2H */`, `CharAnimations.h:92`), `AddFFSuffix` (the
`+16/+32/+48/+64` offsets and `dest[dest.length()] = Part + '1'` → `String.fromCharCode(part + 49)`),
`AddFF2Suffix`, `AddNFSuffix` (`(Part+1)%100`, `resize(8)`, `StringToLower`, `(ieByte)(Cycle+Offset)`),
`AddHLSuffix` (`offset = ((Orient%2)^1)*8`, WALK's `offset = 1`, `"hg1"`/`"lg1"` + `"e"` for `Orient > 9`),
`AddLR/LR2/LR3/MHR/MMR/MMR2/Six/TwoFile/TwoFiles5/TwoPiece/VHR2/VHR3`. The only drift in the set is the log
owner (W18-S5-09).

**`PVRZImporter`'s DXT maths.** `extractPalette`'s BGR565 expansion (`*8`, `*4`, `*8`), `GetBlockPixelMask`'s
four margins (top/bottom row clears, the left `rowMask`, the right `matrix` rollout crossed with `&=`),
`getSprite2DDXT1`'s `col1IsGreater` three-way interpolation and DXT1 1-bit alpha (`fullColor = 0`),
`getSprite2DDXT5`'s 8-entry alpha ramp (both `alpha[0] > alpha[1]` arms incl. the literal `0`/`255` pair), the
`srcDataOffset` strides `(y * (size.w/4) + x) * 8|16`, the `grid` region whose `.w/.h` are exclusive bounds,
`destX/destY` with `blockOrigin`, the 48-bit `alphaBlock` (`read48LE` — equivalent to upstream's 8-byte read,
which over-reads by 2 at the last block), `argb32 → rgba` channel order. `PvrzBlockReader.decode`'s
`mos%04d` page cache, the `w === 0 || h === 0` skip and the destination row blit match
`MOSImporter.cpp:47–75`/`BAMImporter.cpp:177–231`.

**`MOSImporter` V1/V2 and `BMPImporter`.** MOS V1: `PalOffset + blockIdx*1024` palettes,
`+ rows*cols*1024 + blockIdx*4` the block-offset table, `blockDataStart + blockOffset` the pixels, the
`(size.h % 64) == 0 ? 64 : size.h % 64` edge-block rule, the `Palette.fromRGBA` no-swap law (the wave-13
S2-01 fix) and the rule-21 RGBA cap (documented, w7 V8). MOS V2 through `PvrzBlockReader`. BMP:
`Read4To8`'s `!(j&1) ? >>4 : &15` at `:141`, the `normShift` unsigned-mask fix, the 32-bit
`HasColorKey`/`ColorKey = green|0xff000000` pair, the `ColorGreen` test for the 8-bit paletted form, and
`getPalette`'s `PaletteColors[i % NumColors]` + `a = 0xff`.

**The Python surface, re-censused.** `PY_BINDINGS` (2896–4704) = **278 entries** vs the oracle's 278
`GemRB_*` functions: **0 missing, 0 invented**. Every non-alias entry's declared arity was compared with its
`PARSE_ARGS` format (`req`/`opt` split on `|`): **0 under-supplied**; the two nominal over-supplies
(`AddNewArea`, `CreatePlayer`) are the port's injected `game`/`gameData` deps, not extra Python args.
Spot-read against the oracle: `SetPlayerStat` (`"iIl|i"` → `setCreatureStat(actor, statID, value, pcf)`),
`SetPlayerString` (`"iIO"` → `StrRefs[index] = ref >>> 0`, and `StrRefFromPy` is
`ieStrRef(PyLong_AsLong(str))`, `PythonConversions.cpp:71–74`, i.e. no string resolution),
`GetPlayerString`/`SetPlayerName` (`|= MC_EXPORTABLE`), `GameSetFormation` (`"H|i"`, the `Which > 4` silent
`return nullptr`, `formation & 0xffff`), `GameGetFirstSelectedActor`, `GameSetPartyGold`.

**Wave-17 rows — spot-checked (7 of the 5 S5 rows plus two neighbours):**

| Row                   | What I checked                                                                                                                                                                                                                                                                                       | Verdict                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| W17-S5-01 (r2182)     | `scriptCoreSeams` (`boot.js:6041–6059`) carries `gameControl`, `itemTypes`, `generateAction`, `setCurrentContainer`, `getPlt`, `getPalette256`, `getTranslucentShadows`; spread into `guiScriptSvc()` at `:6063`; `gs.gameControl.setupItemUse` reachable from `InventoryCommon.js:1009`             | **holds**                                                                                                |
| W17-S5-02 (r2198)     | `getCurrentContainer` (`:1171,1186,1270`), `setEventFlag` (`:921`), and the seven `gs.log(...)` traces are plain calls                                                                                                                                                                               | **holds for the three names it added — the row's claim over the other eight lines is false** → W18-S5-03 |
| W17-S5-03 (r2187)     | `WindowManager.js:833` is `if (win === this.trackingWin) this.trackingWin = null;`; `cancelPointerTracking` (`:808–812`) is now documented as the host lost-capture addition and is off the close path                                                                                               | **holds**                                                                                                |
| W17-S5-04 (r2187)     | `TextArea.setScrollbar` (`:764–800`) follows `TextArea.cpp:652–678`: no early return, no detach, null refused with a logged ERROR; the four margin statements and `setFrameOrigin(barOrigin - combined.origin)` ≡ `ConvertPointFromWindow` after `SetFrame(combined)`                                | **holds** (with the leftover invented `sb.setTextarea(this)` at `:796` → W18-S5-08)                      |
| W17-S5-05 (r2195)     | `HasColorKey = true` + a `ColorKey` word                                                                                                                                                                                                                                                             | **the pair exists but the word is wrong** → W18-S5-04                                                    |
| GUI-5 (open)          | `check-oracle-cites --strict-names` → 0 off their definition (was 5 in this slice: the `GameControl.h` accessor block)                                                                                                                                                                               | **this slice's residue is closed**                                                                       |
| FA-84 / DBG-1 / FA-24 | `MapControl`'s `getDebugFlags` read is `services.getDebugFlags?.() ?? 0` — absent means "draw the fog", which is upstream's own default, so the row's shape holds even without a supplier; the `variables` getter wave-17 cited at `boot.js:5946` is now at `boot.js:6071` (boot.js grew +205 since) | **hold** (FA-24's cite moved — a wave-17 number, not a port defect)                                      |

**Other equivalences proved (so wave 19 need not re-derive them):** `ScrollBar.textarea` is dead (W18-S5-08);
`Control::UpdateDictValue` (`Control.cpp:148–170`) reads no button state, so `Button.setState`'s
`markDirty()`/`updateDictValue()` order swap is unobservable; `Button::State`'s enum (`Button.h:87–98`) makes
the port's extra `state < UNPRESSED` limb a no-op and its `!Number.isInteger` limb a documented rule-12
addition; the `ScrollView.ContentView::SizeChanged` → `setFrame` fold (`ScrollView.js:56–66`) differs only for
a negative size; `EventMgr`'s six static accessors are module functions with the same names the oracle's
`static` members carry.

---

## §6 Blind spots (unverified — do not read as clean)

| Area                                                                        | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | What wave 19 should target                                                                                                                                                                                                               |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/GameControl.js` — ~1 900 of 2 943 lines                           | budget: this wave read `performActionOn`, `performSelectedAction`, `onGlobalMouseMove`, `dispatchEvent`, `cursor`, `resetTargetMode` and the services bag. Never read by any wave: `onCheatKeyRelease` (`:1378–1627`, 250 lines), `drawSelf`/`drawTargetReticle*`/`drawTrackingArrows` (`:828–1022`), `tryToCast`/`#tryToCastActor` (`:2600–2715`), `handleActiveRegion`/`handleDoor`/`handleContainer` (`:1137–1265`), `outlineInfoPoints`/`outlineDoors`/`outlineContainers` (`:2227–2304`), `onMouseUp`'s target dispatch (`:1989–2108`), `moveViewportTo`/`moveViewportUnlockedTo` (`:1297–1377`) | those ranges, in that order; `tryToCast` first (a P1-shaped law)                                                                                                                                                                         |
| `core/GUI/View.js` + `Window.js` draw/clip stack                            | wave-16/17 both stopped at the event machine; `View::Draw`/`WillDraw`/`DrawBackground`/`DrawFrame`/the clip stack (`View.cpp:180–330,500–660`) and `Window::DrawSelf`/`DrawWindowFrame` were only censused                                                                                                                                                                                                                                                                                                                                                                                            | `View.cpp:180–500` against `View.js`'s `drawSelf`/`draw`/`willDraw`/clip push-pop; the `DrawBackground` "miss" in the census is the entry point                                                                                          |
| `core/GUI/WorldMapControl.js` (523)                                         | census only, and its `services.getWorldMap`/`worldMap` pair is one of the two namespaces W18-S5-03 shows is unreliable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | the link geometry (`GetLink`/`GetLinkFlags`/`DrawLinks`), the `MapControl`-style viewport math, and whether anything in the tree supplies `getWorldMap`                                                                                  |
| `plugins/GUIScript/GUIScript.js`'s ~160 inline bodies                       | surface + ~20 bindings read across waves; the rest seam-scanned only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | return shapes and units per binding (`GetSpell`, `GetStoreItem`, `GetJournalEntry`, `Button_SetItemIcon`'s 7 args), and every `PARSE_ARGS` width the arity census cannot see (`"i"` vs `"I"` vs `"l"` on `SetPlayerStat`-class bindings) |
| `plugins/BAMImporter` decode bodies                                         | census only in waves 16, 17 and 18; the 9 oracle definitions are folded into `readBamV1`/`readBamV2`/`readFrames`/`readFlt`/`readCycles`/`decodeFrame`/`decodeFrameIndices`                                                                                                                                                                                                                                                                                                                                                                                                                           | the V1 vs V2 frame headers, `CacheFLT`, and `GetCycleSize`'s `cycles` bound against a real BG2 BAM                                                                                                                                       |
| `plugins/PNGImporter`'s decoder half                                        | only `getPalette`'s `num_alpha == 1 ? 0 : -1` law and the documented three-step shape were checked; the inflate/unfilter path was never run                                                                                                                                                                                                                                                                                                                                                                                                                                                           | a real BG2:EE PNG portrait, plus the `tRNS`-single-entry colorkey case                                                                                                                                                                   |
| `plugins/TTFImporter/{TTFFont,TTFFontManager}.js`                           | census; the wave-16 fixes (W16-S5-08/09) hold but the rest of both files has never been read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `TTFFont::GetGlyph`'s alias path, `TTFFontManager`'s per-style dispatch                                                                                                                                                                  |
| `core/GUI/TextSystem/GemMarkup.js`                                          | unchanged since the wave-13 deep read; census only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | colour-tag parsing against `GemMarkup.cpp:1–251` if a text-layout bug appears                                                                                                                                                            |
| `plugins/GUIScript/{PythonConversions,PythonErrors,PythonCallbacks}.js`     | 8-line header-only stubs, `Readiness: replaced`, **no exports and no in-file pointer to the replacement home** — the fold is asserted only by the generated ledger line                                                                                                                                                                                                                                                                                                                                                                                                                               | wave 19 should confirm `docs/engine/port-files.md` / `port-manifest.json` record where each one's law lives; if not, this is a rule-2 header gap                                                                                         |
| `TextContainer`/`TextArea` margins vs `ContentContainer::Margin`'s `ieByte` | `Margin` fields are `ieByte` (`TextContainer.h:116–120`) and `TextArea::SetScrollbar` does `margins.top += tar.y - combined.y` on them; the port keeps plain numbers, so a bar more than 255 px below/above the area would wrap upstream and not in the port                                                                                                                                                                                                                                                                                                                                          | decide whether any shipped CHU puts a scrollbar > 255 px from its area; if one does, this becomes a real divergence                                                                                                                      |
| A live controller pad and a live `?game=` boot                              | both engines synthesize mouse events; only the oracle code was read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `ControllerButtonDown` through `Window.dispatchEvent` and one real boot after the W18-S5-01/03 fixes                                                                                                                                     |

Nothing in this report is inferred from a JS comment alone: every finding quotes an oracle line I opened in
`_blobs_/gemrb-master/gemrb/` and a port line I read at `c2a0dbe5`. Parked, unapplied helper scripts
(read-only, under `grb-tmp/audit18/`): `census-s5.mjs`, `bridge-args.mjs`, `undefined-optional.mjs`,
`services-supply.mjs`, `suffix-literals.mjs`.
