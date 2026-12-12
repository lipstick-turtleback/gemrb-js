# S5 — GUI engine, controls/windows/fonts/input, animation & render law, image/CHU/BAM/TTF plugins, the Python bridge surface

Wave-16 parity audit · 2026-12-06 · slice S5 · verification only (no engine/test/docs edit; rule 20).

Tree state: `git rev-parse --short HEAD` = **6c98bad5 (r1763)**, clean working tree (`git status --porcelain` empty).
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`, cited relative to `gemrb/`.
Method: `grb-tmp/audit16/BRIEF.md` §Method 1–5; project law `AGENTS.md`; error families
`docs/engine/verification/lessons-learned.md` classes 1–48.

**Scope (files I owned, 58 engine files):**

- `core/GUI/`: `Button.js` `Console.js` `Control.js` `EventMgr.js` `GUIAnimation.js` `GUIFactory.js`
  `GUIScriptInterface.js` `GameControl.js` `GameControlDefs.js` `Label.js` `MapControl.js`
  `Progressbar.js` `ScrollBar.js` `ScrollView.js` `Slider.js` `TextArea.js` `TextEdit.js` `Tooltip.js`
  `View.js` `ViewInterfaces.js` `Window.js` `WindowManager.js` `WorldMapControl.js` +
  `TextSystem/Font.js` `TextSystem/GemMarkup.js` `TextSystem/TextContainer.js` (26)
- `core/`: `FontManager.js` `ImageMgr.js` `ImageFactory.js` `ImageWriter.js` `Sprite2D.js`
  `SpriteSheet.js` `Bitmap.js` `Palette.js` `PalettedImageMgr.js` `CharAnimations.js` `Animation.js`
  `AnimationFactory.js` `Particles.js` `Paperdoll.js` `Avatars.js` `VEFObject.js` (16)
- `plugins/GUIScript/`: `GUIScript.js` `PythonCallbacks.js` `PythonConversions.js` `PythonErrors.js` (4)
- `plugins/`: `CHUImporter/CHUImporter.js`; `BAMImporter/BAMImporter.js` + `BAMFontManager.js`;
  `PLTImporter/PLTImporter.js`; `TTFImporter/TTFFont.js` + `TTFFontManager.js` + `Freetype.js`;
  `MOSImporter/MOSImporter.js`; `BMPImporter/BMPImporter.js`; `PVRZImporter/PVRZImporter.js`;
  `BMPWriter/BMPWriter.js` (12)

Out of slice (referenced only as a provider or a caller): `GUIScripts/**` (S6), `boot.js` (S1),
`core/Video/AreaView.js` (S1), `apps/game/main.js` (hosts).

---

## §1 Verdict

**The GUI/render slice is a faithful port at the level of law and structure; its remaining defects are
wiring, not machinery.** Every one of the 26 `core/GUI/*` oracle translation units has a same-named
engine module with the same class; the method census over 24 GUI files + 13 core image/animation files
finds **zero missing method names** after the documented folds (`Window::TrySetFocus`→`setFocused`,
`Window::DispatchMouseMotion/Down/Up`→`#dispatchMouse`, `TextArea::InsertText`→`TextContainer.insertText`,
`Palette::cbegin/cend`→iteration), the two exceptions being constructors and **one genuine hole**
(`Tooltip::TextSize`, W16-S5-06). The 278-name Python surface is now an **exact set match** to
`GUIScript.cpp`'s two `PyMethodDef` tables (219 entries / 218 unique public + 60 internal = 278; port 278,
0 missing, 0 invented), and all 70 string aliases resolve to a facade member — the r1735 fix holds.

**What is missing is the supply side of that surface.** The facade the bindings are installed on
(`guiScriptSvc`, `boot.js:5461–5788`) does not carry `getGame`, `feats`, `resetActionBar`, `cache`,
`getFont`, `worldMapSeams` … while ~30 non-alias implementations read them — 20 of those reads are
**non-optional** `gs.getGame()` calls. A call to the Python name therefore throws `TypeError` where the
alias half now logs (`callAlias`, `GUIScript.js:4323–4337`): the same W15-07 family, one layer down.

**Two live BUGs sit in the GUIOPT pair** (S6's files, handed to me by the coordinator and verified here):
`showOptionsDialog` dereferences an unsupplied `svc.helpControl`, and `prepareBlankWindow` passes a `Color`
where `View::SetBackground` wants the sprite slot — between them, **every GUIOPTExtra page fails**, one at
open time and one at draw time.

**Dominant failure class: DEAD/GAP wiring (4 of 10 rows), then truthfulness (4).** No P0/P1: the default
BG2:EE boot, the message pane, the HUD and the container/store screens all reach the correct state.
**Residual risk is concentration, not breadth:** `CharAnimations.js` (2 598 loc) and `GameControl.js`
(2 833 loc) are still only censused past their entry points — that is where a wave-17 branch-level
divergence would hide.

---

## §2 Coverage

Legend — **D** deep (branch-by-branch against the oracle), **M*** medium (prior-wave deep read re-verified
by targeted spot checks + cite check), **M** mechanical only (method census + cite check + targeted spot
checks). `defs` = distinct `Class::method(` definitions in the oracle file; `miss` = names with no
counterpart after fold check.

### core/GUI

| Engine file                            | Oracle                                 | defs / miss | Depth       | Result                                                                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------- | ----------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/GUI/View.js` (995)               | `core/GUI/View.cpp` (966)              | 77 / 0      | M*          | W16-S5-01 consumer (`setBackground`/`drawBackground`). Rest verified clean wave-13/15                                                                                                                                            |
| `core/GUI/Window.js` (940)             | `core/GUI/Window.cpp` (737)            | 47 / 0      | M*          | Focus/dispatch: `trySetFocus` folded into `setFocused` with cite (`Window.js:336–356`); dispatch folded into `#dispatchMouse` (`:846`), cites given                                                                              |
| `core/GUI/WindowManager.js` (1 072)    | `core/GUI/WindowManager.cpp` (807)     | 31 / 0      | D           | Draw body verified wave-13/15; **W16-S5-07** (one cite 2 lines early)                                                                                                                                                            |
| `core/GUI/Control.js` (491)            | `core/GUI/Control.cpp` (352)           | 29 / 0      | M*          | Action-key packing re-verified clean (wave-13 §5)                                                                                                                                                                                |
| `core/GUI/Button.js` (880)             | `core/GUI/Button.cpp` (724)            | 37 / 0      | M           | Census + spot checks; `GEM_FUNCTIONX` hotkey comment matches `EventMgr.h:58`                                                                                                                                                     |
| `core/GUI/Label.js` (107)              | `core/GUI/Label.cpp` (72)              | 6 / 0       | M*          | S5-10 fix holds (`lowerForFeature` no longer reads through the window path)                                                                                                                                                      |
| `core/GUI/TextArea.js` (838)           | `core/GUI/TextArea.cpp` (753)          | 37 / 1      | M           | `InsertText` folded into `TextContainer.insertText` (documented); bodies spot-checked                                                                                                                                            |
| `core/GUI/TextEdit.js` (189)           | `core/GUI/TextEdit.cpp` (140)          | 12 / 0      | M           | —                                                                                                                                                                                                                                |
| `core/GUI/ScrollBar.js` (308)          | `core/GUI/ScrollBar.cpp` (264)         | 16 / 0      | M           | —                                                                                                                                                                                                                                |
| `core/GUI/ScrollView.js` (390)         | `core/GUI/ScrollView.cpp` (402)        | 23 / 0      | M           | —                                                                                                                                                                                                                                |
| `core/GUI/Slider.js` (157)             | `core/GUI/Slider.cpp` (158)            | 9 / 0       | M           | —                                                                                                                                                                                                                                |
| `core/GUI/Progressbar.js` (114)        | `core/GUI/Progressbar.cpp` (95)        | 7 / 0       | D           | Verified clean (wave-13), re-read                                                                                                                                                                                                |
| `core/GUI/Console.js` (220)            | `core/GUI/Console.cpp` (165)           | 11 / 0      | D           | Verified clean (wave-13), re-read                                                                                                                                                                                                |
| `core/GUI/GameControl.js` (2 833)      | `core/GUI/GameControl.cpp` (2 930)     | 88 / 0      | D (partial) | `onKeyPress` (`:1655–1745`) read line-by-line vs `GameControl.cpp:704–824` — faithful incl. `while (i--)` select loops and the `mod << 20` skip; `edgeScrollOffset` getter (W15-12) holds. Bodies beyond input **not** read → §6 |
| `core/GUI/MapControl.js` (416)         | `core/GUI/MapControl.cpp` (378)        | 18 / 0      | M           | —                                                                                                                                                                                                                                |
| `core/GUI/WorldMapControl.js` (523)    | `core/GUI/WorldMapControl.cpp` (329)   | 12 / 0      | M           | —                                                                                                                                                                                                                                |
| `core/GUI/Tooltip.js` (199)            | `core/GUI/Tooltip.cpp` (128)           | 4 / 1       | D           | **W16-S5-06** (`TextSize` missing). `TooltipBackground` right-curl gap is a recorded deviation (`decisions.md` 2026-12-02)                                                                                                       |
| `core/GUI/GUIAnimation.js` (212)       | `core/GUI/GUIAnimation.cpp` (84)       | 0           | M           | Free functions in the oracle; `SpriteAnimation` present                                                                                                                                                                          |
| `core/GUI/GUIFactory.js` (70)          | `core/GUI/GUIFactory.cpp` (25)         | 1 / 0       | M           | —                                                                                                                                                                                                                                |
| `core/GUI/GUIScriptInterface.js` (198) | `core/GUI/GUIScriptInterface.cpp` (89) | 0           | M           | Free functions; `getGuiDictionary`/`registerScriptableControl` present                                                                                                                                                           |
| `core/GUI/EventMgr.js` (526)           | `core/GUI/EventMgr.cpp` (535)          | 22 / 0      | M*          | `modState`/`setModState`/`mouseButtonState`/`mouseDown`/`fingerDown`/`controllerButtonState` all present (camelCase); hotkey refusal log present (S5-11 fix)                                                                     |
| `core/GUI/GameControlDefs.js` (59)     | `core/GUI/GameControlDefs.h`           | n/a         | M*          | Verified clean (wave-13)                                                                                                                                                                                                         |
| `core/GUI/ViewInterfaces.js` (22)      | `core/GUI/ViewInterfaces.h`            | n/a         | M           | Metadata only; `Scrollable`/`ActionResponder` folded, noted S5-16                                                                                                                                                                |
| `TextSystem/Font.js` (697)             | `TextSystem/Font.cpp` (667)            | 11 / 0      | D           | **Atlas + r1762 fix verified** (§5); `getGlyph` fallback = lowest registered code (S5-07 fix)                                                                                                                                    |
| `TextSystem/GemMarkup.js` (191)        | `TextSystem/GemMarkup.cpp` (251)       | 0           | M*          | Verified clean (wave-13)                                                                                                                                                                                                         |
| `TextSystem/TextContainer.js` (1 109)  | `TextSystem/TextContainer.cpp` (1 010) | 23 / 0      | M*          | S5-08/S5-09 exclusion fixes hold; `insertText` present                                                                                                                                                                           |

### core (image / animation / render support)

| Engine file                      | Oracle                            | defs / miss  | Depth | Result                                                                                                                                                            |
| -------------------------------- | --------------------------------- | ------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/FontManager.js` (28)       | `core/FontManager.cpp` (11)       | 0            | D     | Faithful: `static ID = new TypeID("FontMgr")` ↔ `FontManager.cpp:9`; abstract `getFont`                                                                           |
| `core/ImageMgr.js` (50)          | `core/ImageMgr.cpp` (23)          | 2 / 0        | M     | —                                                                                                                                                                 |
| `core/ImageFactory.js` (31)      | `core/ImageFactory.cpp` (16)      | 1 / 0 (ctor) | M     | —                                                                                                                                                                 |
| `core/ImageWriter.js` (23)       | `core/ImageWriter.h` (23)         | n/a          | M     | Header-only upstream; matching JS contract                                                                                                                        |
| `core/Sprite2D.js` (150)         | `core/Sprite2D.cpp` (141)         | 10 / 0       | M     | RLE conversion path (`Sprite2D.cpp:107,126–128`) delegated to `core/Video/RLE.js`                                                                                 |
| `core/SpriteSheet.js` (69)       | `core/SpriteSheet.h` (68)         | n/a          | M     | Documented driver-injection deviation                                                                                                                             |
| `core/Bitmap.js` (76)            | _(no oracle .cpp)_                | n/a          | M     | Port type; honest header                                                                                                                                          |
| `core/Palette.js` (254)          | `core/Palette.cpp` (107)          | 11 / 3       | M     | `cbegin`/`cend` are C++ iterators (iteration); ctor name                                                                                                          |
| `core/PalettedImageMgr.js` (30)  | `core/PalettedImageMgr.cpp` (11)  | 0            | D     | Faithful ID-only TU                                                                                                                                               |
| `core/CharAnimations.js` (2 598) | `core/CharAnimations.cpp` (3 030) | 59 / 0       | M     | Census + stance/cycle tables verified wave-13. **Bodies unread → §6**                                                                                             |
| `core/Animation.js` (231)        | `core/Animation.cpp` (194)        | 11 / 0       | D     | Faithful: `delta = trunc(1000/fps)` (`Animation.js:133` ↔ `Animation.cpp:84`), `index_t` = uint16 wrap (`Animation.h:23,38`), mirror/isActive/pause-gap all match |
| `core/AnimationFactory.js` (93)  | `core/AnimationFactory.cpp` (73)  | 5 / 0        | M     | —                                                                                                                                                                 |
| `core/Particles.js` (428)        | `core/Particles.cpp` (330)        | 7 / 0        | M     | Census only                                                                                                                                                       |
| `core/VEFObject.js` (281)        | `core/VEFObject.cpp` (290)        | 13 / 0       | M     | Census only                                                                                                                                                       |
| `core/Paperdoll.js` (88)         | _(no oracle file)_                | n/a          | M     | Documented fold: header cites `CharAnimations.cpp:2930–2986` + `Interface.h:643–662`; delegates to `CharAnimations.setupPaperdollColours`                         |
| `core/Avatars.js` (376)          | _(no oracle file)_                | n/a          | M     | Documented fold: `LoadTable("avatars")`/`GetAnimResRef :615–641`                                                                                                  |

### plugins/GUIScript (Python-facing surface only; the 82 screen ports are S6)

| Engine file                                  | Oracle                                     | Census                   | Depth                    | Result                                                  |
| -------------------------------------------- | ------------------------------------------ | ------------------------ | ------------------------ | ------------------------------------------------------- |
| `plugins/GUIScript/GUIScript.js` (4 341)     | `plugins/GUIScript/GUIScript.cpp` (13 587) | **278/278 names, exact** | D (surface) / M (bodies) | **W16-S5-03/04/05**; name set exact, 70 aliases resolve |
| `plugins/GUIScript/PythonCallbacks.js` (8)   | _(no oracle file)_                         | n/a                      | M                        | Metadata stub — honest ("Readiness: seam")              |
| `plugins/GUIScript/PythonConversions.js` (8) | _(no oracle file)_                         | n/a                      | M                        | Metadata stub                                           |
| `plugins/GUIScript/PythonErrors.js` (8)      | _(no oracle file)_                         | n/a                      | M                        | Metadata stub                                           |

### plugins (binary formats)

| Engine file                           | Oracle                     | defs / miss | Depth            | Result                                                                                                                         |
| ------------------------------------- | -------------------------- | ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `CHUImporter/CHUImporter.js` (734)    | `CHUImporter.cpp` (503)    | n/a         | D (control loop) | Seven `IE_GUI_*` limbs + linked-control/silent-scrollbar law match `CHUImporter.cpp:359–372,440–466`; layouts verified wave-13 |
| `BAMImporter/BAMImporter.js` (478)    | `BAMImporter.cpp` (297)    | n/a         | M*               | V1/V2 header+frame+cycle+FLT verified wave-13/15; RLE is eager-decoded (recorded in-file, `BAMImporter.js:236–245`)            |
| `BAMImporter/BAMFontManager.js` (77)  | `BAMFontManager.cpp` (105) | n/a         | M                | Per-style `GetFont` dispatch present                                                                                           |
| `PLTImporter/PLTImporter.js` (122)    | `PLTImporter.cpp` (80)     | n/a         | M                | Types 1/2/3 present                                                                                                            |
| `TTFImporter/TTFFont.js` (64)         | `TTFFont.cpp` (198)        | 4 / 0       | D                | **W16-S5-09** (zeroSpace attribution); whitespace/`AliasBlank`/kerning law match                                               |
| `TTFImporter/TTFFontManager.js` (115) | `TTFFontManager.cpp` (165) | 3 / 0       | D                | Palette ramp (:89–108) exact; **W16-S5-08** (setPixelSize contract)                                                            |
| `TTFImporter/Freetype.js` (8)         | `Freetype.cpp` (44)        | n/a         | M                | Declared seam stub (no code)                                                                                                   |
| `MOSImporter/MOSImporter.js` (270)    | `MOSImporter.cpp` (178)    | n/a         | M                | —                                                                                                                              |
| `BMPImporter/BMPImporter.js` (280)    | `BMPImporter.cpp` (268)    | n/a         | M                | —                                                                                                                              |
| `PVRZImporter/PVRZImporter.js` (382)  | `PVRZImporter.cpp` (385)   | n/a         | M                | —                                                                                                                              |
| `BMPWriter/BMPWriter.js` (58)         | `BMPWriter.cpp` (56)       | n/a         | M                | —                                                                                                                              |

**Mechanical whole-slice evidence.** `node scripts/check-oracle-cites.mjs` → _17 557 cites, 0 stale_ (range
fit only — it cannot see W16-S5-07, see §4). Census totals: 24 GUI files = 448 oracle definitions, 5 names
absent, all classified (4 ctor/dtor, 1 real: `Tooltip::TextSize`); 13 core files = 129 definitions, 8 absent,
all ctor/iterator. No invented module in scope except the three 8-line `Python*` stubs, which declare
themselves as seams.

---

## §3 Findings

| #         | Sev    | Kind            | Port (file:line)                                                     | Oracle cite                                                 | Finding                                                                                                                                                                                                                                                                                                           | Evidence                                                                                                                                               | Conf |
| --------- | ------ | --------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| W16-S5-01 | **P2** | BUG             | `GUIScripts/GUIOPTExtra.js:287` + `core/GUI/View.js:456–460,465–478` | `GUIScript.cpp:2255–2266`; `View.cpp:49–55`                 | a `Color` is passed in the **sprite** slot of `View.setBackground`; upstream routes a dict to `SetBackground(nullptr, &color)`. `this.background` becomes the Color and `drawBackground` blits it (`sprite.Frame`) → TypeError on every frame of every GUIOPTExtra page                                           | read both bodies; `setBackground(sprite, color = null)` signature vs call site                                                                         | high |
| W16-S5-02 | **P2** | BUG             | `GUIScripts/GUIOPTControls.js:120`                                   | `GUIOPTControls.py:109–131,133–164`; `GUIOPTExtra.py:76–87` | `showOptionsDialog` unconditionally does `window.getControl(svc.helpControl).setText(...)`; `OptDone`/`OptCancel` never touch the help area and `OptHelpText` is per page. GUIOPTExtra calls it with the bare `svc` (`:307`, `:665`) → `getControl(undefined)` → `null` → throw when opening any GUIOPTExtra page | port lines + both oracle files read                                                                                                                    | high |
| W16-S5-03 | **P2** | DEAD            | `plugins/GUIScript/GUIScript.js:3756`                                | `GUIScript.cpp:13106–13119`                                 | `CheckFeatCondition(pc, "<cb>", …)` resolves `gs.feats?.["Check_<cb>"]`, and **nothing in the tree supplies `feats`** → always `scriptError("CheckFeatCondition","Callback failed")`; the IWD2/PST feat-callback limb is dead                                                                                     | `grep -rn "\bfeats\b" boot.js` = one comment (`:3622`); facade key set (98) and `guiScript` key set (36) both lack it; no `Feats.Check_*` table exists | high |
| W16-S5-04 | **P2** | DEAD            | `plugins/GUIScript/GUIScript.js:355,386,398,429,768,…,1886`          | `GUIScript.cpp:12811–13136` + the `GET_GAME()` sites        | the non-alias half of the Python surface reads seams the facade lacks: **20 non-optional `gs.getGame()`** + `gs.feats/variables/worldMapSeams/clearMessageLabel` (3 more, non-optional). `gemrb.GetEffects(...)` etc. throw `TypeError` instead of the `callAlias` log the alias half got in W15-07/r1735         | facade key inventory `boot.js:5461–5788` (98 keys, no `getGame`); `guiScript` `:6001–6117` has it; per-binding seam scan over 208 non-alias entries    | high |
| W16-S5-05 | P3     | DEAD            | `plugins/GUIScript/GUIScript.js:4230`                                | `GUIScript.cpp:10717`                                       | `if (!foundAny) gs.resetActionBar?.()` — no provider on the facade or on `guiScript` (the boot API exports it at `boot.js:7123` only), so upstream's `core->ResetActionBar()` never runs; a window with no equipment keeps a stale action bar                                                                     | optional call to an unsupplied name (W15-07 shape)                                                                                                     | high |
| W16-S5-06 | P3     | GAP + STALE     | `core/GUI/Tooltip.js:173`                                            | `core/GUI/Tooltip.cpp:102–105`                              | `Tooltip::TextSize()` is not ported: an **orphan doc comment** documents a method that has no body; callers read the `textSize` field directly (`WindowManager.js:477,684–685`), so behaviour is identical but the census has a hole                                                                              | method census + file read                                                                                                                              | high |
| W16-S5-07 | P3     | STALE           | `core/GUI/WindowManager.js:454`                                      | `core/GUI/WindowManager.cpp:476–497`                        | `DrawMouse` cite starts at 476, which is `#undef HIT_TEST`; the definition is at **:478**. Invisible to `check-oracle-cites` (the range exists) — the same class W15-26 fixed for `DrawTooltip`/`DrawWindowFrame`                                                                                                 | awk over `:476–620` boundary lines                                                                                                                     | high |
| W16-S5-08 | P3     | DEVIATION-UNDOC | `plugins/TTFImporter/TTFFontManager.js:100`                          | `TTFFontManager.cpp:146–148`                                | the non-scalable branch forwards the **family index** to `face.setPixelSize(index)`, where upstream calls `FT_Set_Pixel_Sizes(face, available_sizes[i].height, available_sizes[i].width)`; a host implementing the upstream contract sets the wrong size                                                          | read both; **no provider implements `setPixelSize`** (only `test/ttf-font.test.js:95`), so unexercised today                                           | high |
| W16-S5-09 | P3     | STALE           | `plugins/TTFImporter/TTFFont.js:18`                                  | `core/Interface.cpp:1628`; `TTFFont.cpp:187`                | the header calls `zeroSpace` "the FONT.2DA zero-space row"; upstream's source is gemrb.ini `[encoding] NoSpaces`, and the port's own reader is `Interface.js:2182` — no `fonts.2da` row is involved                                                                                                               | read both sides                                                                                                                                        | high |
| W16-S5-10 | P3     | TEST-GAP        | `test/r1460-guioptextra.test.js:112`                                 | —                                                           | the test supplies `helpControl: 15` into the service object, which production GUIOPTExtra callers never pass — the seam it stubs is exactly what hides W16-S5-02                                                                                                                                                  | read the fixture + both call sites                                                                                                                     | high |

Severity: **P0 0 · P1 0 · P2 4 · P3 6.** Kind: BUG 2 · DEAD 3 · STALE 2 · GAP 1 · DEVIATION-UNDOC 1 · TEST-GAP 1.

---

## §4 Detail (P2)

### W16-S5-01 — a `Color` in the background-sprite slot kills every GUIOPTExtra page's draw (P2, BUG)

Oracle, `plugins/GUIScript/GUIScript.cpp:2255–2266` (`GemRB_View_SetBackground`):

```cpp
if (pybg == Py_None) {
    view->SetBackground(nullptr);
} else if (PyDict_Check(pybg)) {
    const Color color = ColorFromPy(pybg);
    view->SetBackground(nullptr, &color);      // <- colour, no sprite
} else {
    Holder<Sprite2D> pic = SpriteFromPy(pybg);
    ...
    view->SetBackground(std::move(pic));
}
```

`core/GUI/View.cpp:49–55`: `SetBackground(Holder<Sprite2D> bg, const Color* c)` — the two slots are
independent; `GUIOPTExtra.py:77` `Window.SetBackground({'r':0,'g':0,'b':0,'a':180})` takes the dict branch,
so upstream stores **`background = nullptr`, `backgroundColor = (0,0,0,180)`**.

Port, `GUIScripts/GUIOPTExtra.js:287`:

```js
window.setBackground?.(new Color(0, 0, 0, 180)); // first arg = the SPRITE slot
```

`core/GUI/View.js:456–460` is faithful to the C++ signature (`setBackground(sprite, color = null)`), so the
page stores a `Color` in `this.background`. `drawBackground` (`View.js:465–478`) then does
`if (!this.background) return; const sprite = this.background;` and blits it — `Color` has no `Frame`, so
the blit path throws (or, on a host that tolerates it, draws garbage) **once per frame**, i.e. the page is
unusable and the exception repeats until the window closes.

Consequence: the GemRB options pages (audio/visual/advanced) cannot be opened. Fix shape:
`window.setBackground(null, new Color(0, 0, 0, 180))`.

### W16-S5-02 — `showOptionsDialog` dereferences an unsupplied help control (P2, BUG)

Oracle, `GUIScripts/GUIOPTControls.py:109–131`: `OptDone` and `OptCancel` set their own button text, action,
`MakeDefault`/`MakeEscape` and the PST `Cancel` variable — **neither touches a help textarea**. Help text is
`OptHelpText(text_id, text_strref)` (`:133–164`), called per page, and `GUIOPTExtra.py:87` calls it with that
page's own `controlIDs["help"]`.

Port, `GUIScripts/GUIOPTControls.js:115–120`:

```js
export function showOptionsDialog(window, svc, { done, cancel, help, onClose = null, onCancel = onClose }) {
	window.getControl(svc.helpControl).setText(svc.getString(help));
```

`GUIOPT.js` pages work because each builds `{ ...svc, helpControl: N }` (`GUIOPT.js:205,294,396,443,484,531`).
`GUIOPTExtra.js` passes the **bare** `svc` (`:307`, `:665`) and has already written the help text itself
(`:300–304`, `:660–664`). So `svc.helpControl` is `undefined`, `getControl(undefined)` yields `null`, and
`.setText` throws before the Done/Cancel buttons are wired — the page never opens.

Two flaws in one line: (i) the control id comes from a service the Extra path does not supply, and (ii) the
result is not null-guarded, though upstream's equivalent (`OptHelpText`) is only ever called for a page that
has the control. Fix shape: drop the line (the per-page code already does `OptHelpText`'s work), or guard it
with a rule-12 log when `svc.helpControl == null`.

### W16-S5-03 — `CheckFeatCondition`'s callback limb is dead (P2, DEAD)

Oracle `GUIScript.cpp:13106–13119` resolves a string callback through the engine's feat table
(`Feats::Check_<name>`) and runs it with the parsed numeric arguments. Port `GUIScript.js:3750–3759`:

```js
CheckFeatCondition: (gs, pc, callback, ...rest) => {
	const game = gs.getGame?.() ?? gs.game;
	const actor = pc > 1000 ? game?.getActorByGlobalID(pc) : game?.findPC(pc);
	if (!actor) return scriptError("CheckFeatCondition", "Actor not found!");
	if (typeof callback === "string" && callback) {
		const fn = gs.feats?.[`Check_${callback}`];
		if (!fn) return scriptError("CheckFeatCondition", "Callback failed", callback);
```

`feats` is supplied by nothing: the facade key set (`boot.js:5461–5788`, 98 keys) lacks it, the `guiScript`
aggregate (`boot.js:6001–6117`, 36 keys) lacks it, and the only `feats` token anywhere in `boot.js` is the
comment at `:3622`. So the string form **always** returns the "Callback failed" error; only the numeric form
(`s1..s4` + `diffCore`) works. The r1735 archive row for S5-01 claims "CheckFeatCondition (`diffCore` pairs

- the `Feats.Check_<cb>` seam)" — the first half is real, the second half names a seam that does not exist.

### W16-S5-04 — the Python-name surface throws where the alias half logs (P2, DEAD)

The facade is built as `{ ...dialogGuiSvc(), <51 explicit members> }` and then
`return installPythonBindings(svc)` (`boot.js:5461–5783`). Its own key set is **98** names and does **not**
contain `getGame`, `feats`, `cache`, `getFont`, `variables`, `worldMapSeams`, `resetActionBar`,
`clearMessageLabel`, `getGameString`-siblings, etc. The richer `guiScript` object at `:6001–6117` supplies
`getGame`/`gameData`/`itemTypes`/`displaymsg`/`getCurrentContainer`/… — so the **host and GUIScript paths
work**, which is why nothing visibly breaks today. But the 278 Python names are installed on the facade, and
the per-binding scan of the 208 non-alias entries shows 23 non-optional reads of the missing names:

```
non-optional gs.<seam>: getGame 20, clearMessageLabel 1, variables 1, worldMapSeams 1
gs.getGame() lines: 355,386,398,429,768,877,923,967,1112,1156,1167,1221,1243,1264,1312,1759,1817,1836,1854,1886
```

Bindings affected (from the same scan): `GetEffects`, `DispelEffect`, `GetSpellCastOn`, `CountEffects`,
`GetSlots`, `GetSlotType`, `GetContainer`, `GetContainerItem`, `GetPlayerPortrait`, `LeaveContainer`,
`LeaveParty`, `ChangeContainerItem`, `ChangeStoreItem`, `IsValidStoreItem`, `StealFailed`,
`SetupQuickItemSlot`, `UseItem`, `ConsolidateLoot`, `DropDraggedItem`, `GetJournal*`,
`TextArea_ListResources`, `CreateView`, `SetGlobal`.

Consequence: a console/mod/`runGUIScript` caller that writes the **upstream name** (`svc.GetEffects(pc,"SPL")`)
gets a `TypeError`, not the `GUIScript.js:4323–4337` `{}: the facade has no '{}' seam` log the 70 aliases
give. That makes the "278/278" record true about _names_ and overstated about _reachability_. Fix shape:
supply `getGame: () => gameRef.game` (and `cache`, `feats`, `worldMapSeams`, `resetActionBar`) on the facade
— or normalise the 23 reads to the `gs.getGame?.() ?? gs.game` form the rest of the file already uses.

---

## §5 Verified clean (do not re-derive)

- **Glyph atlas + the r1762 driver-sprite fix** (`Font.js:105–190,196–213` ↔ `Font.cpp:68–112,124–167`).
  `#grow` drops `this.Sheet`/`invertedSheet` and copies the packed bytes (`:127–142` ↔ `Font.cpp:80–98`);
  `addGlyph` locks before the write and unlocks after (`:145,182–184` ↔ `Font.cpp:88–91,110–112`), and
  `#makeSheet` builds through `video.createSprite` (`:196–213` ↔ `Font.cpp:126`). The mechanism now works for
  glyphs rasterized **after** the first draw, which is lesson 48's exact trap. Segment/row agreement is the
  corrected law (`:159–170`), not the disproved wave-13 note (S5-05 archive row holds).
- **`Font::GetGlyph` fallback** (`Font.js:348–363` ↔ `Font.cpp:235–244`): lowest registered char code, with
  the rule-21 bound and a documented blank-glyph return. S5-07 fixed.
- **`Animation` numeric law** (`Animation.js:132–168` ↔ `Animation.cpp:71–124`): `delta = trunc(1000/fps)`,
  `inc = floor((time-starttime)/delta)`, `frameIdx` wrap at `uint16_t` (`Animation.h:23,38`), the pause-gap
  compensation (`:96`), `starttime === 0` latch. `mirrorAnimation`/`isActive` match `Animation.cpp:153–192`
  including the `animArea` negation. The one-clock rule holds (`setAnimationClock`, no `Date.now()` per
  animation).
- **`zeroSpace` wiring** (`boot.js:3491` ← `getTLKEncoding().zerospace` ← `Interface.js:2182`
  `NoSpaces`; `TTFFont.js:31` ↔ `TTFFont.cpp:187`): the value reaches the font; the _source_ is misdescribed
  in the header only (W16-S5-09).
- **TTF palette ramp** (`TTFFontManager.js:30–41` ↔ `TTFFontManager.cpp:89–108`): `m = (r+g+b)/3`,
  `a = m > 2 ? min(2m, 255) : 0`, index 0 untouched (ctor's key), `updateVersion()` after the copy.
- **`FontManager`** (`FontManager.js:26–31` ↔ `FontManager.cpp:9` + `FontManager.h:17–24`).
- **Python binding name set** — exact: `GemRBMethods[]` 219 entries / 218 unique + `GemRBInternalMethods[]`
  60 = **278 unique**; `PY_BINDINGS` 278, **0 missing, 0 invented**. The oracle's one duplicate
  (`GetSprite` listed twice) is correctly collapsed.
- **Alias resolution** — all **70** string aliases name a member the facade actually carries (checked against
  the 98-key set); `callAlias` logs an unresolved seam (`GUIScript.js:4323–4337`). W15-07 fixed.
- **W15-11 / W15-12 / W15-13 / W15-14 host-leak fixes are real and the engine owns each law**:
  plain-`l` gated by `!hudCanvas` (`apps/game/main.js:2151`); edge scroll is a getter over the live config
  (`GameControl.js:236–238` ↔ `GameControl.cpp:1683`, default `InterfaceConfig.h:79`); no F1–F12 host branch
  (only the comment at `main.js:2118`, engine binds `GEM_FUNCTIONX`, `Button.js:257` ↔ `EventMgr.h:58`); no
  host colour-cycle step (`main.js:1888` comment only). No `Date.now()` second clock in the input/render path.
- **W15-26 cite fixes** — `DrawTooltip 531–586` (`:628`) and `DrawWindowFrame 588–617` (`:593`) now match the
  oracle definitions exactly (`WindowManager.cpp:531/586`, `:588/617`); `DrawCursor 499–529` matches too.
  Only `DrawMouse` is still 2 lines early (W16-S5-07).
- **`GameControl::OnKeyPress`** (`GameControl.js:1655–1745` ↔ `GameControl.cpp:704–824`): modifier skip with
  `mod << 20`, `towupper(character)` hotkey fallback, arrow-key pair mask with opposite-key override, the
  `'0'`/`'-'`/`'='`/`'7'`/`'8'`/`'9'` select loops (`while (i--)`, `2*(k-'6')-1`), TAB/ESCAPE no-op. The
  `resolveKey` seam it calls **is** supplied (`boot.js:6758` → `KeyMap.resolveKey`, exposed at `:4081`).
- **CHU control construction** (`CHUImporter.js:560–682` ↔ `CHUImporter.cpp:359–372,440–466`): all seven
  `IE_GUI_*` limbs, the linked-control pairing (a linked scrollbar is _not_ added to the window's draw list),
  the `GetControl` default branch logging an unsupported type, and the `0xffff` id mask (S5-13/S5-14 rows).
- **BAM RLE** (`BAMImporter.js:142–150` ↔ `BAMImporter.cpp:143–175`): the deferred `RLE8Bit` sprite is folded
  into an eager `decodeRLEData` whose law matches `RLE.h:13–37` (`core/Video/RLE.js:37–80`), including the
  bounded short-stream arm (r1682). The fold is recorded in-file (`BAMImporter.js:236–245`).
- **`TooltipBackground`** right-curl gap (`Tooltip.js:105–113`) is a _recorded_ deviation (`decisions.md`
  2026-12-02) — rule 1 satisfied, not a finding.
- **Prior-wave rows re-checked, all still fixed**: S5-05 (atlas note), S5-06 (`GlyphAtlasPage` now ported),
  S5-07 (fallback code), S5-08/S5-09 (exclusion rows), S5-10 (`lowerForFeature`), S5-11 (hotkey log),
  S5-15 (`willDraw` dead branch), S5-17 (`r1720-python-bindings-gui.test.js` oracle-gated),
  S5-19 (`Console.cpp:14` cite). No wave-13/14/15 row in my slice is open in `found-issues.md`.

---

## §6 Blind spots (unverified, not clean)

| Area                                                                                          | Why                                                                                                                                                                                                                               | What a wave-17 read should target                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/CharAnimations.js` (2 598 loc)                                                          | budget: census + tables only                                                                                                                                                                                                      | the animation-type → cycle selection, per-stance palette/`ninePalette` application (`CharAnimations.cpp:1204,1235–1238`), `AddVHR2Suffix`/`AddLRSuffix`, the paperdoll part z-order tables                             |
| `core/GUI/GameControl.js` beyond input                                                        | budget: `onKeyPress`/`onKeyRelease`/`edgeScrollOffset` read; ~2 400 lines not                                                                                                                                                     | form-selection rectangle + `SelectGroup`, the target-mode state machine, `PerformActionOn`'s per-type action construction, `OnGlobalMouseMove`'s scroll vector                                                         |
| `core/GUI/{Button,TextArea,ScrollView,ScrollBar,Slider,MapControl,WorldMapControl}.js` bodies | census + spot checks                                                                                                                                                                                                              | `Button::DrawSelf` state selection and the `IE_GUI_BUTTON_*` flag matrix; `TextArea::UpdateState`/`SpanSelector`; scrollbar trough/slider hit-testing; world-map link geometry                                         |
| `plugins/…/{MOS,BMP,PVRZ,BMPWriter,PLT,BAMFontManager}.js` decode bodies                      | mechanical only                                                                                                                                                                                                                   | PVRZ tile bounds, MOS/PVRZ tiling across page sizes, PLT gradient types 1/2/3 rounding                                                                                                                                 |
| TTF non-scalable faces                                                                        | **no provider implements `loadFace`/`setPixelSize`** in `platform-*` (only `video.loadFontFace`, `canvas-video.js:168–215`, which has no `scalable`/`numFixedSizes`) → the branch is dead in production and untestable headlessly | decide the seam contract (W16-S5-08) before a host implements it                                                                                                                                                       |
| `plugins/TTFImporter/Freetype.js`                                                             | 8-line declared stub, no code                                                                                                                                                                                                     | whether any host will ever need the `iconv`/charmap half (`TTFFont.cpp:34–58` UTF-16 conversion is inside `TTFFont::GetGlyph` and _not_ ported — the port passes the raw char code)                                    |
| `plugins/GUIScript/GUIScript.js` 172 inline bodies                                            | seam scan only, bodies not read                                                                                                                                                                                                   | per-binding argument order (`p0` then `p3..p12` in `CheckFeatCondition` is the only one re-read)                                                                                                                       |
| `core/Avatars.js`, `core/Paperdoll.js`                                                        | port folds with oracle cites; not diffed against `CharAnimations.cpp:58,615–641,2930–2986`                                                                                                                                        | the avatar floor-lookup and the BMP row-palette loader                                                                                                                                                                 |
| GUIOPT pair (W16-S5-01/02)                                                                    | I verified both against the oracle but did **not** run the pages                                                                                                                                                                  | a headless render of one GUIOPTExtra page would turn `TypeError` into a pin; the fix shape is in §4, and an earlier attempt at it is parked at `grb-tmp/audit16/patches/agent-inflight-4.diff` (not mine, not applied) |

Nothing in this report is inferred from a JS comment alone: every finding quotes an oracle line I opened in
`_blobs_/gemrb-master/gemrb/` and a port line I read at `6c98bad5`.
