# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) and
[2026-11-20 action and level parity](archive/decisions-2026-11-20-action-and-level-parity.md) and
[2026-11-21 early parity](archive/decisions-2026-11-21-early-parity.md) and
[2026-11-21 party, actors and GUI](archive/decisions-2026-11-21-party-and-gui.md) and
[2026-11-21 inventory and actor rules](archive/decisions-2026-11-21-inventory-and-actor-rules.md) and
[2026-11-21 action and effect rules](archive/decisions-2026-11-21-action-and-effect-rules.md) and
[2026-11-21 save, GUI and boot](archive/decisions-2026-11-21-save-gui-and-boot.md) and
[2026-11-22 authored GUIW panel, options windows and proficiency flow](archive/decisions-2026-11-22-authored-guiw-and-windows.md) preserve the earlier
entries, dates and headings. Append new decisions at the end of this file.
Record the reason and authority for each decision. Put behavioral detail in
[engine specs](specs/) and use [port status](port-status.md) for progress.
When this log grows past ~500–700 lines, archive the older entries verbatim
into `archive/` (owner directive, round 864) — never edit past entries.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the direct core portable.** Use plain JavaScript ES modules and
  injected platform services. The direct `@grb/engine` port proceeds in
  dependency waves. The playable sim stays available during the transition
  to the direct engine. [Port roadmap](full-port-roadmap.md) ·
  [Platform interface](platform-interface.md)
- **Keep world raster and UI separate.** Canvas draws original bitmap art
  and world pixels. DOM windows and text, including world-space overhead
  text, project engine state. Existing web DOM IDs are an integration
  contract. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Run unit tests with and without the
  BG2 demo data, Biome and the web build before committing. The owner
  deferred Playwright until full code parity so the settled host can be
  tested against the direct runtime. [Repository rules](../../AGENTS.md)

## 2026-11-24 — CommonWindow + keymap rows, faithful MWinBG/UpdateControlStatus, EF_CONTROL live wire (r1038)

- **`GUIScripts/CommonWindow.py` ported** (`packages/engine/src/GUIScripts/CommonWindow.js`):
  `SetGameGUIHidden`/`IsGameGUIHidden`/`ToggleGUIHidden` (GS_HIDEGUI OR/NAND),
  `PortraitPanePress` (GS_PORTRAITPANE toggle), and `AddScrollbarProxy` —
  a `View` spanning `leftctl.x … sbar.x` at the scrollbar's y/height, added in
  front of control 99, `SetEventProxy(sbar)`; ids start at 1000. `GUISTORE.py`
  shopping (`:446–455`) and steal (`:621–640`) stacks now use it; the host's
  per-button wheel hacks are deleted. A missing control-99 sibling logs
  WARNING and still attaches in front (rule 12; upstream would prepend).
- **Keymap rows wired** in `boot.js`'s `runKeymapFunction`: Hide_Interface →
  `CommonWindow.ToggleGUIHidden`, Right_Interface → `PortraitPanePress`,
  Left_Interface → `MessageWindow.ToggleMenuWindow` (module-level dispatcher
  over the bound pane, `MessageWindow.py:81–82`). `index.js` exports the
  CommonWindow functions plus `consumeControlFlag`/`ControlStatus`/`EventFlags`/
  `toggleViewsEnabled`/`toggleViewsVisible`.
- **`MWinBG` ported faithfully** (`MessageWindow.py:85–122`), replacing the
  hand-built candidate list: EE suffix `"9"` only when `IsAnyEE`; unknown
  non-EE packs are `ValueError` upstream → ERROR log (rule 12); a
  `HasResource(bg, RES_MOS)` miss bumps the process-wide `tries` and recurses
  once to `GUIW08` (`IsBG2OrEE`) or `GUIW`; a second miss is `RuntimeError`
  upstream → ERROR log. First use caches the sprite height into `WinSizes[size]`.
  Seams: new svc `hasResource` (`gameData.exists(name, IE_MOS_CLASS_ID, true)`)
  and `isAnyEE` (`eng.isEE`); `WinSizes` stays per binding (host rebinds follow
  pack changes). Demo behaviour unchanged (GUIW10 art missing → GUIW08 art).
- **`UpdateControlStatus` re-shaped to the upstream branch law**
  (`MessageWindow.py:177–245`): top re-arm (Expand `SetDisabled(False)` +
  ResizeTop + `GEM_PGUP`; Contract NAND(Invisible|Disabled) + ResizeBottom +
  `GEM_PGDOWN`), then exactly one branch — init (size + OPTWIN/PORTWIN
  minimize + clock), `Expand==LARGE` (restore or `SetDisabled(True)`),
  `GS_DIALOG` (remember + LARGE), `SMALL` (`ContractButton` OR
  Invisible|Disabled). The state-based `setState`/`setVisible` visuals and the
  click handlers' extra `updateControlStatus()` calls are gone: upstream
  applies those on the next EF_CONTROL tick, and the OnPress handlers only
  `SetMWSize` (`:203–213`). Consequences now pinned: init at SMALL leaves the
  collapse button armed; a contract click during a dialogue shrinks for one
  tick and becomes the restore size (upstream quirk).
- **Root cause of the live HIDE_CUT no-op fixed**: the `new Game({...})`
  services in `boot.js` never carried `setEventFlag`, so
  `Game::SetControlStatus` (`Game.cpp:1405–1412`) changed `ControlStatus` but
  EF_CONTROL never reached `Interface::HandleEvents` — `h` updated CS_HIDEGUI
  while the panes stayed visible. The Game services now feed the loop's
  `eventFlag` closure; live AR0601: `h` hides all four HIDE_CUT windows on the
  next tick, `h` again restores them, PGUP/PGDOWN grow 50→140→300 and back,
  and expand disables only on the tick after reaching LARGE — exactly the
  upstream EF_CONTROL law. (The headless browser throttles rAF, so the live
  probe drove `updateGameLoop()` manually between key events.)
- **SDL key table ported** (`packages/platform-web/src/input.js`):
  Home/End/PageUp/PageDown/Delete/Backspace/ScrollLock(→GEM_GRAB) and F1–F12
  (→`gemFunctionX`), per `SDLVideo.cpp:57–110`; pinned in `time-input.test.js`.
  Without it PageUp/PageDown never reached the message-window hotkeys.
- Tests: `gui-commonwindow.test.js` (4) pins the CommonWindow laws incl. proxy
  order/hit-test/wheel forwarding; `gui-hud.test.js` now pins PGUP/PGDOWN,
  ToggleMenuWindow, the branch law and the HIDE_CUT EF_CONTROL round-trip
  (fake loop flag + `runGUIScript` mirror). Deviations recorded in the spec:
  host width cap and contract x clamp in `setMWSize` remain (browser layout,
  `specs/message-window-hud.md`), and `mwBackgroundName` returns null instead
  of raising.

## 2026-11-23 — Message-window display resize law; AR0604 dialog pane fixed

- The AR0604 (Aerie) dialog pane dropped the expand/contract buttons and the
  bottom frame row while the CHU geometry was verified correct. Root cause:
  each pane canvas _is_ its own `Video` display, and when `SetMWSize` grew
  the SMALL pane to LARGE (`MessageWindow.py:133–174`, `MessageWindow.py:237`
  dialogue path) the host resized the canvas but never followed with
  `video.resize()`, so `screenClip` kept the pre-growth height 109 and
  `clippedDrawingRect` (`Video.cpp:54–69`, `Video.cpp:148–158`) silently
  zeroed every blit below it. `renderGuiWindow`'s repaint sync block now
  resizes the pane video with the canvas — our thinnest seam for upstream's
  viewport resize (`Interface.cpp:1094` `ResizeSDLViewport`). Pinned
  headlessly by a `canvas-video.test.js` test; all laws recorded in the new
  [`specs/message-window-hud.md`](specs/message-window-hud.md).
- Data gap classified as lawful, not a bug: the BG2 demo lacks the `GUIW10`
  message-window backgrounds (`guwbtp20`, `guwbtp30`, `guiwdmb0`), so
  `MWinBG` (`MessageWindow.py:85–122`) falls back to the 800-px `GUIW08` art
  inside the 1024-px `GUIW10` window and leaves a transparent right gutter —
  GemRB with identical data draws the same. `GetWindowPack` takes the host
  stage client size as the video dimensions (`GUICommon.py:21–71`): demo at
  1280×900 resolves `GUIW10`, at 1280×800 `GUIW08`.

## 2026-11-23 — HIDE_CUT visibility law; CS_HIDEGUI round-trip replaces the host HUD heuristic

- Ported the alias/visibility layer the HUD hides through, first pass of the
  CHU-native UI pivot: the scripting-alias registry (`ScriptEngine::GUIDict`
  `core/ScriptEngine.cpp:11–37`; `View` `scriptingRefs` +
  `Create/Assign/Replace/Remove/Clear/GetScriptingRef` `core/View.cpp:895–966`,
  tombstone group `__DEL__` `:914–918`), the ref classes `ViewScriptingRef`/
  `WindowScriptingRef`/`ControlScriptingRef` (`GUIScriptInterface.h:14–120`),
  `GetWindow`'s window-only cast (`core/GUIScriptInterface.cpp:39–43`), `GetViews`
  (`:45–57`), `View.AddAlias` (`plugins/GUIScript/GUIScript.cpp:1087–1110`),
  `RegisterScriptableWindow` (`core/GUIScriptInterface.cpp:81–87`) wired into
  `createWindowFromChu` exactly where `GUIFactory::CreateWindow` does it
  (`plugins/GUIFactory/GUIFactory.cpp:14–22`, failure → DEBUG log), the group
  toggles `ToggleViewsVisible`/`ToggleViewsEnabled` (`core/Interface.cpp:1832–1853`)
  and the `EF_CONTROL` slice of `Interface::HandleEvents` (`:746–755`), plus the
  five `MessageWindow.py:22–79` `OnLoad` alias blocks (MSGWIN, MsgSys, HIDE_CUT
  0–3, OPTWIN, NOT_DLG — BG2 uses the shared script, no own copy).
  Laws in [`specs/message-window-hud.md`](specs/message-window-hud.md), pinned by
  `packages/engine/test/gui-hide-cut.test.js`. `RegisterScriptableControl`/
  `ModifiedCtrlIdForWin` (`core/GUIScriptInterface.cpp:8–16,58–78`) stay deferred
  until GUI scripts fetch aliased controls.
- **Host deviation retired** (rule 11): the `apps/game` 100 ms HUD poll computed
  `hideGUI = CS_HIDEGUI || !canIssuePlayerCommand()` — a home-grown guess. Now it
  only mirrors the engine's `View::Invisible` flag on each pane window, which the
  HandleEvents round-trip owns (`Game::SetControlStatus` raises `EF_CONTROL`
  `core/Game.cpp:500–510`; the toggle is the only writer). With the boot demo's
  intro `CS_HIDEGUI` set, the HUD now legitimately starts hidden, as in GemRB.
- Thin seams recorded: boot.js keeps the event-flag in its loop closure and hands
  it to `consumeControlFlag` via a getter/setter adapter (`{ eventFlag }`);
  `runGUIScript` dispatches by module through a static map (only `MessageWindow`
  is loop-driven today); `bindMessageWindow` re-applies the current `CS_HIDEGUI`
  truth once at bind time (port addition — upstream's `OnLoad` always runs before
  the first tick) and uses `AddAlias(overwrite=true)` for host rebinds so CHU
  pack aliases survive; `GetScriptingRef()` no-arg overload became
  `firstScriptingRef()`; `ScriptingClass()`/`Clone`-based proxying not ported.

## 2026-11-23 — fonts.2da layer: LoadFonts/GetFont ported; TTFImporter gap ruled inert

- **`Interface::LoadFonts` ported** (`Interface.cpp:1245–1285`) into
  `core/Interface.js` (`loadFonts`), called from `boot.js` in the MainInit
  position — after palettes/defsound, **before `preloadColors()`** (:549 → :551).
  It builds the `fonts` map (Interface.h:404) keyed by the uppercased
  RESREF column; `getFont` (:1665–1672) resolves CHU/GUIScript font refs
  case-insensitively, null on miss; `getTextFont`/`getButtonFont`
  (:1674–1682) follow the `TextFont`/`ButtonFont` ini keys read like the
  `ASSIGN_RESREF` lines (:1518, :1522, boot `setFontConfigResRefs`).
  Spec: [`specs/gui-fonts.md`](specs/gui-fonts.md); pinned by
  `packages/engine/test/fonts-table.test.js`.
- **Fatal semantics kept fatal**: missing table → throw `"Cannot find
fonts.2da."` (:1249 ThrowException); unresolvable FONT_NAME → FATAL log +
  throw naming both refs. Upstream `error()` is `[[noreturn]]`
  (Logging.h:37–43, exit(1)); a browser has no exit, so the port throws —
  boot aborts either way (deviation).
- **TTFImporter gap settled as inert** for all current data: `GetResourceHolder`'s
  third argument is only a **preferredType hint** (`core/ResourceManager.h:48`),
  any plugin that recognizes the stream is consulted. Classic and BG2EE
  `fonts.2da` map `FONT_NAME == RESREF` entirely to BAMs (census on the real
  demo table: 14 rows, PX_SIZE 14, FLAGS=1 only on STATES/STATES2), so
  BAMFontManager loads every row regardless of the flag. Only a genuine
  TTF-backed override (GemRB `demo/override/fonts.2da`) would need the plugin.
- **Host seam narrowed**: the five `getFont: eng.cache.peekBamFont` sites in
  `apps/game/gui-window.js` now resolve through `eng.getFont` (the fonts.2da
  map) with the BAM cache only as fallback — the interim shim retires entirely
  once `Font::Print`/`RenderText` land and controls draw their own text.
  Next slice after this: engine text blit + Label/TextArea `DrawSelf`.

## 2026-11-23 — Font draw layer: Print/RenderText/RenderLine + color blit laws ported

r1016 ports the text-rendering half of `core/GUI/TextSystem/Font.cpp` into
`core/GUI/TextSystem/Font.js`: `Print` (491–537) with the vertical-alignment /
BG2 GUIINV neg-y law (`NO_CALC` + too-tall → height = rgn.h, offset may go
negative), `RenderText` (246–400) — line bands of `LineHeight`, RIGHT/CENTER
placement with word-by-word rewind, the exact wrap order (assign `linePos` to
the first non-whitespace **then** slice the remainder — the wrapped line
starts at the next word), the offscreen fast-path, the `linePos === 0`
no-progress guard and the trailing-`\n` point bump, `RenderLine` (402–489) —
word loop, forceBreak truncation at the line edge, kerning subtracted before
the glyph (454), the upstream `currChar > AtlasIndex.size()` off-by-one kept
verbatim, and the glyph-vs-line-band `intersectsRegion` abort — plus the
three `GlyphAtlasPage::Draw` color laws (124–167): background fonts blit the
sheet BLENDED|COLOR_MOD in **bg**, then the **inverted sheet** ADD|COLOR_MOD
in **fg** (fg black = second pass skipped); plain fonts one COLOR_MOD fg
blit; no colors = plain BLENDED. BAMFontManager now builds the inverted sheet
at load (palette `255−rgb`, alpha kept) — pinned in `bam-font.test.js`; the
whole draw law is pinned by `font-render.test.js` (recording Video fake).

- **Deviations (all thin, all in `gui-fonts.md`)**: no glyph atlas (one
  sprite + inverted sprite per glyph; `atlasIndexSize` replaces
  `AtlasIndex.size()`); `Print`'s canvas out-buffer mode omitted (no caller
  in this port yet); `video` is a method parameter rather than the global
  `VideoDriver` (engine stays platform-free, rule 4); `PrintColors` is a
  `{fg, bg}` pair. Host proxy note: `canvas-video.js` `blitSpriteRegion`
  subtracts `spr.Frame.x/y` from dst, so glyph sprites pin `Frame.x/y = 0`.
- **Why now**: this is the first step of the owner pivot — retire the
  HTML/CSS DOM game-UI in favor of the real CHU/BAM UI drawn by the engine.
  With `Font::Print` live, Label/TextArea can draw themselves (next slice),
  which is the blocker for canvas-drawn OptionsWin/PortraitWin.

## 2026-11-23 — GUI draw chain ported: View::Draw, screen-absolute convert terminus, event-space law

r1017 ports the window-drawing half of the pivot: the real
`View::Draw` chain (View.cpp:237–273) in `View.js` — clip save/narrow/restore
around `video.screenClip`, `needsDraw` evaluated **before** `WillDraw`,
`DrawBackground`/`DrawSelf`/`DrawAfterSubviews` gated on it (cpp:256–267),
`DrawSubviews` unconditional even for a clean parent (cpp:264), `DidDraw` the
only unconditional step (cpp:267), `dirty` cleared only after a real draw
(invisible/invalid-intersect early returns keep it set). `Label::DrawSelf`
prints through the r1016 font with `UseColor` as an authored flag (Label.cpp:25–33,
44–48); `TextContainer::WillDraw` runs the margin-clip law (TextContainer.cpp:293–313)
and `DrawSelf` prints one run per colored segment; `TextArea` draws its
speaker picture (TextArea.cpp:245–250, 292–302) and `SetScrollbar` keeps the
upstream law that treats the bar's frame origin as **authored in window space**
(cpp:652–678); `ScrollView::ContentView` clips to the parent `ContentRegion`
(ScrollView.cpp:72–91); `Window::DrawAfterSubviews` paints the disabled
overlay (Window.cpp:158–168); `WindowManager::DrawWindows` composes
back-to-front with gameWin, fade rect, modal shadow and modal-on-top
(WindowManager.cpp:624–712). Pinned by `gui-draw.test.js`,
`gui-control-window.test.js`, `gui-windowmanager.test.js`; law in
[`specs/gui-draw-chain.md`](specs/gui-draw-chain.md).

- **Deviation — screen-absolute convert terminus**: upstream
  `ConvertPointToWindow` stops at the window and the window origin is folded
  in later via `backBuffer->SetOrigin(frame.origin)` at composite
  (Window.cpp:170–177). This port has no back buffers and draws direct-to-screen,
  so the **root view's frame origin joins the convert chain**:
  `ToWindow/FromWindow` and `ToScreen/FromScreen` (aliased, cpp:338–356)
  speak screen-absolute coordinates in both directions, and `DrawingFrame()`
  already returns the screen frame — the old `Window` override and the two
  WM pre-strips were removed. `TextArea::SetScrollbar` needed the one
  compensating translation (detached bars stay authored window-space; an
  attached bar's screen origin gets the window origin subtracted) — the
  first bug this terminus exposed, plus two tests that had quietly assumed
  the old window-local return.
- **Event-space law**: `event.pos` stays screen-absolute through
  `EventMgr → WindowManager → Window::DispatchEvent`, which converts
  **exactly once** (the Window.cpp:515 `SubviewAt(ConvertPointFromScreen(...))`
  pattern); control handlers receive view-local points, drag tracking stores
  the screen origin and reconverts on release. Tests dispatch at screen coords.
- **Small gaps kept open (documented, inert)**: `DrawWindowFrame`'s "WINF*"
  edge pieces (flag tracked, unported — CHU windows draw their own chrome);
  `WindowManager.fadeColor` is a plain field (full FadeColor system later);
  TextContainer keeps the JS `lines[]/segments[]` model and the editable
  caret waits for the TextEdit port.
- **Why now**: with Label/TextContainer/TextArea drawing themselves, the
  next slice is host wiring — `screenClip`/`setScreenClip` on the canvas
  video proxy + one `winmgr.drawWindows(video)` call — which retires the
  `gui-window.js` draw mirror and puts OptionsWin/PortraitWin on the canvas
  at authored scale.

## 2026-11-23 — Button/ScrollBar DrawSelf + GUIAnimation ported: engine-drawn CHU controls (r1018)

- **GUIAnimation ported in full** (`core/GUI/GUIAnimation.js` replaced its
  8-line stub; GUIAnimation.cpp:14–95, .h:26–158). `ColorCycle` keeps the
  upstream step table `[6,4,2,0,2,4,6,8]` and the `(a*step + b*(8−step)) >> 3`
  blend with **alpha = c1.a** (cpp:21–27); `AdvanceTime` uses `>>>` because the
  upstream shift runs on unsigned `tick_t` (wraps for negatives — the
  `time - timeOffset` path proves it). `PointAnimation` lerps with truncation
  and freezes at `end` (`Next` skips `GenerateNext` once ended, .h:36).
  `ColorAnimation`: the no-arg instance is the **ended default** (zero-alpha
  tint is the Button no-op); the parameterized one forces both alphas to
  0xff, seeds `timeOffset = (now >>> 7) & 7` and **reverses the blend**
  (`Blend(end, begin)`, cpp:62–66) so `HasEnded` converges on `end`; `repeat`
  never ends. `SpriteAnimation` wraps a BAM `Animation`, keeps the last frame
  when `nextFrame()` returns null, and `HasEnded` follows `endReached`
  (cpp:72–95). `globalColorCycle` exists (Interface.cpp:1061 advances it;
  per-frame advance wiring lands with the shared-WindowManager round).
- **`Button::DrawSelf` + `DrawLabel` ported verbatim** (Button.cpp:107–240,
  243–312). Faithful quirks kept, not "fixed": PRESSED sinks `drawFrame` by
  `pushOffset(2,2)`; disabled controls grey via `GFFlags.GREY_DISABLED_CONTROLS`
  else SEPIA the picture (cpp:113–121); `SHADE_BASE` halves the base image
  blit; the **vertical** picture blit adds `Frame.origin` while the
  **HORIZONTAL** clipped blit does not (cpp:150–195); the horizontal
  health-bar overlay runs a `ColorAnimation` through `BlitGameSprite` with
  `COLOR_MOD`; the BAM-animation block centers on `this.frame` while the
  static picture centers on `drawFrame` (cpp:196–214); `pictureList` stacks
  center-first, BG1_PAPERDOLL top-left, `CENTER_PICTURES` per-frame offset.
  `DrawLabel` keeps the anchor-branch **asymmetry** (LEFT arm tests `flags`,
  the others test `align`), the single-line −5 margin shrink guarded by the
  four alignment bits, and the uint8 `*0.66` dim that truncates (cpp:299–307).
  `WillDraw` converts an ended `SpriteAnimation` into a static Picture and
  fires `ControlAction.EndReached` (== upstream `ACTION_CUSTOM`-adjacent
  `ACTION_ENDED`, Button.h:83); `DidDraw` advances `overlayAnim`/`animation`
  through `services.getMilliseconds` — the DI clock seam the host now supplies.
- **`ScrollBar::DrawSelf` ported verbatim** (ScrollBar.cpp:114–157): press-swap
  sprites, trough tiling at `Frame.x + (frame.w − w − 1)/2` sharing one rect,
  the unsigned-`domy` wrap quirk, the `maxy > upMy + doMy` trough-skip, and the
  slider blit **without** a clip rect; `AxisPosFromValue` uses `round`. The
  `UP_PRESS`/`DOWN_PRESS`/`SLIDER_GRAB`/`SLIDER_HORIZONTAL` #defines
  (ScrollBar.h:22–26) are now exported. Trough-height-without-sprite logs
  (rule 12).
- **DI seams** (rule 11 — GemRB's globals are injected, not invented):
  `services.hasFeature(GREY_DISABLED_CONTROLS)` ↔ `core->HasFeature`
  (Button.cpp:100), `services.getMilliseconds` ↔ `GetGame()->GetGameTime`
  didDraw clock, `services.getButtonFont` injected in `CHUImporter.GetButton`
  (CHUImporter.cpp:250,278). No global singleton.
- **Host**: `gui-window.js` BUTTON branch now paints one `ctrl.drawImage(video)`
  through the engine Video contract — state image, picture stack, label and
  borders all come from `Button::DrawSelf`; the hand-rolled DOM border loop and
  raw label `drawText` for buttons are gone. The portrait damage/status overlay
  stays a marked interim DOM layer until the engine Picture path covers it.
  Window services gained `getMilliseconds` + `hasFeature`.
- **Design law reaffirmed**: no per-window offscreens; controls draw
  **direct to the screen** (GemRB's convert terminus), the canvas is CSS-px
  1:1 with authored CHU coordinates. Next slice (r1019): one shared
  `WindowManager` + `EventMgr` for the HUD panes, then `drawWindows` on the
  world canvas retires their `drawView` mirror.
- Pinned by `gui-button-draw.test.js` (23 tests: all four animation classes,
  10 Button draw laws, label laws, Will/DidDraw, both ScrollBar draw laws);
  law in [specs/gui-controls-draw.md](specs/gui-controls-draw.md).

## 2026-11-23 — Canvas HUD: OptionsWin + PortraitWin engine-drawn (r1019)

- **Engine anchor law ported**: `Window::SetPosition` (Window.cpp:262–280) +
  the `WindowPosition` enum (Window.h:38–44 = `WINDOW_*` of GUIDefines.py:155–160).
  `Hmid` (4|8) and `Vmid` (1|2) are ORed pairs checked **first**: Hmid →
  `screen.w/2 − w/2`, else Right → `screen.w − w`; Vmid → `screen.h/2 − h/2`,
  else Bottom → `screen.h − h`; integer halves (`Math.trunc`). The CHU-authored
  x/y is ignored — `WindowManager::LoadWindow` (WindowManager.cpp:87) always
  follows the load with `SetPosition(pos)`. `WindowManager` gained the
  `screen` Region (seeded from `services.getScreenSize` ↔ cpp:53) + `screenSize()`
  (WindowManager.h:141), re-synced at `drawWindows` top from the live
  `video.screenSize` so anchors track resize. Pinned by
  `gui-window-position.test.js` (5 tests, incl. the odd 1025×769 half law).
- **Host pivot slice**: the DOM mirror of panes 0/1 retires. `openHudCanvas`
  (apps/game/gui-window.js) builds **one** `WindowManager` + `EventMgr` holding
  OptionsWin and PortraitWin exactly like upstream's game stack, anchors them
  `Left|Vmid` (MessageWindow.py:52/54) and `Right|Vmid`
  (PortraitWindow.py:255 — generic; no BG2 override), and draws them per frame
  via `manager.drawWindows(gameVideo)` after `drawWorld()` — the r1017
  screen-absolute convert terminus makes engine screen coords == canvas px ==
  authored CHU px (CSS px canvas, no DPR, GUI never scaled).
  `globalColorCycle.advanceTime(Date.now())` runs before the draw so button
  pulse borders animate (GUIAnimation.cpp:14–95).
- **Input law**: the canvas HUD gets first refusal through
  `events.dispatchEvent` exactly like upstream EventMgr::DispatchEvent
  (EventMgr.cpp:411–447); a consumed dispatch (true) skips the world
  `GameControl` handlers (WindowManager.cpp:160–258). A press has exactly one
  owner: `WindowManager.trackingWin` decides who receives move/up events,
  HUD-first even while the world considers input blocked (cutscene hover, or
  an OptionsWin button that just opened a DOM top window).
  **Deviation**: middle-button presses stay with host pan (the HUD only takes
  ACTION/MENU) — upstream lets a window take every press, but the host's
  camera seam needs middle-drag. Keyboard stays on `gc.*` for now (EventMgr
  key routing is a later slice). Wheel dispatches `EventType.MouseWheel`
  (SDL convention, SDL20Video.cpp:919–938) so HUD scrollbars/textareas scroll
  and unconsumed events keep zooming the world.
- **Interims (all marked in code)**: the portrait overlay (dead tint, red HP
  flash, status-icon rows — PortraitWindow.py:27–48, 239–250) is painted by
  the host between the world draw and `drawWindows` until the engine owns it;
  the bottom panel (panes 12+3) and all top windows/dialogs stay on the DOM
  mirror path (`renderGuiWindow`) — a two-manager interim by design, retired
  window-by-window. Canvas resize re-anchors the two panes (`hudCanvas.resize()`
  from the viewport ResizeObserver) — the upstream effect of a video-mode
  window reload; the WindowManager.cpp:66 TODO confirms upstream does nothing
  smarter live.

## 2026-11-23 — Tooltip / hover port (r1020)

- **Tooltip.cpp ported whole** (`core/GUI/Tooltip.js`, previously an 8-line stub):
  `TooltipBackground` — ctor requires the center paper and _both or neither_
  curl sprites (upstream asserts the pairing and would deref null at Draw;
  the port throws with a message, rule 12); `Reset` seeds `animationPos` from
  `left.w + right.w` when animated, else the 9999 sentinel; `MaxTextSize` =
  `(bg.w − margin*2, bg.h)`; `Draw` expands the text rect by the margin,
  centers the unroll (`dp.x = rgn.x + rgn.w/2 − animationPos/2`, truncating),
  builds `bgclip = (dp.x + left.w, dp.y − bg.Frame.y, animationPos+1 − left.w −
right.w, bg.h)`, blits paper + curls, **clips the text via SetScreenClip**,
  then advances/clamps. `Tooltip` — `SetText` sizes with `forceBreak` against
  `MaxTextSize`, resets the paper, `Draw` centers at the cursor, forces the
  print rect height to `MaxTextSize().h`, re-centers vertically and prints
  `CENTER|MIDDLE`.
- **Dig-once finding, pinned**: upstream does **not** clamp a step overshoot in
  the advancing draw — `if (animationPos < maxw) animationPos += speed; else
animationPos = maxw;` (Tooltip.cpp:74–79). A large speed leaves `> maxw`
  until the _next_ draw clamps it. The test pins both halves.
- **WindowManager tooltip lifecycle** (WindowManager.cpp:420–585): static
  `ToolTipDelay = 500` / `TooltipTime`, `ToolTipData {tt, time, tooltipSound,
reset}`, `CursorFeedback` (MOUSE_ALL/NO_CURSOR/NO_TOOLTIPS/NONE). Mouse/touch
  events restart `TooltipTime` and re-evaluate `hoverWin` (MouseLeave when the
  pointer leaves it, :445–449); TAB subtracts the delay (:450–453); a consumed
  screen target becomes `hoverWin` and a press `trackingWin` (:458–467).
  `DrawMouse`/`DrawTooltip`: suppress on NO_TOOLTIPS, nudge the clock while a
  press is held, apply the delay **only while the current text is empty**
  (flicker law), `reset → SetText`, clamp with `halfW = w/2+16`, `halfH =
h/2+11` keeping the upstream quirk that y's _lower_ bound also uses halfW
  (:580), then draw. `DrawWindows` ends with `SetScreenClip(null)` (:727 —
  null = full screen in `Video::SetScreenClip`).
- **Hover plumbing**: `View` gains `tooltip`/`SetTooltip` (TrimString)/
  `TooltipText` and MouseEnter/Leave hooks; `Window` tracks `hoverView` in
  DispatchMouseMotion (leave/enter around the move), delegates `TooltipText`
  to it, and hands the hover to the former parent when a removed subtree owned
  it (:104–108); `Control` fires HoverBegin/HoverEnd and exposes SetFocus/
  IsFocused; `Button` gets OnMouseOver (LOCKED swallows the over), OnMouseEnter
  (press when focused with the button held, pulse a bordered button) and
  OnMouseLeave (unpress, stop the pulse).
- **ControlAction renumbering (faithfulness fix)**: the enum now uses the
  `GUIDefines.py IE_ACT_*` numbers the GUI scripts pass (Click 0, Drag 1,
  Hover 2, HoverBegin 3, HoverEnd 4, ValueChange 5, DragDrop* 6–8,
  CustomAction/EndReached 9) instead of the earlier local numbering; two unit
  tests that hard-coded `1` (old ValueChange) were re-pointed at the constant.
- **StrRef fix**: `SetActionIcon` (GUIScript.cpp:10462–10560) was setting the
  raw tooltip **StrRef number** as button text; it now resolves through the
  `guiScript.getString` boot seam (SetViewTooltipFromRef, cpp:1399–1405) and
  logs a script error when the seam is absent.
- **Deviations (marked)**: the cursor sprite is host-drawn (the engine's
  DrawMouse tooltip half only); the PST `ONSCREEN_TEXT` overhead branch is
  inert until GameControl exposes `IsOverLastActor`; tooltip audio is an
  optional `playTooltipSound`/`stopTooltipSound` service until the sound
  slicer lands; a curl-less background draws the center paper with a DEBUG log
  where upstream dereferences `leftbg`.
- **Host wiring**: `boot.js` builds the Tooltip from `TooltipBack`/`TooltipFont`
  assets + `TooltipSpeed`/`TooltipMargin` ini keys (defaults 0/10) behind
  `services.createTooltip`; `apps/game` passes that seam and dispatches an
  off-canvas MouseMove on `pointerleave` so the tooltip hover clears.
- Pinned by `gui-tooltip.test.js` (20 tests), green with the full suite
  (2827 pass / 0 fail).

## 2026-11-23 — SetTooltip StrRef law across the GUI scripts (r1020b)

The r1020 tooltip port exposed a systematic unfaithfulness in the Python-script
ports: our `Button.SetTooltip(x)` callers passed the **StrRef integer** straight
into `View::SetTooltip`, which stores text — so tooltips rendered as `16307`
instead of the localized string. GemRB never sees the integer there: the
Python binding `GemRB_View_SetTooltip` (`plugins/GUIScript/GUIScript.cpp:1431–1447`)
converts an integer argument through `Interface::GetString`
(`SetViewTooltipFromRef`, cpp:1399–1405) and passes only resulting text to
`View::SetTooltip` (`core/GUI/View.cpp:658–661`, which also `TrimString`s).

- **Single seam**: `setViewTooltip(gs, view, value)` in
  `plugins/GUIScript/GUIScript.js` mirrors that binding law — number → StrRef
  via `gs.getString`, anything else → literal text (nullish → `""`). No GUI
  script resolves StrRefs itself any more.
- **Routed call sites**: `MenuWindow.js` option tips (`MenuWindow.py:71`,
  `OptionTip` StrRefs), `PortraitWindow.js` AI toggle (15917/15918) and
  select-all (10485) (`PortraitWindow.py:271,281,300,305`),
  `GUIINV.js` HP labels (17184/17378) (`InventoryCommon.py:828,840`),
  `ActionsWindow.js` action (4935), spell (`spell.name` StrRef) and equipment
  (`item.Tooltip` StrRef) tips (the local helper was deleted in favour of the
  shared seam), `InventoryCommon.js` empty-slot map (12013/12011, `:1093–1120`)
  and `SlotType.Tip` (`:1123`), and `GUISTORE.js` service tips
  (`storetips`, `GUISTORE.py:71`). `setActionIcon`/`setSpellIcon` already used
  the same resolution.
- **Tests re-pointed**: `gui-hud`/`gui-spellbar` compared raw StrRefs; they now
  compare against `eng.getString(n)` — and `.trim()` where the data string has
  trailing whitespace, because upstream `SetTooltip` trims.
- Also fixed two lint errors the r1020 files carried (`noParameterAssign` in
  Tooltip.js, unreachable `return` in Window.js `DispatchMouseEvent`).
- Gate: unit 2827/0 fail, data run 2996 pass / 39 skip / 0 fail, lint+format
  and web bundle green.

## 2026-11-23 — Progressbar control + faithful Control value default (r1021)

The Progressbar was the last CHU control type still stubbed (`kind: seam`,
`not-started`); GUIMA/GUIWL and the charge bars in stores/spellbooks need it.

- **Progressbar.cpp ported** (`core/GUI/Progressbar.js`): `isOpaque`,
  `setImages`/`setAnimation`/`setSliderPos`, and the two `DrawSelf` laws
  (Progressbar.cpp:36–100). _Linear_ (PST/IWD, `!KnobStepsCount`): the fill MOS
  is clipped to `Count = (Value * w) / 100` computed in `ieDword` (C++ unsigned
  wrap kept via `>>> 0`) at `Frame + KnobPos`, the cap MOS blits at
  `Frame + CapPos` with `p.x += Count - cap.Frame.w`. _Animated_ (BG2):
  `Count = Value * KnobStepsCount / 100` indexes one BAM cycle frame blitted at
  `Point()` — an upstream quirk we keep verbatim (:62), the frame carries its
  own offsets — and the end stage (`Value >= 100` with a knob count) blits
  `BackGround2` at the frame origin. Missing sprites log a WARN instead of
  drawing (rule 12).
- **EndReached hook**: `Action::EndReached = ACTION_CUSTOM(0)` maps to
  `ControlAction.EndReached`; it fires from `UpdateState(sum)` when `Value`
  reaches 100 (Progressbar.cpp:100–106) — the virtual hook the GUI dictionary
  calls once var binding lands (`Control.h:135`, still pending).
- **Control value default made faithful**: `Control.h:218` initializes
  `Value = INVALID_VALUE (-1)`; our port started at 0. `SetValueRange`
  (Control.cpp:134–141) only re-clamps when the value is set, so an untouched
  control stays `0xffffffff` (exported as `INVALID_VALUE`). Consequence in the
  script ports: `GUISTORE.SetupScrollBar`'s `SetVarAssoc(var, GetVar(var) or 0,
0, count)` (`GUISTORE.py:104–105`) is what seeds a store bar to 0 — the JS
  port now calls a local `setupScrollBar()` doing exactly that, closing the
  real-data GUISTORE regression the default exposed.
- **CHUImporter**: `GetProgressbar` (`CHUImporter.cpp:118–166`) parses the
  sequential fields (mosFile/mosFile2/bamFile/knobStepsCount/cycle/knob
  pos/cap pos), `cycle & 0xff` selects the knob cycle, a zero knob count means
  the linear bar (BAM ref reused as the cap MOS, :160), and a missing knob BAM
  logs `"Couldn't create animationfactory for knob: {}"` before leaving the
  animation null.
- Pinned by `gui-progressbar.test.js` (linear base/cap/overflow, animated
  frames + end stage, EndReached through `updateState`, synthetic CHU parse +
  window build in both linear and animated shape) and the updated
  `gui-controls`/`gui-control-window` INVALID_VALUE assertions.
- Gate: unit 2831 pass / 0 fail (3039 total, 208 skipped), data run 3000
  pass / 39 skip / 0 fail.

## 2026-11-23 — Window back buffers + EventMgr tap law: HUD composites above the world (r1022)

Supersedes the two r1019 interims "screen-absolute convert terminus" and
"HUD-first Actions only; keyboard stays on gc.*", and the r1017 direct-to-screen
terminus. Every GUI window now owns its upstream raster and the input pipeline
is the single EventMgr law.

- **Window back buffer** (`core/GUI/Window.js`): `recreateBuffer` (Window.cpp:130–148)
  allocates the frame-sized buffer lazily on the first `willDraw` (the port seam —
  upstream uses the global VideoDriver in the ctor); format follows `AlphaChannel`
  (DISPLAY vs DISPLAY_ALPHA) and `flagsChanged` recreates on a format switch.
  `willDraw` (Window.cpp:170–179) sets the buffer origin to `frame.origin` and
  pushes it, so views draw **window-local**; `DrawWithoutComposition`
  (Window.cpp:150–156) draws + pops and returns the buffer for the manager's
  explicit modal composite; `drawAfterSubviews` darkens a disabled window
  buffer-locally (Window.cpp:158–168, HALFTRANS|BLENDED).
- **Convert terminus** (`View.cpp:310–356`): `convertPointToWindow/FromWindow`
  return `p` unchanged when `superView` is null — a parentless view is its own
  root, so coordinates stay window-local; the window's screen origin rides on its
  back buffer at composition. `gui-control-window` expectations moved from
  screen-absolute `(35,15)/(107,25)` to window-local `(0,−10)/(72,0)`.
- **WindowManager::DrawWindows** (WindowManager.cpp:624–731): HUDBuf (DISPLAY,
  screen-sized) is **cleared but not pushed** until the end; the game window
  (absent in the HUD stack) draws + fades else draws transparent; windows draw
  back-to-front (modal deferred, occlusion vs the front window only); HUDBuf is
  pushed last; a modal's `Gray` shadow is a HALFTRANS black rect + the modal
  buffer via `BlitVideoBuffer(Point(), BLENDED)`; `SetScreenClip(null)` closes.
  `video.swapBuffers()` then clears and composites the pushed buffers in order,
  so the push order IS the z-order: world → window buffers → HUDBuf
  (SDL20Video.cpp:293–313).
- **EventMgr taps** (`core/GUI/EventMgr.js`, EventMgr.cpp:175–334): touch filter →
  key repeat (DPDelay) → **hotkeys are the only consumers** (`return true`) →
  update mousePos → the WindowManager tap runs first (registered in its ctor,
  WindowManager.cpp:47) → the remaining taps in registration order
  (EventMgr.cpp:317–330) get every event and their return value is ignored.
  `dispatchEvent` returns the _WindowManager's_ handled flag only (port addition:
  the host uses it to decide whether the world sees the event).
- **GameControl taps** (GameControl.cpp:116–118): `openHudCanvas` registers
  `OnGlobalMouseMove` (MouseMoveMask; edge scroll, GameControl.cpp:1667–1714)
  and `DispatchEvent` (KeyDownMask; TAB → DisplayHeadHPNames, ESCAPE →
  ResetActionBar + EF_RESETTARGET, GameControl.cpp:687–701) on the HUD EventMgr.
  Both observe even when a window consumed the event — TAB must show names while
  typing too.
- **Host routing** (`apps/game/main.js`): every DOM mousedown/move/up/wheel and
  keydown/keyup is converted once and dispatched through
  `hudCanvas.events.dispatchEvent`. Only an **unconsumed** event reaches the
  world handlers (`gc.onMouseDown/Drag/Up/Over/onKeyPress/onKeyRelease`,
  `onMouseWheelScroll`) — the host stand-in for the game window's View chain,
  which is not a CHU window yet. The host's middle/right drag preference and
  the DOM-button shortcuts sit on top of that law; they no longer bypass the
  manager. `MouseUp` keeps upstream's unconsumed final-release flag
  (WindowManager.cpp:409–417).
- **Render pipeline** (`drawWorld`): the world raster (map + labels + shade +
  fade + selection rect) is composited into a screen-sized `sceneBuf`, which is
  pushed before `manager.drawWindows(gameVideo)`; `swapBuffers` composites
  world → window buffers → HUDBuf. Live-verified on AR0601: worldBuf 234k lit
  pixels, sceneBuf 555k, menu/party pane pixels above the world; a HUD press
  sets `trackingWin` (handled=true) and TAB reaches the GameControl tap.
- Gate: unit 2831 pass / 0 fail (3039 total, 208 skipped), data run 3000
  pass / 39 skip / 0 fail.

## 2026-11-23 — Bottom HUD retires the DOM mirror: MessageWindow/ActionsWindow/dialog button are engine windows (r1023)

- **MessageWindow.py:22–49 ported into the host stack** (`apps/game/gui-window.js`):
  window 12 loads `WINDOW_BOTTOM|WINDOW_HCENTER`, window 3 likewise, both get
  `WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS` (:27, :43), and
  `MessageWindow.SetPos(x, y − ActionsWin.height)` (:49) lifts the pane over the
  bar. OptionsWin (0) and PortraitWin (1) take the same flag pair
  (MessageWindow.py:55, PortraitWindow.py:263). Everything is **one**
  `WindowManager` stack, so clicks, wheel and hover route through the ported
  chain; the DOM rail/party/dock/#combatlog mocks are hidden by `has-chu-hud`
  and the dialog panel stays on its `display:none` fallback.
- **Window::IsReceivingEvents override** (Window.cpp:257–260): a window answers
  `!IsDisabled()` regardless of `IgnoreEvents` — the flag only keeps it out of
  `GetFocusWindow` (WindowManager.cpp:341's raw-flags loop, now ported verbatim;
  the previous `find(isReceivingEvents)` approximated it) while its controls
  still receive mouse events (`NextEventWindow` only asks `IsVisible`) and
  `View::HandleEvent`'s superview recursion resolves through the override.
  `DispatchMouseDown` (Window.cpp:392–394) now skips `Focus()` for event-ignoring
  windows — the r1019 host-side order guard moves into the engine law.
- **Dialog continue/end button** (GUIWORLD.py:25–47): `openDialogButton()` loads
  window 9, sets `IE_GUI_VIEW_IGNORE_EVENTS` (:27), anchors it at the message
  pane's bottom edge (demo builds shift it up by its own height; `GameCheck.IsGemRBDemo`
  is `GameType == "demo"` — the BG2 demo data runs as `bg2`, so offset 0; the
  engine now exposes `gameType` for the check) and re-focuses OPTWIN/PORTWIN
  ("Dialog button shouldnt be in front", :40–47). `nextDialogState` also performs
  `MSGWIN.Focus()` (GUIWORLD.py:79).
- **Dialog text/options draw engine-side**: `SpanSelector` gained the upstream
  mouse law (`TextAtPoint`/`OnMouseOver`/`OnMouseUp`/`OnMouseLeave`,
  TextArea.cpp:159–201); `TextArea.updateStateWithSelection` reports the chosen
  value through the `onSelectOption` seam, which the host projects into
  `DialogChoose` (the CloseContinueWindow write) for the existing dialog pump.
  `apps/game/main.js` no longer mounts the DOM option rows for the HUD; digits
  1–9 go to the selector's `onKeyPress` (TextArea.cpp:92–99).
- Live-verified on AR0602 (demo data): windows 0/1/12/3 at their anchored spots
  with flags 268435462, the action bar and message pane paint (844/286 distinct
  colors sampled), a pane press is consumed while a world press is not,
  `openDialogButton()` anchors 1024×45 at (50,754) with order [1,0,12,3,9].
- Parked: top windows (inventory/records/options/load/save/store) still use the
  DOM mirror (`renderGuiWindow`) — next slices retire them the same way.
- Gate: unit 2834 pass / 0 fail (3042 total, 208 skipped).

## 2026-11-23 — Editable text lands: TextEdit/TextContainer law, IsReceivingEvents chain, TextInput routing (r1024)

- **`TextEdit` is now the faithful control** (`core/GUI/TextEdit.cpp`): the ctor
  builds the container with `MIDDLE|LEFT|SINGLE_LINE`, white/black colors, the
  `TextChanged` callback, `SetMargin(p.y, p.x)`, `Alpha|Numeric` flags and
  `textContainer.SetEventProxy(this)` (:16–33). `SetText` is **silent** —
  clamp to `max`, replace, `CursorEnd` (:91–102); only typed input raises
  `Action::Change`. `OnKeyPress` makes RETURN fire `Action::Done` and otherwise
  forwards to the container, raising `Action::Change` when it consumed a key
  (:52–67). `OnTextInput` enforces the remaining-buffer slice per key class
  (:74–88): a character only breaks the loop when its class flag is off —
  a space is none of alpha/punct/digit, so it passes. `SetBufferLength`
  (:104–113), `SetBackground(ref,type)` / `SetBackground(type)` over the three
  MOS refs, `SetAlignment`, and `DidFocus`/`DidUnFocus` forwarding (TextEdit.h:88–89)
  complete the control. Known doc/code discrepancy: the header comment claims
  `View::IgnoreEvents` is set on the container to interpose keys, but no code
  does it — the port follows the code (the container takes keys and forwards
  through the proxy).
- **`TextContainer` editing** (`core/GUI/TextSystem/TextContainer.cpp`):
  `Editable() = IsReceivingEvents()` (:255); HOME/END/LEFT/RIGHT and
  UP/DOWN (offset recomputed inside the _current_ region, :877) / DELETE /
  BACKSPACE / RETURN→newline (:843–919); `OnTextInput`→`InsertText`
  (:921–925,:971–990); `DeleteText` (:992–1008); `MoveCursorToPoint`
  (:771–814); `DidFocus`/`DidUnFocus` → the Start/StopTextInput seam (:816–826);
  the caret blit runs only when `focused && Editable()` and uses the cursor
  sprite (:708–760), which `CHUImporter::GetTextEdit` supplies as
  `GetFrame(curCycle, curFrame)` (CHUImporter.cpp:205–258). The
  `SetMargin(top,right)` overload sets bottom=top and left=right
  (TextContainer.h:200–204) — needed for a control whose two authored numbers
  are caret offsets, not four margins.
- **`View::IsReceivingEvents`** (View.cpp:153–159) is the full chain: own
  flags (`IgnoreEvents|Invisible|Disabled`) AND every superview;
  `View::TextInput` (View.cpp:702–708) goes to the proxy or `OnTextInput`.
  `Window::DispatchEvent` routes typed text to the focused view _before_ the
  receiving-events gate (Window.cpp:489–491), and `TrySetFocus` fires
  `DidUnFocus`/`DidFocus` around the switch (Window.cpp:293–314).
- **Key codes completed** (EventMgr.h:31–41): DELETE 0x85, RETURN 0x86,
  BACKSPACE 0x87, TAB 0x88, HOME 0x8a, END 0x8b, ESCAPE 0x8c join the arrows.
- **Tests**: `gui-textedit.test.js` pins the whole chain headlessly (max
  clamp + Change counter, Alpha/Numeric filter semantics, key nav/delete,
  UP/DOWN region law, Window TextInput routing + click→caret, caret blit
  conditions, SetText/SetBufferLength clamp, IsReceivingEvents chain incl. the
  Window override). Three older tests used `setText` as a typing shortcut; they
  now type through `textInput` (GUISAVE name, Export Done enable, web-save
  round trip), which is how upstream enables Save (GUISAVE.py:224,
  GUIRECCommon.py:152–159); the CHU limit pin reads `field.max` (the upstream
  `max` field, read at 0x64).
- Gate: unit 2842/3050/208 (data run 3011 pass / 39 skip / 0 fail).

## 2026-11-23 — GUI variable binding: Control dict laws, Button radio/checkbox, Slider state, Window::RedrawControls (r1025)

- **`Control` now owns the dictionary binding** (`core/GUI/Control.cpp`):
  `BindDictVariable(var, val, range)` blanks the old name, applies the range,
  sets the value, then either mirrors it (SET) or adopts the dictionary's
  current value through `UpdateStateForVar` (:179–199); `SetValue` writes the
  bound variable before firing ValueChange (:119–132); `UpdateDictValue`
  combines the current dictionary value with the control's value using
  `GetDictOp` (SET replaces, XOR/OR/AND/NAND combine) and then redraws the
  owning window (:148–177). `GetDictOp` defaults to SET (:247).
- **Dictionary seam:** upstream reaches `core->GetDictionary()`
  (Interface.cpp:2009–2013); the port exposes the same store as
  `setGuiDictionary`/`getGuiDictionary` in `GUIScriptInterface.js`, and
  `bootEngine` installs the very Map it already hands to the dialog pump and
  `eng.dictionary` — so GUI scripts, dialog options and bound controls read one
  store (rule 11: the upstream mechanism, only the singleton's holder differs).
- **`Button`** (Button.cpp): `GetDictOp` is XOR for CHECKBOX (:560–571);
  `UpdateState` selects radios on an exact value match and checkboxes on a bit
  test, refusing to touch disabled buttons (:573–590); `DoToggle` pushes the
  value (:592–595); `SetState(state, setval)` only writes the dictionary when a
  button enters SELECTED (:315–335); `OnMouseUp` toggles on the primary button
  and always for non-check/radio buttons (:501–505).
- **`Slider`** (Slider.cpp): ctor range is `(1, MaxValueRange)` like
  `SetValueRange(1)` (:24); `SetPosition` mirrors `pos * GetValue()` into the
  bound variable (:50); `UpdateState` divides the incoming variable value by
  `GetValue()` and adopts the step when it fits the range (:84–90) — the port
  logs (rule 12) instead of dividing by zero, which is UB upstream.
- **`Window::RedrawControls`** (Window.cpp:284–291): a variable change reads
  the dictionary once and offers it to every control's `UpdateStateForVar`.
- Deviation kept from the Slider port: the `onKeyPress` arrow handling is a
  browser-focus affordance (no upstream keyboard path); `Control::OnMouseDrag`
  is a no-op (`View.h:141` returns `TracksMouseDown()`), so the slider does not
  re-dispatch it.
- **Tests:** `gui-dictvar.test.js` pins the binding lifecycle (SET write,
  range clamp, unbind stops writes), radio state exchange through a real
  `WindowManager`/`Window`, checkbox XOR toggling, `UpdateStateForVar` name
  filtering, and the slider write/divide round trip. Radio and checkbox scripts
  (GUIOPTControls.py:36–56) now have their engine-side law.
- Gate: unit 2848/3056/208.

## 2026-11-23 — Label finishes: alignment metric flags, event immunity, QueryText (r1026)

- **`Label`** (`core/GUI/Label.cpp:18–63`) is now a full mirror:
  - the constructor runs upstream's order — `SetAlignment(CENTER|MIDDLE)`,
    then `SetFlags(IgnoreEvents)`, then `SetText(string)` (:18–23) — so a label
    never receives pointer or key events (`View::isReceivingEvents` false) and
    the initial string goes through the same path as later `SetText` calls;
  - `SetAlignment` derives the two metric bits from the authored frame height:
    `frame.h <= font.LineHeight` ⇒ `IE_FONT_SINGLE_LINE`, otherwise
    `frame.h < LineHeight * 2` ⇒ `IE_FONT_NO_CALC` (:52–58); the no-font case
    also yields SINGLE_LINE, exactly as upstream's `!font ||` guard;
  - both `SetText` and `SetAlignment` run the LOWER_LABEL_TEXT pass only when
    `Alignment == IE_FONT_ALIGN_CENTER` literally — `CENTER|MIDDLE` (the ctor
    default) does not qualify (:39, :61). BG2's `gemrb.ini` sets
    `LowerLabelText = 0`, so the pass is inert on our target, but the law is
    ported and feature-gated through `window.manager.services.hasFeature`;
  - `QueryText` returns the stored string (:65–68) and the header's inline
    `SetFont` is mirrored as an assignment helper.
- CHU loading already matched upstream `GetLabel` (CHUImporter.cpp:291–335):
  string ref → ctor text, `UseColor` from bit 1, forced-opaque fg/bg, right /
  center / left then top / bottom / middle. `SetAlignment` now also supplies
  the SINGLE_LINE/NO_CALC bits that CHU never stores, which is the upstream
  split of authored alignment vs derived metric mode.
- **Tests:** `gui-button-label.test.js` pins the ctor flag and QueryText, the
  three height regimes (≤1 line, <2 lines, ≥2 lines) and the exact-CENTER
  lowercase gate (on, off, and CENTER|MIDDLE bypass).
- Gate: unit 2851/3059/208.

## 2026-11-23 — ScrollView finishes: animated scrolling, draw-time origin swap, drag scrolling (r1027)

- **`ScrollView`** (`core/GUI/ScrollView.cpp:91–402`) now mirrors the rest of the
  upstream law:
  - a value-type `PointAnimation animation` member (ScrollView.h:34); a timed
    `ScrollTo(p, duration)` stores `Clamp(p, max, 0)` immediately, updates the
    bars, then starts `PointAnimation(current, newP, duration)` — `current` is
    the running animation's `Current()` when one is playing, else the content
    origin (:331–352). Duration 0 resets the animation to a default-constructed,
    already-ended instance (the upstream "cancel" idiom). Upstream's global
    clock is injected via `manager.services.getMilliseconds()` (Button r1018);
  - `WillDraw` temporarily sets the content origin to `animation.Next(now)` and
    `DidDraw` restores `animation.end` — both gated on the animation _playing_
    (`static_cast<bool>(animation)`, :219–233), so the ended default animation
    is a no-op;
  - `IsAnimated()` (ScrollView.h:64) → `animation.isPlaying()`. `View` gained the
    `IsAnimated()` virtual (`View.h:154`, returns false) and `NeedsDraw` now
    mirrors View.cpp:92–103: invalid-size or invisible views are culled outright,
    then `dirty || IsAnimated()`. This is the upstream repaint law for Button
    pulse/overlay animations (`Button.cpp:338–353`) and GameControl
    (`GameControl.h:150`) — previously the port only consulted `dirty`;
  - `ToggleScrollbar(sb, visible)` is bar-generic with the `Size savedSBSize`
    pair: hiding zeroes the frame dimension (`views may not overlap`), showing
    restores it from the saved size (:154–176). `FlagsChanged` hides both bars
    on IgnoreEvents (:260–271);
  - `UpdateScrollbars` reads the _content region_ size, sets the bar range only
    while content overflows, hides when events are ignored, and mirrors the
    origin into the value (:178–202); `ContentRegion` reserves a top/bottom
    hscroll and only left/right edge vscrolls (:235–258);
  - `ScrollbarValueChange` moved behind the bar action (hscroll/vertical/unknown
    log, :204–217); `ScrollDelta(p, duration)` forwards to `ScrollTo`;
  - `ContentView::ResizeToSubviews` uses the parent dimensions and skips the
    scrollbar update while an animation runs (:39–68), and the content view
    still scrolls its parent by the resize delta (:15–27);
  - `OnMouseDrag` scrolls by the event delta when the action button is held
    (:392–400). The port reads the live mask from the event (`buttonStates`),
    the same convention Slider already uses, instead of EventMgr's process-wide
    static.
  - `SetHScroll` stays the upstream empty TODO (:148–152); `SetScrollIncrement`
    feeds both bars.
- Deviations (same three as the ScrollView header comment): injected SBGLOB
  template (no global GetControl), injected clock, and the previous-owner
  transfer of a bar between ScrollViews (required by the template injection;
  upstream deletes and re-copies SBGLOB on every SetVScroll).
- **Tests:** `gui-scrollview.test.js` pins the timed animation timeline
  (start frame, half-way lerp, end at exact duration), needsDraw while
  animating, DidDraw restoring the target, the hidden-bar width restore across
  IgnoreEvents, and drag scrolling with/without the action button plus edge
  clamping. `gui-draw.test.js` re-pins the invisible-view case to the faithful
  `NeedsDraw` cull (the old pin asserted the pre-port dirty-only behavior).
- Gate: unit 2854/3062/208; with data 3023/39/0.

## 2026-11-23 — TextArea selection law: OptionContext gating + Action::Select (r1028)

- **`TextArea::UpdateState`** (`core/GUI/TextArea.cpp:539–570`) is now the ported
  selection entry point, exactly as upstream:
  - no selector → `ClearSelectOptions()` (safe state) and return;
  - a value that is not among `values` → `SetValue(INVALID_VALUE)` +
    `selectOptions->MakeSelection(-1)` (no Select action);
  - otherwise the handler runs only when the `OptionContext` (monitor id +
    selected index) changed or the requested index differs from the current
    selection: snapshot the context, `MakeSelection(optIdx)` (recolors the span;
    its own `UpdateStateWithSelection` reenters here and short-circuits on the
    now-current span), `SetValue(values[optIdx])`, then
    `PerformAction(Action::Select)` — `ACTION_CUSTOM(0)` (TextArea.h:220).
    Handlers may reenter; the pre-change context snapshot is what guarantees a
    single fire for click/key paths (the GUIScript direct-`UpdateState` path
    fires twice upstream when MakeSelection switches a span; the port keeps
    that observable quirk).
- **`UpdateStateWithSelection`** (`cpp:573–581`) is now a thin delegate
  (span index → value → `UpdateState`, out-of-range → `INVALID_VALUE`) instead
  of writing the dictionary seam itself. **`SelectAvailableOption`**
  (`cpp:772–776`) exposed (`-1` clears). **`LineCount`** (`cpp:279–287`) added.
- **`SetSelectOptions`** (`cpp:687–714`) computes the margin from the content:
  dialog text (non-empty area) → `Margin(LineHeight, 40, 10)` (or `(10, 20)`
  with a speaker picture); a text-only list → `Margin(0, 3)` and
  `selectIdx = GetValue()`; otherwise the area's text margins. The selector is
  added to the scroll view and `MakeSelection(selectIdx)` runs once, so a
  rebuilt list keeps its value. `dialogBeginNode` now gates the below-text
  origin. **`ClearSelectOptions`** (`cpp:637–650`) also resets
  `optionContext`/`dialogBeginNode`.
- **`SpanSelector`** carries the upstream context-id law (`cpp:65–72`): numbered
  (dialog) selectors get a fresh monitor id per install so a rebuilt dialog
  re-fires Select, list selectors keep `-1`.
- **Host seam drop:** `TextArea.onSelectOption` is removed — the dialog host
  binds `ControlAction.CustomAction` (`apps/game/main.js`,
  `apps/game/gui-window.js` rows only call `makeSelection`), which is the same
  ghost of GUIWORLD's `DialogChoose` write but on the engine's real action path.
- Deviation: the port has no EventMgr tap-monitor registry, so the context id is
  a module counter for numbered selectors (equality-equivalent to the upstream
  ids).
- **Tests:** `gui-spanselector.test.js` pins Action::Select on mouse/key
  selection, the no-double-fire guard (same span / same context), unknown-value
  rejection (+ no Select fire), the bound-variable path recolor, the empty-area
  text margins, and fresh numbered context ids per install.
- Gate: unit 2859/3067/208; with data 3028/39/0.

## 2026-11-23 — Console port + EventMgr mod state + TextEdit max wrap (r1029)

`core/GUI/Console.cpp` + `.h` → `packages/engine/src/core/GUI/Console.js`.

- **Ctor** (`cpp:13–40`): `TextEdit(frame, -1, Point(3,3))`; `-1` as the unsigned
  short ctor parameter reads 65535, so the command line is effectively unlimited
  (`TextEdit.js` now masks `maxLength & 0xffff`). Return → `Action::Done` →
  `Execute(QueryText())`; a linked TextArea gets an `Action::Select` handler:
  `selected = histSize - value` (size_t wrap), ALT (`EventMgr::ModState`) →
  `Execute(c->QueryText())` + `SelectAvailableOption(-1)`, else
  `HistPos = selected; SetText(c->QueryText())`, then `SetFocus()`.
- **UpdateTextArea** (`cpp:47–58`): options are `{ i+1, History.Retrieve(i) }` —
  `Retrieve(0)` is the newest, so the top span is the newest command;
  `SetValue(INVALID_VALUE)` then `SetSelectOptions(options, false)` (no context id).
- **Execute** (`cpp:64–70`): non-empty → `RunFunction("Console","Exec",text)`,
  success = `!ret.IsNull()`; `HistoryAdd()` runs whether or not it succeeded.
- **HistorySetPos/Back/Forward** (`cpp:91–119`): unsigned-wrap then clamp to
  `[0, Size]`; `Size` → clear the line + clear the span selection; otherwise the
  linked area selects span `Size - HistPos - 1` (the non-textarea path uses
  `Retrieve(HistPos)` instead — the two paths disagree upstream, and the port
  keeps both).
- **HistoryAdd** (`cpp:121–129`) records the edit field's text (`QueryText`), not
  the executed argument: the ALT path runs the span text but stores whatever is
  typed. Repeated commands move to the newest slot (CircularBuffer uniqueness).
- **LoadHistory/SaveHistory** (`cpp:132–163`): the file is written descending
  (`Retrieve(size-1)..Retrieve(0)`, i.e. chronologically oldest-first) and read
  back line-by-line through `StringFromUtf8`, restoring the same order.
  SaveHistory is exposed explicitly — JS has no destructor to carry the
  `~Console` call. Path join and the scripting call are ctor services
  (`{ runFunction, gamePath }`), the GameControl precedent; missing seams log
  (rule 12) instead of vanishing.
- **EventMgr mod state** (`EventMgr.cpp:52,141–153,207`): static `modKeys`,
  `ModState(mod)`, `SetModState(mod, set)`; `DispatchEvent` stores `e.mod` for
  every key event. This is what the ALT recall reads.
- **TextArea.QueryText** (`cpp:623–636`): with options installed it returns the
  selected span's text (ERROR log + `""` without a selection); the console
  recall path depends on it.
- Pinned quirk: after a selection is cleared (fresh line / `-1`), re-selecting
  the span index that last fired does not re-fire `Action::Select`
  (`UpdateState`'s OptionContext guard, `TextArea.cpp:561`) — the field is not
  refilled until a different span is selected.
- **Tests:** `gui-console.test.js` pins the unlimited buffer, Return execution
  and history recording, failed/unbound commands still recorded, the full
  Up/Down walk across spans and the fresh line (including the same-span gate),
  move-to-newest dedupe, the 10-entry bound, ALT execution vs plain recall, and
  load/save through the MemoryFilesystem seam.
- Gate: unit 2867/3075/208; with data 3036/3075/39.

## 2026-11-23 — TextArea API completion: ctor body, ClearText, cap font, margins (r1030)

`core/GUI/TextArea.cpp` + `.h` → `packages/engine/src/core/GUI/TextArea.js`.

- **Ctor body** (`cpp:227–235`): after the frame/window setup the ctor is just
  `ClearSelectOptions()` + `ClearText()`, then
  `BindDictVariable("Selected", INVALID_VALUE)` — the selection lives in the GUI
  dictionary under `Selected`.
- **ClearText** (`cpp:245–296`): rebuild the parser/TextContainer (margins,
  colors, callback → `TextChanged` → `Action::ValueChange`), re-seat it in front
  of the scroll view, `UpdateScrollview`, `ScrollTo(0)`. Editable areas make the
  container event-taking and proxy it; read-only areas proxy the scroll view on
  both the container and the area.
- **SetText** (`cpp:298–330`) = ClearText + AppendText + `CursorEnd` when
  Editable. **AppendText** keeps the cap-font first-glyph span (`cpp:470–502`)
  and the AutoScroll-to-bottom only when no select options are installed
  (`cpp:510–524`, 500 ms).
- **ContentHeight/TrimHistory** (`cpp:354–370, 391–445`): height is text +
  options; TrimHistory is a no-op once `dialogBeginNode` is set, otherwise it
  scrolls and drops the top band. **MarkDialogStart** stores the container
  height as the dialog scroll target.
- **SetFont(font, which)** (`cpp:717–746`): non-zero `which` swaps the cap font;
  the parser attributes are always reset.
- **DidFocus/DidUnFocus** are gated on Editable (read-only areas never take the
  caret).
- **AddSubviewInFrontOfView(front, back = scrollview)** (`cpp:776`) stacks the
  caller's view right after the scroll view in the area's own subview list.
- **SetSelectable** (`TextArea.h:160`) is declared but never defined in the
  GemRB sources — nothing to port.
- **Tests:** `gui-textarea-api.test.js` pins the ctor clears + `Selected`
  binding, ClearText rebuild (margins/proxy/scroll reset), the Editable caret
  and proxy switch, focus gating, cap-font initials spans,
  ContentHeight/TrimHistory dialog guard, margins/dialog start/SetFont, the
  AddSubviewInFrontOfView stacking order, and the selection mirroring into the
  dictionary.
- Gate: unit 2876/3084/208; with data 3045/3084/39.

## 2026-11-23 — Control scripting ids: composite key + RegisterScriptableControl (r1031)

`core/GUI/GUIScriptInterface.cpp` control half + CHUImporter wiring.

- **ModifiedCtrlIdForWin** (`cpp:10–19`): a control aliased on a window is keyed
  by the window id in the upper 32 bits, the plain control id in the low 32, and
  the MSB set (so control 0 on window 0 stays distinct from a raw view id 0).
  ScriptingId is `uint64_t` (`ScriptEngine.h:20`), so the port composes the key
  with BigInt; windowless controls keep their plain numeric key in the global
  `Control` group.
- **GetControlRef/GetControl** (`cpp:21–42`): resolve through the window's own
  scripting group (the window's first alias) when a window is given, else the
  global `Control` group.
- **RegisterScriptableControl** (`cpp:59–79`): alias under the window pack with
  the composite key; `ControlID` is then set from the low 32 bits
  (`(ieDword) id`, `cpp:72`) so GUIScript-visible ids stay the authored ones.
  With `existing`, the alias is replaced in place — and, as upstream
  (`View.cpp:894–912`), only when the old ref belongs to the same view.
- **CHUImporter wiring** (`CHUImporter.cpp:372,466`): every instantiated control
  is registered after window attachment and linking; a text-area-linked
  scrollbar is registered too (upstream's "we still allow GUIScripts to get
  ahold of it") and resolves under the window pack because `SetScrollbar` has
  already parented it into the scroll view. Synthetic CHU control literals
  without an id default to 0 at this boundary.
- **Tests:** `gui-scripting-controls.test.js` pins the key composition (upper
  window bits, MSB flag, 32-bit truncation), pack registration and lookup,
  per-window independence for the same control id, duplicate refusal, in-place
  replacement (including the wrong-owner refusal), the global windowless group,
  and the CHUImporter integration incl. the linked scrollbar.
- Gate: unit 2883/3091/208; with data 3052/3091/39.

## 2026-11-23 — Control action keys + held-button repeat timer (r1032)

`core/GUI/Control.cpp` action half, its `core->SetTimer` seam, and the CHU
mouse-dispatch law.

- **ControlActionKey** (`Control.h:170–182`, `Control.cpp:34–39`): handlers are
  keyed by the packed 32-bit `type | mod<<8 | button<<16 | count<<24`, and
  `PerformAction()` defaults to `ACTION_DEFAULT` = `(Click, 0, GEM_MB_ACTION, 1)`
  (`Control.h:47`). The JS port keeps its plain selectors working by
  normalizing them in `toActionKey`: a bare `ControlAction.Click` is the
  GUIClasses `OnPress` sugar (`GUIClasses.py:269`), so it registers
  `ACTION_DEFAULT`; the JS-only `RightClick`/`ShiftClick`/`ControlClick`/
  `DoubleClick` strings register exactly the packed keys of `OnRightPress`/
  `OnShiftPress`/`OnDoublePress` (`GUIClasses.py:272–282`); every other bare
  `Action` enum is the zero-modifier key and anything above one byte is already
  packed.
- **Dispatch** (`cpp:270–294`): `OnMouseUp` builds `(Click, mod, button,
repeats)` from the event, performs it, and clears the action timer; a
  multiple-click without its own handler re-dispatches with `repeats = 1`
  (there is never a triple+ handler). `OnMouseDown` starts the repeat timer only
  for a control with `repeatDelay` set and a handler for the held key.
- **Repeat timer** (`cpp:215–232`, `:98–103`, `:52–55`): `StartActionTimer`
  always starts at `ActionRepeatDelay` = 250 ms (`cpp:24`), then the handler
  retimes the timer to the control's own `SetActionInterval` delay and re-applies
  the dict-bound value before the stored action fires; `FlagsChanged` drops the
  timer when the control is disabled. `SetActionInterval` shifts a live timer's
  fire date like `Timer::SetInterval`.
- **Timer seam**: `Interface::SetTimer` + the MainLoop timer deque
  (`Interface.cpp:1030–1039` sweep, `:4232–4236` SetTimer) are ported in
  `core/Interface.js` (`setTimer`/`updateTimers`) and driven from
  `boot.js updateGameLoop` before `HandleEvents`, so held buttons repeat on the
  real host.
- **Touch/key**: `OnTouchDown/Up` (500 ms long-press timer → the
  `GEM_MB_MENU` click, `cpp:306–347`) and `OnKeyPress` RETURN → `PerformAction()`
  (`cpp:326–333`). Deviation: the short-tap `View::OnTouchDown/Up` forwarding is
  omitted — the port has no base touch dispatch yet.
- Known gap: `DragOperation`/`AcceptsDragOperation`/`DragCursor` (the drag-op
  slice) remain unported; `Control.cpp` ledger stays `partial`.
- **Tests:** `gui-control-actions.test.js` pins the packing law, selector
  normalization, the release dispatch matrix (right/middle/modifiers/double and
  the single-click fallback), the repeat timer (initial 250 ms, switch to the
  control interval, release fire + clear, live retime), disable-clears-timer,
  RETURN, and the touch long-press menu click.
- Gate: unit 2891/3099/208; with data 3060/3099/39; biome clean; build:web OK.

## 2026-11-23 — EventMgr dispatch re-port: upstream event numbering + input statics (r1033)

The EventMgr had drifted from `core/GUI/EventMgr.cpp` in ways that blocked the
faithful WindowManager dispatch (`WindowManager.cpp:399–474` gates on
`EventMgr::MouseDown()`/`FingerDown()`), so it was re-ported in place:

- **EventType numbering** now matches upstream `EventMgr.h:153–179`
  (`MouseMove=0 … RedrawRequest=13`); `MouseWheel` was renamed `MouseScroll`
  everywhere (Window, hosts, tests). All masks (`AllMouseMask`, `AllKeyMask`,
  `AllTouchMask`, controller masks) and `eventMaskFromType` are exported.
- **Input statics** (`EventMgr.cpp:51–54`, `:155–168`): the port keeps the
  upstream class statics at module scope — `mouseButtonFlags` (set to
  `e.buttonStates` for every screen event, `cpp:279–282`), the `fingerStates`
  map (down adds, up removes, gesture replaces, `cpp:283–305`) — exported as
  `mouseButtonState`/`mouseDown`/`fingerDown` so the WindowManager queries them
  without an instance, exactly like upstream.
- **Shared press-repeat counter** (`EventMgr.cpp:243–265`): presses of the same
  button within `DCDelay` (250 ms, `cpp:47`) and `MouseClickRadius` (5 px,
  `EventMgr.h:249`) increment `repeats`; the same count rides the release
  event. Presses call the `captureMouse`/`stopTextInput` seams; a release with
  `buttonStates == 0` frees the capture.
- **Hotkeys** (`cpp:328–354`): keys below `0x20` are refused (returns `false`);
  a hotkey callback that returns true consumes the event, everything else
  reaches the WindowManager tap first and the remaining monitors after
  (`cpp:317–330`).
- **WindowManager::DispatchEvent** (`WindowManager.cpp:399–474`) is now the
  upstream algorithm: gated on `!MouseDown() && !FingerDown() && !controller`;
  an unmatched `MouseUp`/`TouchUp` without `trackingWin` returns `false`; the
  tracking window gets every event while a button is down (no position
  requirement); a controller-button release goes to the tracking window and
  clears it; `TouchGesture` does not clear tracking; `windows.empty()` returns
  `false`; mouse events restart the tooltip clock and refresh `hoverWin`;
  TAB skips the tooltip delay; a press makes the target both hover and tracking;
  ESC closes a Disabled-but-not-Ignoring window.
- **Test-harness consequence:** tests that dispatched straight to the
  `WindowManager` bypassed these statics, so input now flows through an
  `EventMgr` wrapping the manager (the host already does this). `gui-options`
  was updated accordingly.
- **Tests:** `gui-eventmgr.test.js` gained pins for the key<0x20 refusal, the
  press-repeat counter (same button + radius + DCDelay, count riding the
  release), the MouseDown/FingerDown statics, touch gesture finger bookkeeping,
  the captureMouse/stopTextInput seams, and the ModState update from key events.

## 2026-11-23 — EventMgr creation surface: event helpers, converters, controller statics (r1034)

Completing the `EventMgr.h` mirror started in r1033:

- **Event creation statics** (`EventMgr.cpp:380–530`) are now ported wholesale:
  `createMouseMotionEvent` (buttonStates from the live statics, `delta =
MousePos() − pos`, `isScreen`), `createMouseBtnEvent` (inherits the motion
  event, sets/clears its bit in `buttonStates`; a missing button logs —
  upstream asserts), `createMouseWheelEvent` (motion at `MousePos()` then the
  given delta), `createKeyEvent` (printables below `GEM_LEFT` get a `character`,
  SHIFT uppercases it via `towupper`), `createTouchEvent` (`FINGER_MAX` 5 —
  larger arrives logged-refused; position = finger average, delta = largest
  |component|), `createTouchGesture`, `createTextEvent`,
  `createControllerAxisEvent`, `createControllerButtonEvent`,
  `createRedrawRequestEvent`. Every helper stamps `mod` and `isScreen` exactly
  like the C++ zero-initialised `Event`.
- **Converters** (`EventMgr.cpp:66–148`): `mouseEventFromTouch`,
  `mouseEventFromController` (A→ACTION, B→MENU, LEFTSTICK→MIDDLE; odd axis =
  X delta) and `keyEventFromController` (DPad-only) are exported for the View
  controller slice.
- **Input statics completed**: static `mousePos` with `MousePos()`,
  `FingerState(id)`, `NumFingersDown()`, `controllerButtonStates` with
  `ControllerButtonState(btn)` — plus `InputAxis`, `ControllerButton`,
  `FINGER_MAX`, `gemFunctionX`, `GEM_KEY.ALT/PGUP/PGDOWN/GRAB` and
  `MOUSE_DRAG_RADIUS` from the header.
- **Controller dispatch branch** (`EventMgr.cpp:215–241`): controller-button
  events store `controllerButtonStates`, mirror A/B/LEFTSTICK into the mouse
  button flags (stick motion then carries correct drag states) and count
  double-presses within `DCDelay`, the count riding the release like the mouse
  counter.
- **Screen gate**: the press-repeat counter and the mouse/touch bookkeeping now
  live behind the upstream `isScreen` branch; hosts build mouse events directly,
  so a missing `isScreen` counts as screen (only the helpers and the
  keyboard/text/redraw events stamp `false`). Consequence pinned in tests: key
  events no longer stop text input — only non-screen events do
  (`EventMgr.cpp:307–310`).
- **Quirk preserved**: controller button A is enum 0, so upstream's
  `buttonStates |= btn` can never record it; `e.button` is the only signal for
  A. The port keeps that bitmask behaviour verbatim and the test pins it.
- Not yet wired: the View-side controller consumption (`View.cpp`
  OnControllerButtonDown/Up → these converters), and no host emits controller
  events yet; the helpers exist so that slice can land without revisiting
  EventMgr.
- **Tests:** `gui-eventmgr.test.js` gained pins for every helper's fields, the
  touch averaging/limits, the converters, the controller mirror into the mouse
  flags and its double-press counter, and the keys-vs-redraw text-input law.

## 2026-11-23 — View::Draw dirty-invalidation law: a repaint re-invalidates subviews (r1035)

The r1016 draw-chain port replaced upstream's dirty-rect list with a boolean
`dirty` flag and declared `InvalidateSubviews` / `InvalidateDirtySubviewRegions`
inert. That deviation was observable: the left/right HUD panels (menu window 0,
portrait window 1) painted their buttons in the first window repaint and lost
them on any later window-level repaint — the window background was redrawn while
its controls, already clean, skipped `DrawSelf`, leaving holes where the button
art should be ("buttons appear only after being clicked").

Ported the upstream law verbatim (`core/GUI/View.cpp:79–134,162–185,250–262`):

- `MarkDirty(region)` accepts the upstream region parameter (still unused — the
  boolean flag stands in for the rect list).
- `DirtySuperViewRegions()`: an opaque or invisible view reports nothing (it
  covers its superview); a dirty/animated view reports its whole frame; otherwise
  the subviews' regions bubble up converted to superview coordinates and clipped
  to the frame.
- `InvalidateDirtySubviewRegions()`: called at the top of `Draw`; any subview
  reporting a dirty superview region marks the parent dirty, so a dirty control
  always gets its background repainted under it.
- `InvalidateSubviews(rgn)`: called when `needsDraw` before drawing the
  background; marks every intersecting subview (and its subtree) dirty, so the
  children are always redrawn on top of a fresh parent background.

Consequences, all faithful to upstream: a clean control can no longer be erased
by a parent repaint; a window repaint re-draws all of its controls; and an
animated control makes its window repaint every frame (upstream's boolean
invalidation collapses any dirty region to the whole view). Pinned headlessly in
`gui-draw.test.js` (both directions of the law) and verified live on AR0601:
all 14 menu and 11 portrait-panel control regions keep their button art across
window repaints at 60 fps.

## 2026-11-23 — View.cpp surface completion: window binding, screen regions, cursor, wheel entry (r1036)

Finished the remaining `View.cpp` methods; the ported View surface now covers
every upstream method except the debug-only GameControl helpers.

- **Window binding** (`View.cpp:475–489,555–563`): `AddedToView` re-binds the
  whole subtree to the parent's window (the parent itself when it is a window
  root) and `RemovedFromView` clears only the removed view — descendants keep
  the stale window pointer until re-added, which is the upstream behaviour
  (`gui-control-window.test.js` now pins that quirk instead of the old
  recursive clearing). `GetWindow()` walks the superview chain.
- **Region conversions** (`View.cpp:382–390`): `ConvertRegionToScreen` /
  `ConvertRegionFromScreen` alongside the existing window-space pair.
- **Proxy accessor** (`View.cpp:62–65`): `GetEventProxy`; the chain still
  resolves at set time, so a proxy set before its own proxy keeps the old link
  (pinned).
- **Cursor overrides** (`View.h:216–217`, `View.cpp:57–60`, `Window.cpp:231–253`):
  `SetCursor`/`Cursor` plus the Window override (dragged item cursor → window
  override → hovered view override) and `IsDisabledCursor`. The base
  `IsDisabledCursor` stays false: it reports the disabled state only in the
  debug VIEWS mode, which the port does not have. The C++ `cursor` member is
  ported as `cursorSprite` — a JS field named `cursor` would shadow the
  `Cursor()` accessor ported as `cursor()`.
- **Wheel entry** (`View.cpp:749–770`): the wheel-scaling law now lives on View
  as upstream — step receivers divide the platform's speed-scaled clicks back
  into steps (partial clicks still move one, direction preserved), per-pixel
  receivers get the raw delta, the proxy is consulted before the view's own
  handler, and unhandled deltas bubble through `MouseWheelScroll` (re-scaling
  at each step ancestor, as upstream). The private `Window.#mouseWheelScroll`
  fold is deleted; `Window` dispatch calls the inherited method.
- **Tests:** `gui-view.test.js` pins window rebinding, screen conversions, the
  proxy chain, both wheel paths (raw vs step, bubble, proxy) and the cursor
  precedence.

## 2026-11-24 — Authored menu/portrait/clock panes bound to the CHU HUD; keymap and RestParty/DisplayString law (r1037)

The left (OptionsWin, window 0) and right (PortraitWin, window 1) BG2 gameplay
panes now run the authored GUIScript laws against the engine's window stack
instead of host ad-hoc handlers. Both are pinned on the classic demo and the EE
installation (`gui-hud.test.js`).

- **MenuWindow** (`GUIScripts/MenuWindow.py:65–79,81–229,232–254,256–275,277–305,307–333`):
  `InitOptionButton` sets the tooltip, binds the keymap row name via
  `Button.SetHotKey(Index, True)` and the `OPT_BTN` var; normal games set no
  CHECKBOX directive — the pressed state is the refresh loop's (the test pins
  tooltip + OPT_BTN + keymap-routed click instead). `AIPress` toggles
  `GS_PARTYAI` through `GameSetScreenFlags` (XOR), sets the `AI` var and the
  `15917/15918` tooltips; `OnLockViewPress` rides the `SF_*` view flags (0/1 per
  `GUIDefines.py:188–189`); `RestPress` closes the top window, waits two
  `SetTimedEvent` frames for RunRestScripts, then `RestParty(15, dream, 1)` and
  shows a refusal with `DisplayString(ErrorMsg, ColorRed)`.
- **Clock** (`GUIScripts/Clock.py:10–52`): new `Clock.js` — `CGEAR` ring drawn as
  a game-clock animation, the BG2 `CPEN` hand as a same-frame sub-button, and the
  `CDIAL` frame `(hour+12)%24` with tooltip `16041` refreshed each game hour.
- **PortraitWindow** (`GUIScripts/PortraitWindow.py:83–304,316–397`): the six
  authored slots get the `'1'..'6'` global hotkeys and the `portrait` var (the
  button Value is the party slot); `SetupPortraitButton` sets PICTURE/ALIGN flags,
  LOCKED state, the ANCHOR inset (`7,7` on BG2), click/shift/control pick, the
  right-press `OpenInventoryWindowClick` law (open, selection goes through the
  host's `SELECT_REPLACE`), portrait-to-portrait drag swap, hover locate and the
  per-PC digit hotkey (`'0'` for slot 10). Green/yellow selected/target borders
  are engine `Button` borders; visibility follows the bag-open/dead-in-store
  rules and the status icons pack per 3 (classic) or 4 (EE) columns.
- **Hotkeys** (`core/GUI/Button.cpp:22,39–47,690–724`, `WindowManager.h:76`):
  `Button.SetHotKey`/`UnregisterHotKey`/`HandleHotKey` ported; global bindings
  register on the EventMgr hotkey table, so the portrait digits select PCs from
  anywhere (pinned through a real `EventMgr` dispatch). `WindowManager` gains the
  `setEventMgr` seam because the host owns the EventMgr instance.
- **GUIScript bindings** (`plugins/GUIScript/GUIScript.cpp:2950–3005,3583–3650,
11597–11635,12033–12064`): `GemRB_Button_SetHotKey` row-name form (lookup row,
  repoint OnPress at the keymap function, bind the row key), `Button_SetAnimation`
  (the `A_ANI_GAMEANIM` flag reuses `Animation::Flags::Unused`), `GemRB.RestParty`
  returning `{ Error, ErrorMsg, Cutscene }` with `RestChecks.Area|NoRepeats` on a
  runnable rest, and `GemRB.DisplayString` to the feedback sink.
- **Keymap seam** (`core/KeyMap.cpp:94–128`, `core/GUI/GameControl.cpp:704–809`):
  `GameControl.OnKeyPress` resolves group-0 rows on the default branch (and
  `group<<20` with modifiers) through `KeyMap.ResolveKey → RunFunction`; the host
  maps the ported rows onto `hudServices` (`MenuWindow.AIPress/RestPress`,
  `GUICommonWindows.CloseTopWindow`, the `GUIMA/JRNL/INV/REC/OPT/MG/PR` toggles)
  and boot logs every row with no consumer at WARNING (rule 12).

**Split of the two flag vocabularies** (correction this round): `GS_*` bits are
saved game control status (`Game::SetControlStatus`, `GUIScript.cpp:3136–3143`);
`SF_*` bits are the GameControl's view screen flags (`GUIScript.cpp:3164–3170`).
`SF_CENTERONACTOR/ALWAYSCENTER` are 0/1 (indices), not the old 2/4.

**Host deviations (interim, documented at the seam):** the DOM top windows
(inventory/record/options) are stand-ins queried as truthy `WIN_INV`/`WIN_STORE`/
`WIN_RECORD`; `WINHEAL` and the rest return null, so the store/dead visibility
rule treats them as closed until the authored windows land. Map/journal/spell
rows resolve but `hud.invoke` logs "no host window yet". Edge scrolling is
temporarily off in `apps/game/main.js` with `edgeScrollOffset = -1e7` while the
CHU HUD owns the screen: `OnGlobalMouseMove` insets the mask with
`ExpandAllSides(-offset)` (`GameControl.js:913–942`, `GameControl.cpp:1667–1714`),
so a negative offset grows the mask beyond every position (no scroll), whereas
the earlier positive value shifted it and made the world drift to the top-left
for every mouse position. The engine law itself stays faithful — the positive
offset case is still pinned in `gamecontrol-input.test.js`.

## 2026-11-24 — LoadWindow stack made faithful; GUICommonWindows.py ported (r1039)

The focus/close/top-window machinery the authored HUD scripts share is now the
GemRB law instead of host improvisation.

- **LoadWindow stack** (`core/GUI/GUIFactory.cpp:14–22`, `core/GUI/WindowManager.cpp:87–100`,
  `plugins/CHUImporter/CHUImporter.cpp:377–495`, `plugins/GUIScript/GUIScript.cpp:527–529`):
  `GUIFactory` is a real class again (winPack/winmgr, SetWindowManager, the three
  plugin hooks) and `CHUImporter` extends it — LoadWindowPack reads the CHU through
  the sync `getBytes(IE_CHU_CLASS_ID)` seam (missing pack logged), GetWindow scans
  authored window ids and instantiates them with the manager, GetWindowsCount
  reports the pack size. `WindowManager.loadWindow` loads the pack, reuses an
  existing `(pack, id)` alias, then folds the GUIScript binding's RGBA flag in:
  AlphaChannel OR, SetPosition, FocusWindow.
- **Window close/focus** (`core/GUI/Window.cpp:27–71,212–219,293–314`): Close fires
  the Closed handler only while the window still has a scripting ref; DestroyOnClose
  clears the refs then CloseWindow, otherwise OrderBack + hide; trackingView and
  hoverView drop. FocusLost/FocusGained call the window handlers with `this`;
  HasFocus/Focus sit on the manager's focus target. TrySetFocus now only tells the
  views (DidUnFocus/DidFocus) — the earlier port wrongly fired window-level
  handlers from a control focus change.
- **WindowManager** (`core/GUI/WindowManager.cpp:111–124,132–148,161–181,194–244,252–310`):
  FocusWindow refuses below the topmost modal (`wi === -1 || wi < mi`), raises
  EF_CONTROL when the game window is focused and reports the disabled state;
  OrderRelativeTo resets TooltipTime, recomputes tracking/hover at the pointer and
  hands FocusLost/FocusGained across a front change; CloseWindow queues the window
  in `closedWindows`, plays DS_WINDOW_CLOSE for borderless modals, redraws and
  focuses (manual FocusGained) the revealed front window and hides/disables the
  closed one; MakeWindow runs DestroyClosedWindows; PresentModalWindow plays
  DS_WINDOW_OPEN. **Deviation:** the scripting-ref purge of the closed subtree
  (`View.cpp:35–47`) runs in CloseWindow rather than at the deferred deletion,
  because several engines can live in one JS process while the alias registry is
  process-wide (GemRB has one Game per process). Without it, a second boot's
  `(pack, id)` control aliases collide with the first boot's closed windows and
  resolve to stale controls.
- **GUICommonWindows.py** (`GUIScripts/GUICommonWindows.py:112–379`): new
  `GUICommonWindows.js` ports GetActorPortrait/UpdateAnimation/class-kit titles,
  SetSelectionChangeHandler, CloseTopWindow/TopWindowClosed, DefaultWinPos,
  CreateTopWinLoader (WIN_TOP focus guard, AlphaChannel NAND, initer, selection
  handler + GainedFocus re-run, top window swap, pause state via GamePause(3,1) and
  restore via GamePause(1,3), selected option button + OPTBTN, Return-To-Game,
  GAMEWIN disable, ACTWIN/MSGWIN hide), SetTopWindow, OpenWindowOnce/ToggleWindow
  (store gate), SnapPortraitWindow, the portrait press/shift/drag handlers,
  SelectionChanged (SetActionLevel(UAW_STANDARD), UpdateActionsWindow or
  UpdateMageSchool, UpdatePortraitWindow, Container.CloseContainerWindow, handler,
  MenuWindow.UpdateMenuWindowControls) and the wait-for-disc/PST-death/always-run
  helpers. Host seams (LoadWindow, GetView, vars, GamePause, UpdatePortraitWindow,
  UpdateMageSchool, CloseContainerWindow, SnapPortraitWindow, open inventory,
  execute string) are optional and logged when absent (rule 12); the pieces whose
  Python modules are not ported yet (PortraitWindow.SnapPortraitWindow,
  UpdatePortraitWindow, UpdateMageSchool) stay on those seams.
- **Module-level GUI script surface**: `ActionsWindow.setActionLevel` /
  `updateActionsWindow` now exist as the bound-bar registry
  (`ActionsWindow.py:384,1665–1668`) so GUICommonWindows can drive the bar without
  a host closure. `GemRB.GetView` (`GUIScript.cpp:1129–1159`) is
  `getScriptingView(group, id = 0)`.
- **MenuWindow**: the invented pressed-state polling is gone — `bindMenuWindow`
  only advances the Clock.UpdateClock dial; the option button states belong to the
  top-window open/close law and SelectionChanged.

Pinned by `gui-common-windows.test.js` (synthetic CHUI packs: GUIFactory/CHUImporter
stack, LoadWindow anchoring/alias reuse, the full top-window law with focus guard
and pause bookkeeping, deferred closed-window destruction + alias reuse across
managers, OpenWindowOnce/ToggleWindow store gate, selection/portrait laws,
DefaultWinPos), the updated `gui-control-window.test.js` focus/close expectations
and the real-data `save-filesystem.test.js` first-boot/second-boot biography round
trip (the regression that exposed the stale-alias purge).

## 2026-11-24 — GUIJRNL.py ported; journal GUIScript bindings (r1040)

The journal/diary window is the engine's own script now, bound to the faithful
CHU stack (`WindowManager.loadWindow` + the engine views), not a host invention.

- **GUIJRNL.py:24–279** → `GUIScripts/GUIJRNL.js`: InitJournalWindow (WIN_JRNL
  alias, YEARS STARTTIME//4500/STARTYEAR seed, chapter paging buttons 3/4 with
  GEM_LEFT/GEM_RIGHT global hotkeys, section radios 7→2 / 8→4 / 9→0 / 6→1 bound
  through `SetVarAssoc("Section", …)` with RADIOBUTTON flags, order button 10),
  GetGameTime (GAMEDAYS/HOUR/YEAR tokens + DAYANDMONTH dict var, string 15980),
  ToggleOrderWindow, UpdateLogWindow (chapter label 5 in ColorWhitish, list
  TextArea 1 with the single-argument `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)` —
  OP_SET, so it replaces the authored flags —, date/name sort label
  0x1000000a, entry markup `[color=800000|003d00]`, user-note date titles,
  bg1-style title-only entries print no body, the section-0 "Add" button),
  SaveEntry, DeleteEntry (confirm pack GUIJRNL:8; the deletion itself upstream
  TODO at GUIJRNL.py:129–130), AddUserEntry (DeleteControl 5, ReplaceSubview 0
  with an editable NORMAL-font TextArea — ColorBlackish text on the f0b0 80
  background —, focus, date title 0x10000005, Revert disabled, gray modal),
  Prev/NextChapterPress (IsTOB first chapter 0) and Toggle/OpenJournalWindow
  through the GUICommonWindows top-window loader (pack 2, pausing).
- **GWindow.DeleteControl / ReplaceSubview** (GUIClasses.py:99–200): the port
  clears the old view's scripting refs, removes it, recreates at the same id and
  frame, inserts it in front of the old view and re-registers the alias in the
  window's group.
- **Journal bindings** (`plugins/GUIScript/GUIScript.cpp:4985–5121`) in
  `plugins/GUIScript/GUIScript.js`: GetJournalSize(chapter, section=-1),
  GetJournalEntry(chapter, index, section=-1) → {Text, GameTime, Section,
  Chapter}, SetJournalEntry(strref|text, section=-1, chapter=-1, feedback) —
  INVALID strref clears all, section -1 deletes one, text is allocated through
  GetNextStrRef + UpdateString, chapter -1 resolves GLOBAL CHAPTER. The boot
  `guiScript` facade exposes them (plus getVar/setVar on the GUI dictionary and
  getGameVar/getGameTime) so the script's `svc` seam is the real engine.
- **Upstream quirk kept:** ToggleOrderWindow writes 4627/4628 but
  UpdateLogWindow immediately resets button 10's caption, so 4628 is visible
  only for the duration of the toggle handler.

Pinned by `gui-journal.test.js` (synthetic CHU windows: chapter/section
filtering, add/delete bindings, date token and 15980 formatting, date vs name
ordering, radio dict binding, chapter paging bounds, the user-note editor swap
and save round trip, the confirm pack texts). Superseded host note: apps/game's
`hud.invoke("journal")` still has no host window; the journal opens once the
host loads GUIJRNL through the CHU stack.

## 2026-11-24 — MapControl ported; MapNote class; TextEdit SetBackground(type) (r1041)

The area-map control of the GUIMA window — the small map, fog, viewport
rectangle, party circles and the note-state machine — is the engine's own
`MapControl` now, mirrored from `core/GUI/MapControl.cpp:21–376`.

- **MapControl** → `core/GUI/MapControl.js`: NOTE_STATE (NO_NOTES 0, VIEW_NOTES 1,
  SET_NOTE 2, REVEAL 3, EDIT_NOTE 4) as the control value range; UpdateMap adopts
  `Map::SmallMap` (`Map.h:287`) and re-marks dirty on an area change; WillDraw
  centers the MOS in the frame (int division per term, `Origin() + (frame.w/2 −
mos.w/2, frame.h/2 − mos.h/2)`) and toggles the linked label's IgnoreEvents /
  focus for EDIT_NOTE; DrawFog paints `ColorBlack` points for unexplored cells
  (loop divides by mosRgn, as upstream); ConvertPointToGame/FromGame round-trip
  through the centered MOS; GetViewport scales the GameControl viewport into map
  pixels; DrawSelf = black fill, MOS blit, fog (unless DEBUG_SHOW_FOG_UNEXPLORED
  0x0800), green viewport outline, 6×4 party ellipses (ColorGreen selected /
  ColorGreenDark) and the notes (FLAG1 `GetFrame(0, mn.color)` BAM blit centered
  by its frame, or a 12×10 `MapNote::GetColor()` ellipse; unexplored notes are
  skipped unless PST_STATE_FLAGS and player-added). ClickHandle writes the GUI
  dictionary's MapControlX/Y and switches the linked EDIT text to TextEditBG
  Editing; UpdateViewport calls `timer.SetMoveViewPort(ConvertPointToGame(p −
viewport/2), 0, false)`; UpdateCursor maps REVEAL→CAST, SET_NOTE→GRAB, else
  PRESSED while GEM_MB_ACTION is down; MapNoteAtPoint's radius is
  `(FLAG1.w/2 or 5) × map/MOS scale`; the mouse handlers follow the upstream
  state machine (press centers, drag scrolls in VIEW_NOTES, release runs
  EDIT→VIEW / REVEAL / SET→EDIT / NO_NOTES / VIEW with ACTION centering and the
  menu button editing an editable note) and arrows forward to GameControl.
- **Services seam** (the port has no `core` singleton): `getGame`, `getGameControl`,
  `getCursorSprite`, `getDebugFlags`, `hasFeature`, `setMoveViewPort` are injected;
  ClickHandle defaults to the shared GUI dictionary (`getGuiDictionary()`).
- **MapNote** (`Map.cpp:144–174,2770–2806`) in `core/Map.js`: a real class
  (strref resolves through `services.getString`, color clamped 0–8,
  `getColor()` from the nine-entry table, Pos/readonly/unknowns). `addMapNote`
  keeps all three overloads — (point, note), (point, color, strref) as
  fx_set_map_note calls it, and (point, color, text[, readonly, unknowns]) —
  and now stores MapNote instances (plain records are upgraded); `getMapNoteCount`/
  `getMapNote`/`mapNoteAtPoint` complete the accessors. Deviation noted inline:
  the text overload cannot run `core->UpdateString`, so the text is kept inline
  with strref INVALID.
- **TextEdit::SetBackground(type)** (`TextEdit.cpp:126–138`): the JS control gains
  the second overload — a TextEditBG slot re-resolves the stored MOS through
  `services.getBackgroundSprite` (the gamedata seam, attached by CHUImporter's
  TEXTEDIT branch); a missing ref is a logged no-op like upstream `if (mos)`.
- **Not yet wired:** `CreateView`'s IE_GUI_MAP branch (`GUIScript.cpp:1984–2116`,
  FLAG1 AnimationFactory → `new MapControl(rgn, flags)` → LinkedLabel) and
  GUIMA.py/GUIMACommon.py (needs GUIClasses ReplaceSubview/CreateView and
  CHUImporter map/worldmap instantiation) are the next round. The small-map MOS
  is also not loaded yet: AREImporter's ChangeMap reads the WED name image into
  `Map::SmallMap` (`AREImporter.cpp:372–410`), which the boot `changeMapTerrain`
  seam still has to do.

Pinned by `gui-map-control.test.js` (19 pins: constructor/range/adoption,
centered mosRgn and label flags, game↔map round trip and viewport scaling,
fog points and the debug flag, the full DrawSelf call law incl. party ellipse,
flag/ellipse/NO_NOTES/unexplored notes, dictionary ClickHandle with the real
TextEdit background switch, UpdateViewport, UpdateCursor, MapNoteAtPoint radius,
all five mouse handlers and key forwarding, note color clamp) and one new
`gui-textedit.test.js` pin for the SetBackground(type) overload.

## 2026-11-24 — WorldMapControl ported (r1042)

The last missing CHU control type — the GUIWMAP travel map — is engine code now,
mirrored from `core/GUI/WorldMapControl.cpp:21–329` and its header.

- **WorldMapControl** → `core/GUI/WorldMapControl.js`: constructor takes the
  optional font plus the three label colors (defaults `0xf0f0f0ff` normal /
  `0xff0000ff` selected / `0x8080f0ff` not-visited, `WorldMapControl.cpp:54–59`)
  and builds `hoverAnim = ColorAnimation(displaymsg MAPICNBG, color_selected,
true)`; `currentArea` starts as `game.WorldMapArea`, is replaced by the entry
  ResRef when `gamedata->GetAreaAlias` hits (PST `wmaplay.2da`), then
  `CalculateDistances(currentArea, NONE)` runs so variable-triggered areas appear
  immediately. The ValueChange action re-runs CalculateDistances with the value
  byte as the WMPDirection (`EnumIndex` cast; the unset 0xffffffff value becomes
  255 = NONE, the same reason OnMouseOver bails on INVALID_VALUE).
- **DrawSelf** (`WorldMapControl.cpp:69–162`): `MapToScreen = rgn.origin − Pos +
p`; the WMP MOS blits at MapToScreen(0); the icon pass skips non-VISIBLE and
  iconless entries, starts at `Blended`, adds `COLOR_MOD` unless AUTOMAP_INI
  (or, for EE WMP `Flags != 0`, toggles it on bit 0 and adds `GREY` when Flags
  == 2 — the upstream "currently a guess"), and tints hovered single-frame icons
  with `hoverAnim.current`, unvisited with color_notvisited, visited with
  MAPICNBG. The current-area indicator joins `offset − icon.origin` with the
  indicator's own frame offset — vertical centering only under
  JOURNAL_HAS_SECTIONS (BG2) — and with two matches (bg2 ar1700's bad data) the
  second point wins. Captions are a second pass (icons never overlap labels):
  the +10px-wide string is centered under the icon frame, tinted
  hover/not-visited/normal with a MAPTXTBG background.
- **Scrolling** (`WorldMapControl.cpp:164–190`): ScrollDelta → ScrollTo(Pos +
  delta); a zero target centers on the current area entry (pos − frame/2), then
  both axes Clamp to the MOS extent (`max(lower, min(v, upper))`,
  `globals.h:262–266`). The wheel inverts y (game y grows downward), the action
  button drags by the event delta, and the arrow keys pan by the dictionary's
  "Keyboard Scroll Speed" (default 64).
- **Hover hit test** (`WorldMapControl.cpp:192–259`): only WALKABLE entries
  (VISIBLE|ACCESSIBLE) count; each rect is the icon frame widened to the +10px
  caption width (recentered) and extended down by the caption height +
  LineHeight; the closest squared distance wins. A hit swaps to IE_CURSOR_NORMAL,
  stores `Area` and — when the pointed entry changed — sets the "TravelTime:
  hours" tooltip from `HCStrings::TravelTime` and `WorldMap::GetDistance` (an
  empty string or negative distance leaves it alone); no hit clears it.
- **Port seam / deviations:** services are injected (getGame, getWorldMap,
  getGameData, getCursorSprite, getDictionary, getString, displaymsg colors,
  hasFeature) because the port has no `core` singleton. Event space: GemRB calls
  `ConvertPointFromScreen(me.Pos())`; our View dispatch already delivers the
  view-local point (r1017 law), so OnMouseOver uses it directly — documented at
  the import header. Missing world map / MOS paths are logged (rule 12) instead
  of upstream's null dereference, as a marked port addition.
- **Not yet wired:** `CreateView`'s IE_GUI_WORLDMAP branch
  (`GUIScript.cpp:1984–2116` — font resolution plus `areaIndicator =
bam->GetFrame(0, 0)`) and the GUIMA/GUIMACommon/GUIWMAP script side remain the
  next round, together with the IE_GUI_MAP branch and the general GUIClasses
  ReplaceSubview/CreateView seam.

Pinned by `gui-worldmap-control.test.js` (23 pins: constructor colors/type/
cursor/alias/CalculateDistances, ValueChange byte, WillDraw shimmer, DrawSelf MOS
position + icon flags incl. EE Flags 1/2 and AUTOMAP_INI + hover/unvisited tints

- indicator single/two-match/JOURNAL_HAS_SECTIONS placement + nearest-entry
  substitution + caption rect/tint/bg, missing-MOS logging, ScrollTo centering and
  clamp laws, ScrollDelta, the walkable hover hit test with the caption band and
  tooltip, cursors, drag/wheel/key panning, and mouse leave).

## 2026-11-24 — GUIMA/GUIMACommon ported; GUIClasses CreateView/ReplaceSubview seam (r1043)

The authored area-map and world-map GUI scripts run as engine code now, and the
script-side control factory is in place, so the map/travel windows are built the
same way GUIMA.py builds them (not by host code).

- **GUIMA** → `GUIScripts/GUIMA.js` (`GUIMA.py:16–304`): `RevealMap` (GetVar
  `MapControlX/Y` → `RevealArea(x, y, 30, 1)` → `GamePause(0, 0)` →
  `MapWindow.Close`); `ShowMap` (OpenMapWindow, button 1 LOCKED, button 3 LOCKED
  plus label `0x10000003` "" and the `ShowMapNotes = REVEAL_MAP(3)` VarAssoc,
  Map OnPress → RevealMap, modal gray, pause); `InitMapWindow`
  (`GUIMA.py:71–92`: label blanked, `Map.Focus()`, `IE_ACT_MOUSE_PRESS`/action/
  2-repeat close, and with `HasMapNotes` — BG2/EE, IWD2, PST — button 3 gets
  CHECKBOX|OR, the `ShowMapNotes = VIEW_NOTES(1)` bind, the Map VarAssoc, a
  right-press AddNoteWindow handler and `SetStatus(1)`); `InitWorldMapWindow`
  (WF_ALPHA_CHANNEL NAND, the BG2/EE `floattxt` font replacement, OnPress →
  `GUIMACommon.MoveToNewArea`, `SetAction(ChangeTooltip, IE_ACT_MOUSE_ENTER)`,
  `MapC()`, and the 200 ms N/S/NW…SE pan buttons; BG2/EE button 0 ENABLED opens
  the area map); the loader-installed `ToggleMapWindow`/`OpenMapWindow`
  (GUIMAP:2) and `OpenTravelMapWindow` (GUIWMAP, IWD2 :2 else :0);
  `OpenTravelWindow` (`SetVarAssoc("Travel", Travel)`, and only for a non-None
  destination `GetControl(0).SetState(DISABLED)`); `AddNoteWindow`
  (`GUIMA.py:180–260`: label seed, AlphaChannel OR, OnClose restoring
  `VIEW_NOTES`, the IWD2 `ReplaceSubview(1, TEXTAREA, "NORMAL")` + Editable +
  ColorWhitish + center-minus-60-x placement, the eight `FLAG1` SetSprites radios
  each RADIOBUTTON + `Color` bind + focus handoff, and set/remove/escape buttons
  11973/13727/13957 with MakeDefault/MakeEscape); `ChangeTooltip`
  (`"<23084>: <Distance>"` only for a live area and `Distance >= 0`);
  `MapN…MapNW` = ±10 Scroll and `MapC` = `Scroll(0, 0, False)`.
- **GUIMACommon** → `GUIScripts/GUIMACommon.js` (`GUIMACommon.py:12–57`):
  MoveToNewArea reads `GetDestinationArea(not IsPST())`, stops on no selection,
  closes the top window, closes WIN_PSTWMAP + pauses on PST, skips a lowercased
  same-area destination, rejects hours == -1, builds `CreateMovement(dest,
Entrance or "FROMMAP", Direction)`, returns on zero hours, then
  `AdvanceTime(hours * 300)` plus either the PST log (19261 + hours + 19312/19313)
  or the HOUR/DURATION tokens and DisplayString(10689, white).
- **GUIClasses** → `GUIScripts/GUIClasses.js` (`GUIClasses.py:145–177` and the
  `GUIScript.cpp` CreateView branches): `createView` builds BUTTON, LABEL,
  TEXTAREA/TEXTEDIT/EDIT, PROGRESSBAR, SLIDER, SCROLLBAR, MAP (injecting the
  FLAG1 note BAM) and WORLDMAP (font + areaIndicator frame) controls against the
  svc seam; `replaceSubview` copies the frame into a fresh Region, inserts the
  new view in front of the old one, removes the old from its parent, clears its
  scripting refs and registers the replacement.
- **Seam:** one `svc` object carries both the Python `GemRB.*` calls and the
  kernel the mapped controls read (`getGame`, `getWorldMap`, `getGameData`,
  `getCursorSprite`, `getDictionary`, `displaymsg`, `hasFeature`,
  `isBG2OrEE`/`isBG1`/`isIWD2`/`isPST`), so GUIMA and the r1041/r1042 controls
  share the same services. Deviations: `TextArea.SetBackground(None)` is a host
  no-op (DOM overlay), and `ColorWhitish` is defined locally
  (`GUIDefines.py:71`) because the engine `Color` table has no such entry; both
  are marked in the import header.

Pinned by `gui-guima.test.js` (38 pins: RevealMap; ShowMap locks/labels/rebinds +
reveal click + close; InitMapWindow BG2 and BG1, missing control 2, world-map
fonts/colors/scroll intervals/tooltip; the loaders and OpenTravelWindow; the
note editor BG2 set/remove/cancel + IWD2 replacement/centering + missing GUIMAP;
and MoveToNewArea's guards, FROMMAP fallback, zero-time, seconds/strings and PST
paths). Still ahead: the `apps/game` svc adapter wiring and the WED small-map
load into `Map::SmallMap`.

## 2026-11-24 — Console.py ported; CreateView IE_GUI_CONSOLE branch (r1044)

The debug console window, its toggle and its command shorthands are engine code
now, on top of the r1029 Console control.

- **Console** → `GUIScripts/Console.js` (`Console.py:12–117`): `onLoad` loads
  `console.chu` window 0 at WINDOW_TOP|WINDOW_HCENTER, ORs
  INVISIBLE|BORDERLESS|ALPHA_CHANNEL, NANDs DESTROY_ON_CLOSE off, aliases
  `WIN_CON`, paints the window with `{0,0,0,200}`, fills the History: label
  (control 2), replaces control 0 with the Console control over the history
  TextArea (control 3) aliased `CONSOLE_CTL`, 1 and focuses it on GainedFocus,
  and aliases the autoscrolling output area (control 1) as `CONSOLE`, 1 with
  the same background. `toggleConsole` closes a visible window and focuses a
  hidden one (silent outside a game). `gps/sps/mta/debug/cast/cc/ci/cv/ex/ev`
  mirror the module-level Python helpers over GemRB seams (`consoleScope`
  binds them for one evaluation, `gps` writes its value into the capture like
  `print`). `exec` runs one line through `evalConsoleCommand(cmd, scope,
write)` and appends `[color=ffffff]cmd: [/color][color=00ff00]out[/color]`
  lines to the `CONSOLE`, 1 TextArea — or the same header in red plus an error
  log when the evaluation throws.
- **CreateView** (`GUIScript.cpp:2103–2111`): the IE_GUI_CONSOLE branch builds
  `Console(frame, textArea, services)`; `consoleServices(svc)` supplies the
  history `gamePath` and routes `runFunction("Console", "Exec")` into `exec`.
- **Deviations:** upstream evaluates with a live Python runtime; the port takes
  an explicit `evalConsoleCommand` seam (a missing seam logs and drops the
  command, marked as a port addition), and the Console control's own
  constructor services stay injected as in r1029. The Ctrl+Space registration
  (`Interface.cpp:665–671`) belongs to the Interface init port and is still
  not wired.

Pinned by `gui-console-window.test.js` (10 pins: window flags/background/
aliases/focus, the missing pack, toggle close/focus and outside-a-game, Exec
success/error/missing seam, consoleServices dispatch, the ten shorthands with
exact seam arguments, and their missing-seam logging).

## 2026-11-24 — TextScreen.py ported; TextArea_SetChapterText binding (r1045)

- **TextScreen** → `GUIScripts/TextScreen.js` (`TextScreen.py:1–209`): the
  inter-chapter screen (GUICHAP) as engine code over the `svc` seam.
  `startTextScreen` keeps the GemRB-demo early `GamePause(0, 3)` when
  `SkipIntroVideos` is set and the game is not `completed`; otherwise pauses
  (1, 3), mutes ambients, resolves the table name from
  `GetGameString(STR_TEXTSCREEN = 2)` (IWD1 → "chapters" with chap0/chap1
  music by empty/nonempty name, IWD2/GemRB-demo → "chapters", demo message
  `"*"`), reads the `textscrn` row for window ID/MusicName/Message
  (`DisplayString(Message, ColorRed)` unless `"*"`), then for BG2/EE reads the
  table default (`GetValue(-1, -1)`) — a leading `*` means epilogue window 63
  with the picture on control 4 (`SetPicture` + LOCKED), otherwise window 62
  with the picture as the window background (`"NONE"` → none) — while the
  other games take `ID = CHAPTER & 0x7fffffff`, `Row = Chapter + 1`. It then
  `HardEndPL`s, plays `MusicName.mus` unless `"*"`, loads GUICHAP (OnClose →
  `reactivateGame`), marks the text area (control 2) IgnoreEvents and paints
  its INITIALS slot `ColorWhitish`, disables GAMEWIN, resolves the row with
  `FindTextRow` (reputation switch when DEFAULT column 1 is -1), sets the
  caption (control 0x10000000, only for positive numeric strrefs), binds the
  done button (84 demo / 11973, EndTextScreen, `GEM_RETURN` = MakeDefault) and
  replay button (85 / 16510), closes the top window, shows modal without a
  shadow and replays the text.
- **EndTextScreen / ReactivateGame / ReplayTextScreen** (`TextScreen.py:169–209`):
  closing a live text screen ends the playlist, plays the GUI speech sound and
  reactivates; reactivation re-enables GAMEWIN, restores the ambient volume,
  unpauses with (0, 3) and sends `QuitGame` when the table was `25ecred`.
  Replay plays the sound, walks the row's columns from 1 (`GetString(ref, 14)`,
  blank paragraph between cells outside the demo) and forces the IWD count to
  2 with the upstream hack.
- **TextArea_SetChapterText** → `textAreaSetChapterText` in
  `plugins/GUIScript/GUIScript.js` (`GUIScript.cpp:383–440`): ClearText, lead
  padding of `CeilDiv(h, rowHeight)` newlines, the text, `newlines + 1`
  trailing newlines, IgnoreEvents OR, `lines = ContentHeight / rowHeight`,
  `ticksPerLine = int(11 · 12/rowHeight · 640/w · textSpeed)` and
  `ScrollToY(-ContentHeight, lines · ticksPerLine)`.
- **Deviations:** strings resolve through the `svc.getString` seam so the
  `GetString(ref, 14)` sound/speech flags reach the host unchanged (sounds are
  still skipped per the boot plan); `textAreaSetChapterText` falls back to the
  seam object when no GUIScript facade is passed, and its text-speed read is
  optional (0).

Pinned by `gui-textscreen.test.js` (13 pins: FindTextRow DEFAULT/reputation,
ToggleAmbients save/zero/restore, BG2 wiring incl. caption/buttons/hotkey/
background/modal/text, the epilogue picture button, demo skip, empty table name
reactivation, IWD chapter ID + count hack, Close→destroy handler + sound +
reactivation, `25ecred` → QuitGame, demo-vs-blank paragraph joins, missing
GUICHAP, and the chapter-text padding/scroll law with the logged null refusal).

## 2026-11-24 — GUIMOVIE.py ported; Control_SetVarAssoc + TextArea_SetOptions bindings (r1046)

- **GUIMOVIE** → `GUIScripts/GUIMOVIE.js` (`GUIMOVIE.py:1–60`): the Play Movies
  window as engine code over the `svc` seam. `onLoad` builds the list from the
  MOVIDESC rows whose game variable is 1 (column 0 strrefs), installs it via
  `TextArea_SetOptions` + `SetVarAssoc("MovieIndex", 0)`, sets the play/credits/
  done texts (17318/15591/11973), binds the three handlers, makes Escape the
  done hotkey and focuses the window. `playPress` treats MovieIndex as a
  countdown through the enabled rows and plays the hit with `PlayMovie(res, 1)`;
  `creditsPress` closes the window and switches to the `GUISONGS` script on
  BG1/BG2, otherwise plays `CREDITS`.
- **Control_SetVarAssoc** → `controlSetVarAssoc` in
  `plugins/GUIScript/GUIScript.js` (`GUIScript.cpp:1854–1885`): value → uint32
  (or INVALID_VALUE for non-numbers), optional range, `BindDictVariable` over
  the GUI dictionary; a slider then adopts the dictionary value through
  `updateState` and re-writes the variable as `value × position`. The control
  side (`BindDictVariable`, `updateDictValue`, `setValue`) already existed.
- **TextArea_SetOptions** → `textAreaSetOptions` (`GUIScript.cpp:4695–4740`):
  a list of strings or strrefs becomes `setSelectOptions([{value: index,
text}], false)`; a number resolves through `GetString`, and any other item
  type refuses the whole call with an error log (upstream returns NULL, which
  surfaces as a Python exception — rule 12 wants the reason in the console).
- **Deviations:** movie playback is a host seam (`svc.playMovie`, already the
  engine's `services.playMovie` path); the module keeps its upstream globals
  (`movieWindow`, `textAreaControl`, `moviesTable`) and exposes them through
  `movieState()` for hosts/tests.

Pinned by `gui-movie.test.js` (7 pins: the filtered option list + MovieIndex
binding + button texts/hotkey, the countdown play selection incl. out-of-range,
credits on BG1/BG2 vs other games, missing window/table refusals, the options
strref/string/bad-input law, and the var association with range clamping).

## 2026-11-24 — GUISONGS.py ported (r1047)

- **GUISONGS** → `GUIScripts/GUISONGS.js` (`GUISONGS.py:1–61`): the songs
  jukebox reuses the GUIMOVIE pack. `onLoad` picks BG1 `MUSIC` (ColOffset 1,
  credits `"credits"`) or BG2/EE `SONGLIST` (ColOffset 0, credits
  `"endcrdit"`), lists column 0 from ColOffset to the row count via the
  r1046 `TextArea_SetOptions` + `SetVarAssoc("MovieIndex", 0)` bindings, sets
  the three button texts and binds the handlers (upstream adds neither
  MakeDefault nor MakeEscape here). `playPress` reads row
  `MovieIndex + ColOffset`, column `1 − ColOffset` for the `LoadMusicPL`
  playlist resref; `creditsPress` plays the credits movie; `donePress` closes
  and continues with `Start2` under ToB, else `Start`.
- **Note:** on BG1 the option list is literally column 0 (playlist resrefs),
  because upstream keeps the one `GetValue(i, 0)` expression for both table
  layouts — a deliberate faithful quirk, pinned by the tests.
- **Deviations:** playback/music stay host seams (`svc.playMovie`,
  `svc.loadMusicPL`); the module keeps its globals and exposes `songsState()`.

Pinned by `gui-songs.test.js` (6 pins: BG2 list/binding/button texts, BG2 row
→ playlist, BG1 ColOffset list and column swap, credits per game family,
DonePress ToB vs SoA, missing window/table refusals).

## 2026-11-24 — PartyReform.py ported (r1048)

- **PartyReform** → `GUIScripts/PartyReform.js`
  (`PartyReform.py:1–128`): the GUIFORM/GUIWORLD reform windows.
  `updateReformWindow` owns the excess-player label (`0x1000000f`), the Done
  enable/disable on overflow, the remove button (`15`: strref 42514 PST /
  17507 else, handler only while the selected PC is not `MC_EXPORTABLE`), the
  seven-slot portrait loop (`GetPortraitButtons(…, 1)`; `MC_EXPORTABLE` →
  `NO_IMAGE|LOCKED`, otherwise removable → ENABLED/DISABLED by the select
  truthiness with the green selection border, `NOPORTSM` fallback) and the
  close when nobody can be removed. `removePlayer` opens the confirmation
  (window 25; HOW 0, PST 26), labels it (`0x0fffffff`: 28071 PST / 17518),
  makes confirm/`cancel` default/escape (42514/17507, 4196/13727) and, on
  confirm, calls `LeaveParty` with the per-family dialog flag (2 BG2/EE, 1
  BG1, 0 else) and closes both windows through the `WIN_REFORM` alias.
  `openReformPartyWindow` loads window 24 bottom+hcenter, aliases
  `WIN_REFORM`, sets PICTURE/ALIGN_BOTTOM/ALIGN_LEFT with the green frame-0
  border `inset(1,1,2,2)` and the `UpdateReformWindow(Value)` press, wires
  Done (1403 PST / 11973) and deliberately re-binds Escape there so overflow
  keeps the window open, saves/restores the GS hide flag and shows the window
  with `ModalShadow Gray`.
- **PortraitWindow.GetPortraitButtons** gained the upstream `ExtraSlots`
  argument (`PortraitWindow.py:83`): 7 authored slots when reform asks for
  one extra, and the MAX_PARTY_SIZE / IWD2 overflow guards keep their
  upstream order before the generation loop, which stays unreachable at
  `MAX_PARTY_SIZE = 6` (documented in the module).
- **GUIScript bindings** `LeaveParty` (`GUIScript.cpp:10417–10455`) and
  `GetPlayerPortrait` (`GUIScript.cpp:8778`): the actor is found by global id
  (logged refusal), InitDialog 2 re-points the actor's dialog through the
  pdialog POST row (`25POST_DIALOG_FILE` on expansion 5, else
  `POST_DIALOG_FILE`; `Actions.cpp:3676–3695`), a living actor stops and
  queues `Dialogue([PC])`, then `Game::LeaveParty(actor, false)` removes it
  without returning critical items.
- **Fix:** `WindowPosition.Hcenter` does not exist in the port (upstream
  `WINDOW_HCENTER` = `Hmid` = LEFT|RIGHT); PartyReform uses `Hmid` so the
  windows center horizontally.
- **Note:** `AddAlias("WIN_REFORM", 0)` re-registration is refused (and
  warned) while a previous reform window still holds the alias, matching the
  ScriptEngine single-ref-per-id registry; the confirmation close therefore
  resolves the alias only while it is live.

Pinned by `gui-partyreform.test.js` (8 pins: the open wiring incl. alias,
portrait flags/border and Done escape, the update law per selection incl. the
exportable LOCKED slot and hidden overflow slots, the overflow label /
disabled Done, the nobody-removable close, the confirm/cancel/leave-party
flow incl. the pdialog POST row and the alias close, HOW/PST window ids and
texts, the bottom+hcenter load position with the hide-flag restore, and the
ExtraSlots portrait-slot count with the overflow guard).

## 2026-11-24 — GameCheck.py ported (r1049)

- **GameCheck** → `GUIScripts/GameCheck.js` (`GameCheck.py:1–116`): the
  game-family probes (`IsPST` … `IsAnyEE`), the demo flags, `IsBGT` over the
  PlayMode row, `IsTOB` (`worldm25` + `oldgame 0`), `UsesBG2GUI`, and the
  installation probes (`HasTOB` with the BGEE exclusion, `HasHOW`,
  `HasTOTL`, `HasBGT`, `HasTutu`, `HasTOTSC`, `HasCA`) as engine code on one
  documented `svc` seam: `gameType`, `getVar`, `hasResource(name, SClassID)`,
  `getSystemVariable`, `readTextFile`, `bg2Demo`. `HasMod` scans `weidu.log`
  for the marker outside `Uninstalled` lines; the latin-1 read is a host seam
  (platform layer), a missing log is the normal unmodded case (logged at
  DEBUG), and a missing seam or a read exception is logged (rule 12).
  `MAX_PARTY_SIZE` is `GetVar("MaxPartySize")` with the `InterfaceConfig`
  default 6 (`maxPartySize(svc)`).
- **ie_restype** → `GUIScripts/ieRestype.js` (`ie_restype.py:1–57`): the
  GUIScripts-side resource class ids transcribed verbatim, with the upstream
  "keep synchronized with SClassID.h" note pointing at `includes/SClassID.js`
  (which the engine already carries); a test pins the shared values equal.
- **Seam choice:** existing GUI scripts keep their convenience `svc` booleans
  (`isBG2OrEE`, …) until their own rounds rewire them onto this module; the
  new module is the canonical home so later scripts (GUIPR, GUIMG, LU*,
  Main) can call the faithful predicates directly.
- **Deviation:** `IsBGT`'s Python `KeyError` on an unknown mode becomes a
  logged refusal (rule 12); the weidu.log path is built with "/" (engine
  path convention, hosts map the separator).

Pinned by `gui-gamecheck.test.js` (8 pins: MAX_PARTY_SIZE/dictionary
override, the full family matrix incl. HOW⇒IWD1 and the bgee/bg2OrEE split,
EE family + BG2Demo, UsesBG2GUI, the resource probes with a wrong-class
negative, IsBGT incl. the unknown-mode refusal, the weidu.log scan
(installed/uninstalled/missing file/missing seam/throwing read) and the
ieRestype↔SClassID equality).

## 2026-11-24 — CommonTables.py ported (r1050)

- **CommonTables** → `GUIScripts/CommonTables.js` (`CommonTables.py:1–56`): the
  lazy process-wide 2DA cache the character/spellbook screens share. `Load`
  pulls `classes`, `clskills`, `racetext`, `racedata` (IWD2 re-uses
  `racetext`), `xplevel`, `strmod`, `strmodex`, `spldisp`, `itemtype` and
  `ability` silently, then the presence-gated `kitlist`, `pdolls`, `aligns`,
  `weapprof`, `charprof` and `clastext` (IWD2: `ClassText` aliases
  `Classes`). `Loaded` makes repeated calls no-ops; `getCommonTables()`
  exposes the upstream globals and `resetCommonTables()` is test isolation
  only.
- **Seam:** `svc.loadTable(name, silent)` mirrors
  `GemRB.LoadTable(name, AllowFileReloading=False, Silent=True)` and
  `svc.hasResource(name, RES_2DA)` mirrors the probe; the module stays
  platform-free. A required table that fails to load logs a WARNING — the
  rule-12 addition over GemRB's `Silent=True` `None`.
- **Note:** the port calls `LoadTable("racetext")` twice on IWD2 exactly like
  upstream; the host cache normally returns the same table object, and the
  test pins only the resolved table name.

Pinned by `gui-commontables.test.js` (5 pins: the required-then-optional load
order with all-silent calls, missing optionals staying null without an
attempt, the IWD2 racetext/classes aliasing, idempotence across a second
seam, and the reset isolation).

## 2026-11-24 — GUICommon class/kit/race helpers ported (r1051)

- **GUICommon helpers** → `GUIScripts/GUICommon.js` (`GUICommon.py:249–545`):
  `GetRaceRowName`, `GetClassRowName`, `HasMultiClassBits`, `GetKitIndex`,
  `GetKitRowName`, `IsDualClassed`, `IsDualClassedDetailed`, `IsDualSwap`,
  `IsMultiClassed`, `IsNamelessOne` and `NamelessOneClass`, all reading the
  r1050 `CommonTables` state passed as an optional `tables` argument (default
  `getCommonTables()`, logged error when `Load` never ran — GemRB would
  AttributeError). `MC_WAS_ANY_CLASS` is exported from `ie_stats.py:45`'s
  flag set (`IE.MC_WAS_ANY`, 0x01f8).
- **GetActorClassTitle** was rewritten on top of the helpers in the upstream
  call order (`GetClassRowName` → `GetKitIndex` → `HasMultiClassBits` →
  `IsDualClassedDetailed` → title refs), which also removes the old inline
  duplicate of the dual-class detection. It keeps its
  `(actor, gameData, getString)` signature and only falls back to loading
  `classes`/`clastext`/`kitlist` through `gameData` when CommonTables is not
  loaded, so existing hosts keep working until they call
  `loadCommonTables(svc)`.
- **Faithful lookups:** `classes`/`clastext` searches use
  `Table.FindTableValue`, which matches numeric values only on strictly
  numeric fields (`2DAImporter.cpp:159–183`). The synthetic `gui-records`
  fixture therefore switched its `MC_WAS_ID`/`UNUSABLE` cells from hex to
  decimal — real 2DA files store decimal ids, and the previous fixture was
  only reachable through a local unsigned parser.
- **Deviations (rule 12):** a bad `GetClassRowName` type parameter logs and
  throws like the Python `RuntimeError`; the IWD2 `GetRaceRowName` branch
  needs `IDLUCommon.GetRace`, which is not ported yet, so it logs a WARNING
  and answers `None`; an unresolvable dual-class combination logs the
  upstream warning and reports a single class.

Pinned by `gui-common-classes.test.js` (11 pins: race rows incl. the IWD2
refusal, every GetClassRowName mode plus the bad-type throw, MULTI wildcard
handling, all kit encodings, the dual-class status matrix 2/1/3 with kit
names, the invalid-combination refusal, IsDualSwap with overrides,
IsMultiClassed ordering/verbose/IWD2/dual short-circuits, PST TNO
detection, and GetActorClassTitle over explicit tables).

## 2026-11-24 — Container.py and loot bindings ported (r1052)

- **Loot window** → `GUIScripts/Container.js` (`Container.py:1–300`):
  `OpenContainerWindow`, `UpdateContainerWindow`, `RedrawContainerWindow`,
  `CloseContainerWindow`, `TakeItemContainer`, `DropItemContainer`,
  `LeaveContainer` and the PST `SetItemButton` override. The geometry is the
  authored one: six ground buttons in three columns on BG2/PST, ten in five
  columns on IWD2, four backpack buttons, scrollbars 52/53 bound to
  `LeftTopIndex`/`RightTopIndex`, and ranges
  `max(0, (LeftCount-ground_size+leftdiv-1)//leftdiv)` and
  `max(0, (RightCount-3)//2)`. Control 54 is the PST encumbrance button or the
  full-backpack icon; 50 is the locked `containr.2da` type icon; 51 is Done
  with Escape; BG2 at 768px gets the upstream 90px height correction.
- **Bindings** (`GUIScript.cpp:6713–7010,8993–9050`): `GetContainer` now
  accepts the scripting facade plus optional actor/autoselect, with PartyID 0
  resolving the first selected PC; `GetContainerItem(0, index)` reads the
  current container while an explicit actor reads the pile at their feet;
  `GetSlots` returns slot-table row indices and implements the filled/empty/all
  flag; `ChangeContainerItem` ports both directions, gold conversion, the
  full-backpack precheck, AddSlotItem rollback, quick-slot refresh and
  `Container::RemoveItem`/`AddItem` ground-icon refreshes
  (`Container.cpp:93–113`). `OverrideSound` (`GUIScript.cpp:6865–6882`)
  chooses ReplacementItem for IS_DROP and DescriptionIcon for IS_GET when
  HAS_PICK_SOUND is present, otherwise `itemsnd.2da`; sound is played once
  after the move branch.
- **Shared helpers:** `Control_SetColor` (`GUIScript.cpp:1224–1249`) now
  follows the button/label/TextArea laws; `SetEncumbranceLabels`
  (`InventoryCommon.py:1156–1194`) ports the PST one-button, IWD2 one-label
  and other-game two-label branches with their fonts/colors; and
  `GWindow.CreateLabel` (`GUIClasses.py:171–173`) materializes an explicit
  frame label. `GUIINV` was updated for the new `GetContainer` signature.
- **Core loop:** `boot.js` now mirrors `Interface::SetCurrentContainer`
  (`Interface.cpp:3494–3501`) including the selected-PC abort,
  `CloseCurrentContainer` (`Interface.cpp:3482–3492`) including empty-pile
  cleanup, and the `HandleGUIBehaviour` container half
  (`Interface.cpp:1957–1971`) which opens on CurrentContainer+UseContainer and
  closes on either clearing, through `DF_IN_CONTAINER`. The GameControl seam
  defers the close closure so boot construction does not touch its TDZ.
- **Marked host-boundary deviation:** `apps/game` does not yet expose the
  CHU window-pack loader/window services required by `Container.js`, so the
  host has not bound `bindContainer(svc)` yet. `RunFunction` therefore logs
  the missing services (rule 12), while the existing host DOM loot projection
  remains the interim visible path. This is the next host wiring seam, not a
  second engine implementation. Item sound selection is ported; actual audio
  playback remains the host seam under the boot plan's skipped-sound policy.

Pinned by `gui-container.test.js` (17 headless pins plus one real-disc boot
pin: PartyID/autoselect lookup, slot-row flags, both move directions, sound
precedence, gold/full/rollback, control colors, all encumbrance branches,
CreateLabel, BG2/PST/IWD2 window geometry and state, scrolling/icon shading,
take/drop/leave, and the selected-PC/cleanup/DF_IN_CONTAINER loop).

## 2026-11-24 — CHUImporter becomes the host's window factory; authored loot window reaches the player (r1053)

- **The factory finally has a consumer** → `apps/game/gui-window.js`
  (`openHudCanvas`): `manager.setGUIFactory(new CHUImporter(services))`, which
  also hands the factory back the manager (`WindowManager.setGUIFactory`,
  `WindowManager.cpp:87–100` mirrors `SetGUIFactory` + `SetWindowManager`).
  The factory's only resource need is a synchronous byte read —
  `getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type)` — the JS
  mirror of `ResourceManager::GetResourceStream`
  (`core/ResourceManager.cpp:166`): lazy, on first use, no prefetch guessing
  (rule 11). A `LoadWindow` for a pack not yet parsed re-parses the CHU; the
  early return fires only when the requested pack already is `winPack`
  (`CHUImporter.cpp:41–116`).
- **Chain now live end to end**: GUIScript `LoadWindow`
  (`GUIScript.cpp:527–529`) → `GUIFactory.loadWindowPack(ref)` →
  `getWindow(id)` → `createWindowFromChu`, whose contract is pinned headlessly:
  unparseable pack → `Log(ERROR, "GUI", "LoadWindow {}: window pack {} is
unavailable")` + `null`; alias lookup by `(pack, id)` then by `id`, a
  missing scripting alias logs a WARNING; the window arrives with
  `WindowFlags.AlphaChannel` OR-ed on, positioned and focused.
- **Authored window 8 replaces the DOM LootWin**: `bindContainer(windowServices)`
  makes the r1052 `Container.js` script run for real, so a container click
  loads `GUICommon`'s window 8 at `WINDOW_BOTTOM | WINDOW_HCENTER`
  (`Container.py:16–21`). The DOM loot panel survives only as a
  **capability-gated fallback** — `hudCanvas.hasContainerWindow()` asks the
  parsed pack whether window 8 exists at all. It cannot be a state check:
  `Interface::SetCurrentContainer` (`Interface.cpp:3494–3501`) fires
  `onContainerOpen` before `updateContainerBehaviour` gets to run
  `OpenContainerWindow`, so any runtime-state gate would race. One UI law
  (rule 11): the fallback exists only for packs without the authored window.
- **Real-disc CHU census for window 8** (BG2 demo, read by the new pin):
  `GUIW` frame `{x:80, y:510, w:640, h:90}` with **19** controls (clock button
  62 present); `GUIW10` frame `{x:-112, y:502, w:1024, h:98}` with **18**
  (no 62). Control `268435510` = `0x10000036` is the **authored** gold LABEL —
  matching `window.getControl(0x10000036)?.setText(String(partyGold))` — while
  the encumbrance labels `0x10000045`/`0x10000046` are runtime-created, exactly
  as `Container.py`'s `CreateLabel` calls imply.
- **svc probe duality (accepted host-seam accommodation):** the ported scripts
  ask about the game in two spellings of one law —
  `Container.js`/`CommonTables.js` import the `GameCheck` **functions** that
  read `svc.gameType` (`GameCheck.py:13–63`), while `Clock.js`,
  `MenuWindow.js`, `PortraitWindow.js` and `GUICommonWindows.js` read the
  **boolean fields** `svc.isPST` / `isBG2OrEE` / … . The host evaluates one
  probe object from `eng.gameType` and publishes both families, so there is a
  single source of truth behind the two shapes.
- **`svc.gameControl` must be the core `GameControl` view**, not an ad-hoc
  object: `GUICommon.py:770` creates `GameControl = GUIClasses.GView(ID=0,
SCRIPT_GROUP="GC")`, i.e. the engine's own GameControl window. A bare proxy
  installed with `setEventProxy` would swallow keystrokes — `Window.keyPress`
  forwards to the proxy (`Window.js:351`) and `View.dispatchEvent` only
  re-dispatches through it (`View.js:143–158`); a proxy without `onKeyPress`
  loses the key silently (rule 12). The host therefore passes
  `eng.control` (`core/GUI/GameControl.js`).
- **Rule 12 sweep, and the stale harness it exposed:** `usecontainer` had two
  silent early returns; both now log upstream's own refusal text — no container
  armed (`Actions.cpp:5817`) and "could not get close enough"
  (`Actions.cpp:5822`). Making them audible surfaced that the real-disc
  `boot-scripts.test.js` loot case clicked with an **unselected** PC, which the
  faithful `SetCurrentContainer` selected-PC guard added in r1052
  (`Interface.cpp:3494–3501`) correctly refuses: a real panel click always
  comes from the first selected PC. The harness now selects the actor it
  clicks with; the engine behavior was right and stays untouched.
- **Exports** (`packages/engine/src/index.js`): `CHUImporter`, `parseChu`,
  `createWindowFromChu`, `CHU_CONTROL` and `CONTAINER_WINDOW_ID` /
  `CONTAINER_WINDOW_POS`, so the host imports its public API instead of deep
  paths. `getSystemVariable` on the host serves `SV_WIDTH`/`SV_HEIGHT` from
  the host screen size and logs any other id rather than guessing;
  `hasResource` is deliberately **not** provided yet — `GUIScript`'s
  `HasResource` takes `ie_restype` RES ids while `eng.gameData.exists` takes
  SClassIDs, and a half-mapped table would be a silent failure waiting to
  happen; it lands with a real transcribed table.
- **Deviation recorded:** the scripting alias table is process-global
  (`GUIScriptInterface.js` ← `View.cpp:749–770`), so two engines in one Node
  process contend for `("GUIW10", 8)`. Refusals are logged (rule 12); tests
  use per-test pack names.

Pinned by `gui-loadwindow.test.js` (8 pins: byte-synthesized packs prove the
unavailable-pack ERROR + null, alias registration and the missing-alias
WARNING, the AlphaChannel/position/focus tail, and the linked textarea +
scrollbar records decoding; plus the real-disc `GUIW`/`GUIW10` window-8 pin
with control ids, scrollbar types, control counts and frame widths),
`actionlinks-sweep.test.js` (both `UseContainer` refusals log and release the
blocking action) and the real-disc `boot-scripts.test.js` loot case (approach
required, locked container gives feedback and never opens, unlocked opens and
arms the trap check for the selected PC).

## 2026-11-24 — The CHU click path is proven end to end; mouse-up and CHU refusals made faithful (r1054)

The loot window is no longer just parsed and painted: a synthetic-but-real
CHU pack (new `test/helpers/chu-pack.js`, byte layout of `CHUImporter::
ParseCHU`) is opened through `Container.py`'s own `OpenContainerWindow`, a
mouse event is pushed through `EventMgr` → `WindowManager` → `Window` →
`Button`, and the pile + backpack inventories are checked afterwards. Nine
pins in `gui-container-interaction.test.js` hold that path. Four laws came out
of it, and one of them corrected the port.

- **Mouse-up acts on the control under the cursor, not only on the control that
  was pressed** (owner: `Window::DispatchMouseUp`, `core/GUI/Window.cpp:404–419`).
  Upstream dispatches `trackingView->MouseUp` when `trackingView == target ||
trackingView->TracksMouseDown()`, **else** `target->MouseUp(me, mod)`, and
  clears `drag`/`trackingView` only _after_ the dispatch. Our `Window`
  dispatched to the tracking view only, so a release that arrived with no
  tracking view was silently swallowed. That was a port-side invention with no
  oracle basis; it is gone. `Control::OnMouseUp` (`Control.cpp:270–284`) never
  asks whether a press was seen — it computes `ControlActionKey(Click, mod,
me.button, me.repeats)` and performs it — so a release really does click.
  Two consequences pinned: (1) a release after `cancelPointerTracking()` fires
  the button under the cursor; (2) `Button::SetState` calls
  `SetDisabled(state == DISABLED)` (`Button.cpp:322`), so a LOCKED button is
  _enabled_ and its press/release pair is an ordinary click.
  Upstream's `if (target->IsDisabled()) … return true;` (`Window.cpp:585–588`)
  is now mirrored for the release too: a disabled control absorbs the mouse-up
  instead of acting. Our earlier `tracking.isDisabled() → cancelPointerTracking`
  guard stays ahead of it (port addition: it resets a pressed control that was
  hidden or disabled mid-drag; upstream has no `CancelTracking` at all).
- **Refusals belong in the faithful log pipeline, and a host logger cannot see
  them.** Every CHU refusal now goes through `Log(level, owner, fmt, …)`
  (`core/Logging/Logging.js` ← `Logging.h:30–36`): bad CHU header
  (`CHUImporter.cpp:32`), unloadable button BAM (`:90`, and the control is then
  dropped by the caller's `if (ctrl)` gate at `:463` — _not_ created blind),
  missing knob BAM (`:157`), missing scrollbar BAM (`:348`), unsupported control
  type (`:462`), plus the GUIFactory DEBUG line when a window alias cannot be
  registered (`core/GUI/GUIFactory.cpp:14–21`). The law: `(services.logger ??
mainLogger).error(...)` reaches the console through the host adapter **only** —
  it is invisible to `addLogWriter`, so it can never prove upstream `Log()`
  parity. Tests capture with `toggleLogging(true)` + `addLogWriter` +
  `setMainLogLevel(LogLevel.INTERNAL)` and read `msg.level`/`msg.owner`
  structurally.
- **Post-redraw dict ownership.** `Container.py:63–70` re-`SetVarAssoc`s every
  one of the six ground slots on every redraw, and `Control::BindDictVariable`
  (`Control.cpp:179–198`) writes the dictionary (`SetValue` → `UpdateDictValue`
  for a `SET` control). So after any redraw the variable holds the value of the
  **last bound** control — an empty slot binds `None` ⇒ `INVALID_VALUE`. Tests
  must assert the visible effect plus `control.getValue()`, never the post-redraw
  dictionary value; the three initial failures were all this.
- **The BAM seam is now load-bearing for hosts.** Because an unloadable button BAM
  drops the control (`CHUImporter.cpp:88–93` + `:463`), any host opening a real CHU
  pack must pass `getAnimationFactory` (the synchronous `cache.peekBamFactory`) to
  `createWindowFromChu`, or every button in the window vanishes and a script's
  `GetControl(id)` gets `None`. `apps/game` already served it; the real-disc
  `save-filesystem.test.js` harness did not, and the faithful skip surfaced exactly
  that (its `getControl(50)` came back `null`). The engine behavior is right and
  stays; the harness now wires the seam.
- **Closing the container window is a GUI-behaviour tick, not a click.**
  `core/Interface.cpp:1957–1971`: the window opens when a container is present
  and `UseContainer`, and closes when the flag is gone. `leaveContainerAction`
  (`Container.py:403–414` ⇒ `CloseCurrentContainer`) is therefore _not_ the
  close; the harness mirrors the interface loop (`handleContainerBehaviour`)
  rather than expecting the done button to close the window itself.
- **Right-press is keyed on `GEM_MB_MENU`.** `Container.py:130` (PST) binds the
  right handler with `RightPress` = `SetAction(GUIClasses.RightPress)`, whose
  upstream key is `ControlActionKey(Click, 0, GEM_MB_MENU, 1)`; the port had been
  registering it under `ControlAction.RightPress` (`Control.js`), a key no
  upstream event ever produces. One-line fix in `Container.js`.
- **Deviation recorded:** `createButtonLabel` / `createWindowLabel` are the
  port-side names for `GButton.CreateLabel` / `GWindow.CreateLabel`
  (`GUIClasses.py`) and skip the scripting-alias dance. Harmless:
  `Window::GetControl` (`Window.cpp:243–250` port) falls back to scanning
  `controls`, so `GetControl(0x10000036)` still finds the gold label that sits
  _inside_ button 54.

## 2026-11-24 — The drag-operation slice is ported: who creates a drag, who accepts it, and what a refused drop does (r1055)

The named gap on `core/GUI/Control.cpp` ("Remaining: DragOperation/
AcceptsDragOperation/DragCursor") is closed, together with the window half of
the same law (`Window::DispatchMouseMotion`, `DispatchMouseUp`,
`DispatchTouchUp`, `Cursor`, `SubviewRemoved`) and the `View::DragOp` class it
is built on. `test/gui-dragop.test.js` (new, ten cases) pins it. Two older
tests that had been asserting the port's shortcut were **re-pinned**, not the
engine relaxed.

- **A drag is created over the source, never over the destination**
  (`Window.cpp:350–384`): motion past `EventMgr::mouseDragRadius`
  (`EventMgr.h:249–250`) runs `trackingView->MouseDrag`, and the operation is
  built only when `trackingView == target && drag == nullptr`. A pointer that
  jumps straight onto the destination therefore creates nothing; the port's old
  heuristic that let a 50 px hop land a drop is gone, and
  `gui-inventory.test.js` now walks press → 20 px → 26 px (past the radius,
  still over the source) → release. `Control::DragOperation`
  (`Control.cpp:232–250`) refuses while the action timer runs, parks the
  `DragDropCreate` callback on a zero-delay `core->SetTimer` "so that the dragop
  is set before the callback is called", and still returns an operation for a
  control with no create action. Headlessly that ordering is observable only
  through an explicit `updateTimers()` sweep, which the test performs between
  the events.
- **Acceptance is variable-name equality** (`Control.cpp:251–261`): only a
  `ControlDragOp` is accepted, never by the source itself, and then only when
  `VarName == Source()->VarName` ("if 2 controls share the same VarName we
  assume they are swappable") — the law `GUICommonWindows.py:295–311`
  implements for the action bar. Two unbound controls share the empty
  `ieVariable`, so they accept each other; the port stores `varName` as
  `string | null` and compares that. Upstream's `assert(cdop->dragView != this)`
  has no JS analogue and became a `Log(LogLevel.WARNING, "Control", …)`
  (rule 12, marked port addition).
- **A refused drop dispatches nothing** (`Window.cpp:400–420`).
  `DispatchMouseUp` tries the drop first, then `trackingView->MouseUp` only if
  the tracking view is the target or `TracksMouseDown()`, else `target->MouseUp`;
  when a `Control` source is neither, upstream clears `drag`/`trackingView` and
  delivers **nothing at all** — the pressed state was already unwound by
  `Button::OnMouseLeave` (`Button.cpp:534–541`), which runs on the way out and
  receives the live operation. Unwinding happens there, not at the release;
  `Window.cancelPointerTracking()` stays only as a port-side net for the leaves
  that never ran.
- **`TracksMouseDown` was the missing keystone** (`Control.h:141`
  `return bool(actionTimer)`; `View.h:223` default false; `ScrollBar.h:61`
  true). Without the `Control` override the window's release law silently
  degraded: a one-finger touch that ended elsewhere than the control it pressed
  never reached `Control::OnTouchUp`, which upstream turns into a synthetic tap
  (`Control.cpp:313–325`) because `OnTouchDown` always armed the 500 ms
  long-press timer (`:306–311`). `gui-touch-controller.test.js` had been pinned
  to the degraded one-click outcome and now pins the faithful two.
- **Mouse and touch disagree on purpose** (`Window.cpp:434–451`):
  `DispatchTouchUp` tests `AcceptsDragOperation` _before_ the
  `dragView != target` check — the reverse of the mouse path — so a one-finger
  release over the source does ask the source (and gets the refusal, plus the
  WARNING above) yet drops nothing; a release with `numFingers != 1` ignores the
  drag; and touch never _creates_ one, so an operation exists only if a mouse
  got there first.
- **`Button`'s drop branch is a different axis** (`Button.cpp:462–506`): it keys
  on the interface-level `core->GetDraggedItem()` — the inventory item riding on
  the cursor (`ItemDragOp`, `Interface.h:258–262`, still unported) — not on the
  window's `DragOp`. An accepted _control_ drop never reaches `Button::OnMouseUp`
  at all, and an item drop leaves the button pressed, unlike a plain release.
  With `repeats > 1` the branch is skipped, but `Control::OnMouseUp`'s retry
  (`:285–288`) re-enters `Button::OnMouseUp` with `repeats = 1` and performs the
  drop anyway — pinned.
- **Destructors, ported as `dispose()`**: `~DragOp` calls
  `dragView->CompleteDragOperation(*this)` and `~ControlDragOp` runs the
  source/destination actions before it (`Control.h:96–113`). JS has neither, so
  `DragOp.dispose()` runs the same protocol and every site that writes
  `drag = NULL` (`Window.cpp:102, 417, 448`) calls it, nulling `this.drag` first
  so a re-entrant teardown cannot double-run.
- **Deviations recorded:** `Control.dragOperation()` deliberately does not store
  its zero-delay timer in `actionTimer` (upstream's stale non-null pointer would
  make `TracksMouseDown()` permanently true in JS; the
  `if (actionTimer) return null` guard is still mirrored). `Window`'s
  `cancelPointerTracking()` has no upstream equivalent — upstream nulls
  `trackingView` only in `SubviewRemoved` and in mouse motion that lost
  `buttonStates`. `Window.cursor()` consults `services.getDraggedItem()?.cursor`
  as the stand-in for the interface-level `ItemDragOp` cursor
  (`Interface.cpp:3154–3155`), and the debug-VIEWS swap cursor comes from
  `services.getCursorSprite(IE_CURSOR_SWAP)` because the engine holds no cursor
  registry.
- **Still unported (the next slice in this area):** the interface-level
  `ItemDragOp` and `Interface::SetDraggedItem`/`ReleaseDraggedItem`
  (`Interface.h:334/538/540`, `Interface.cpp:178–200, 3135–3156`, including the
  `Forgot to call ReleaseDraggedItem when leaving inventory (item destroyed)!`
  warning), the `GUIScript` `DragItem`/`DropDraggedItem`/`IsDraggingItem` API and
  the `InventoryCommon.py:45/80/800/811` + `GUICommonWindows.py:295–311` wiring
  that consume them, and `core->ResetActionBar()` for `GEM_MB_MENU` presses
  (`Window.cpp:582–584`).

## 2026-11-24 — The item drag becomes a real drag operation, and a right-press resets the action bar (r1056)

r1055 closed with three named gaps in this area; two of them are the subject of
this round: the interface-level `ItemDragOp` — which existed since `1c79ab80` at
reduced fidelity — and `core->ResetActionBar()` for `GEM_MB_MENU` presses
(`Window.cpp:582–584`). `test/gui-actionbar-reset.test.js` (new, six cases)
pins both. It imports `GUI/Control.js` **before** `core/Interface.js` on
purpose: that is the module order that made a top-level `extends` across the
Interface.js ↔ GUI/Control.js cycle throw a TDZ `ReferenceError`, so the file
doubles as the regression pin for the loading law.

- **The dragged item is a `DragOp`, not a bag of fields** (`Interface.h:252–266`,
  `Interface.cpp:181–204`): upstream constructs it as
  `ItemDragOp : Control::ControlDragOp` over `static Control dragDummy` — the
  same TODO GemRB carries there ("there is no reason why this can't be generated
  directly from the inventory button drag event") is inherited verbatim. The port
  derives it from `DragOp` directly: `ControlDragOp` lives in `GUI/Control.js`,
  which imports `Interface.js` for `Interface::SetTimer`, so a top-level
  `extends ControlDragOp` would close a module-evaluation cycle (precedent for
  call-time-only use: `Scriptable.js:205`). No law is lost by that — the class
  comment spells out why: this operation is **never installed as
  `Window.drag`** (only `Control::DragOperation` does that), so `dropView` stays
  null and `~ControlDragOp` (`Control.h:97–115`) sends neither
  `DragDropSource` nor `DragDropDest` behind its `if (dst)` guard. The test
  registers both handlers on the source and asserts they stay silent, and asserts
  a real control (`varName = "INV01"`) refuses the drag: `"itembutton"` exists on
  the dummy alone, so acceptance is never an item-drop path.
- **The dummy carries the upstream's only variable binding**
  (`Interface.cpp:175–179, 195–196`): `BindDictVariable("itembutton",
INVALID_VALUE)` runs **last** in the constructor, and the dummy is created
  lazily on first drag because `new Control()` at module-evaluation time would
  need `GUI/Control.js` across that cycle. Every drag shares that one instance,
  mirroring the `static` member, and the test pins the shared identity, the
  `"itembutton"` binding, and `INVALID_VALUE` as its value. The upstream FIXME
  ("this VarName is not consistent") is quoted in the code comment, not fixed.
- **The drag picture is frame 1, else frame 0** (`Interface.cpp:184–189`):
  `GetAnySprite(icon, -1, 1)` — the "holding" frame of the inventory BAM —
  falling back to `GetBAMSprite(icon, -1, 0)`. A missing ITM logs
  `Dragged item {} has no ITM` (`ERROR`, owner `Core`) and leaves
  `cursor = null`, matching upstream's move of a null sprite through; upstream
  asserts there, we log (rule 12).
- **`~ItemDragOp` refocuses the inventory** (`Interface.cpp:199–204`): the drop
  can have moved the window focus under the cursor, so clearing the operation
  looks `GUIScriptInterface::GetWindow(0, "WIN_INV")` up and `Focus()`es it.
  `Interface::DraggedItem` is a `std::unique_ptr` (`Interface.h:334`), which
  means the destructor runs on **both** paths that clear it —
  `ReleaseDraggedItem` (`Interface.cpp:3135–3139`) and `DragItem`'s destroy-old
  branch (`:3141–3156`, with the `Forgot to call ReleaseDraggedItem when leaving
inventory (item {} destroyed)!` warning) — and the test pins both, including
  that the JS `dispose()` override runs its own body **before** `super.dispose()`
  so the C++ destruction order (derived → `~ControlDragOp` → `~DragOp`) holds.
- **`GEM_MB_MENU` resets the action bar** (`Window.cpp:579–592`): in upstream's
  shared `default:` arm a press that resolves to no subview is retargeted to
  `target = this` and a press on a disabled subview is absorbed with
  `return true`, and **both** call `core->ResetActionBar()`
  (`Interface.h:723–727`) — right-clicking empty window chrome, or a greyed-out
  control, drops a queued action and returns the bar to the standard row. The
  action button never resets. The engine cannot reach the host's action state,
  so the reset is the thin seam `this.manager?.services?.resetActionBar?.()`
  (same pattern as `GameControl.js:504/1150`); `apps/game/gui-window.js` fills
  both `WindowManager` service bags with `eng.resetActionBar()`, and `boot.js`
  defines it once — `ActionLevel = UAW.STANDARD` + `EF_ACTION` — and also exports
  it. Deleting `FormationPreset` alongside it is a port addition for the host's
  action-bar projection. `Window::DispatchMouseDown`
  (`Window.cpp:388–401`) now runs its whole tail for that retargeted press
  (raise the window only for `GEM_MB_ACTION`, `TrySetFocus(this)`,
  `trackingView = this`, `dragOrigin`), which is why a right-press on empty space
  tracks the window and releasing it dispatches nothing (`:410–412`).
- **Deviations recorded:** the reset sits in the port's `MouseDown` case rather
  than in a shared `default:` arm — for `GEM_MB_MENU` the behavior is identical
  and the null-target/disabled handling of the other event types already lives in
  their own cases (`Window.js:421–431, 513, 533–537`). `Interface::ReleaseDraggedItem`
  also does `GetGameWindow()->SetCursor(nullptr)` upstream; the JS host projects
  the drag sprite at the pointer instead, so there is no cursor to clear (rule 5).
  `boot.js` additionally clears `FormationPreset`.
- **Still unported here:** the upstream `SetCursor`/`IE_CURSOR_SWAP` registry
  half of the drag cursor, and the last gap r1055 named — the
  `InventoryCommon.py`/`GUICommonWindows.py` call sites that consume
  `DragItem`/`DropDraggedItem`/`IsDraggingItem` from GUI scripts.

## 2026-11-24 — The engine is declared browser-ignorant: purity guard, comment sweep, and the hint/cursor law (r1057)

- **Owner directive (binding, 2026-11-24):** "get rid of all native html divs/tooltips and use as
  much of original engine code as possible … get rid of dom related hacks as much as possible …
  our target is to have 1 to 1 gem rb engine code ported with as little changes/differences as
  possible, all other improvements like external tooltips or text rendering in 4k will be added and
  implemented later by overriding some parts on proven 1 to 1 correctly ported engine code … the
  ported universal js engine should have no references to dom or know about its existence (later we
  may run the same engine to render all game to native vulkan for example, without any browser
  stuff; so only filesystem/drawing/mouse and kb events are externally replaceable, while the
  engine itself should be purely independent and universal)."
- **Codified as AGENTS.md rule 13** ("1:1 port first — host conveniences never stand in for engine
  mechanisms": no host stand-in, platform-boundary differences live in `@grb/platform-*` or a
  one-line cited host seam, port order is port upstream → make it the visible path → **delete the
  stand-in**) **and rule 14** ("the engine knows nothing about the browser": the replaceable
  boundary set is **closed** — video/drawing, audio, mouse + keyboard, filesystem, time, plus the DI
  seams standing in for `core->` — everything else is engine logic; host vocabulary is banned in
  engine comments too, write "the host"). The "Rendering layer split — pixels vs DOM" section now
  opens by declaring itself a description of the **interim host**, not the target, and the UI
  strategy paragraph says polish is layered by **overriding** the proven port.
- **Enforcement:** new `scripts/engine-purity.mjs` (`npm run check:purity`, now part of `npm run
check`) scans every `packages/engine/src/**/*.js` file. `error` (fails the gate) = a real
  dependency: `document.`, `navigator`, `localStorage`/`sessionStorage`/`indexedDB`,
  `addEventListener`, `elementFromPoint`, `getElementById`, `querySelector`, `innerHTML`,
  `classList`, `setAttribute`/`getAttribute`/`removeAttribute`, `aria-`, `requestAnimationFrame`,
  `userAgent`, `FileReader`, `URL.createObjectURL`, and `window.<browser member>` — `window` as an
  identifier stays legal because the GUI scripts name their window object exactly like the upstream
  Python does. `warn` = host vocabulary in prose (`DOM`, browser, Canvas2D, WebGL, Electron,
  IndexedDB, OPFS, HTML, CSS, aria).
- **Result of the first run:** 0 hard errors in 384 engine files — the engine has **never** called a
  browser API; every leak so far is (a) prose and (b) host-driven _behavior_. The 42 prose warnings
  were reworded (38 edits: "the browser …" → "the host …", "DOM mirror" → "interim host mirror",
  `RgbaCanvas`'s host list → "any GPU or CPU raster backend", `MemoryStream`'s "no synchronous file
  I/O in the browser" → "synchronous file I/O stays outside the engine"). The guard is now green at
  both severities and will keep it green.
- **Hint/cursor law dug and documented** (rule 10) into
  [`specs/interaction.md`](specs/interaction.md) § 8: `WindowManager::DrawMouse`
  (`core/GUI/WindowManager.cpp:476–497`) puts the hint **centered on the pointer** by design
  (`Tooltip::Draw` `core/GUI/Tooltip.cpp:109–130`), lifts it only for `ONSCREEN_TEXT` (`:486–490`,
  `Interface.cpp:1446` — BG2 unset), and **does not draw the arrow at all while a text hint is up**
  (`:492–495`, the single `DrawCursor` call site) — the unrolling scroll is the pointer visual then.
  `DrawCursor` (`:499–527`) = `MOUSE_NO_CURSOR` guard, sprite priority gameWin → hoverWin →
  `CursorMouseDown`/`CursorMouseUp` (statics `WindowManager.h:45–46` ← `Interface.cpp:1222–1223`),
  grey via `IsDisabledCursor()`; `DrawTooltip` (`:531–585`) = `MOUSE_NO_TOOLTIPS`, `TooltipTime`,
  delay only while empty, `DS_TOOLTIP` once per reset, clamp `+16/+11` with the y-bound `halfW`
  quirk. This is the answer to "why is the hint rendered under the cursor and unreadable": upstream
  never shows both, our interim host painted its own arrow over its own `title=` hint.
- **Stand-ins to delete, in order:** (1) port `WindowManager::DrawMouse`'s cursor rule +
  `DrawCursor` and the `SetCursor`/`IE_CURSOR_*` registry behind it, then drop the host cursor
  canvas (`apps/game/main.js` `drawCursor`/`cursorCanvas`); (2) port `View/Window/Button::TooltipText`
  and put the tooltip on the engine's own HUD surface (upstream composites a screen-sized `HUDBuf`
  last, `WindowManager.cpp:700–730`), then drop `gui-window.js`'s `title=`/`aria-label`; (3) move GUI
  rendering onto the engine surface so it is not hidden behind DOM chrome.
- **Behavioral leaks the guard cannot see** (audit backlog, all in engine files, all conveniences for
  a host that has no keyboard focus / loses pointer capture — each needs an upstream verdict):
  `GameControl.js:1301` clickable-region outline, `Button.js:683` + `Slider.js:137` keyboard-focus
  paths, `Window.js:591` `cancelPointerTracking()` (already recorded in r1055 as having no upstream
  equivalent), `SaveGameIterator.js:146,234` host call-order guards, `PathFinderScheduler.js:198`
  worker serialization, `Button.drawImage`/`ScrollBar.drawImage` (`@deprecated`, kept only while the
  interim host mirror calls them), and the GUIScript-side conveniences in `GUISAVE.js:58`,
  `MessageWindow.js:141`, `ActionsWindow.js:370`, `GUIRECCommon.js:141`, `GUIOPT.js:203`.

## 2026-11-24 — round 1058: the cursor becomes engine pixels; the host stops painting it

**Why.** r1057 documented the hint/cursor law but left the arrow on the host side: `apps/game/main.js`
painted a DOM cursor canvas from `eng.getGameCursor(surface, down)`, so the browser arrow and the (future)
engine arrow were two different decisions — precisely the bug behind the owner's complaint that the hint
"gets unreadable". Rule 13's order says: port upstream's mechanism, make it the visible path, delete the
stand-in. This round is that whole loop for the cursor.

**Engine.**

- `WindowManager::DrawMouse` (`core/GUI/WindowManager.cpp:476–497`) re-ported faithful: `cursorPos` and
  `tooltipPos` both copied from `EventMgr::MousePos()`, the PST lift gated on `HasFeature(ONSCREEN_TEXT)`
  through the `getGameControl` seam, and the law `if (tt.textSize.isZero() || hasFeature(ONSCREEN_TEXT))
drawCursor(cursorPos);` (`:492–495`) — the arrow only while the hint has no text.
- `WindowManager::DrawCursor` (`:499–527`) ported: `MOUSE_NO_CURSOR` return; priority
  `gameWin->View::Cursor()` → `hoverWin->Cursor()` → `EventMgr::MouseDown() ? CursorMouseDown :
CursorMouseUp`; the upstream `assert(cur)` (`:519`) becomes a logged refusal (rule 12) so a missing
  cursor pack cannot take the frame loop down; `hoverWin->IsDisabledCursor()` blits
  `GREY | BLENDED` over `ColorGray`, else `BlitSprite`.
- The statics `CursorMouseUp`/`CursorMouseDown` (`WindowManager.h:45–46`) live on the ported class,
  assigned by `Interface::LoadSprites`.
- `Interface::LoadSprites` (`core/Interface.cpp:1192–1224`) ported as `loadSprites` in `core/Interface.js`
  behind the `{cursorResref, bamFactory, imageSprite}` seam (the `MainCursorsImage` ini value,
  `:1515`): BAM → one sprite per cycle at `GetFrame(0, i)`; non-BAM → `<resref>NN` until 99 or first miss;
  `< IE_CURSOR_WAY` (46) throws upstream (`:1219–1222`). `boot.js` now calls this instead of its own
  ad-hoc cursor loader; the PST ground circles (`:1226–1243`) stay skipped.
- `GameControl::SetTargetMode` (`core/GUI/GameControl.cpp:2650–2658`) now installs the action cursor on
  the portrait window (`getWindow(0, "PORTWIN")` → `setCursor(getTargetActionCursor(mode))`, the alias from
  `PortraitWindow.py:262`), so target modes reach the pointer through `DrawCursor`'s priority chain like
  everywhere else. The old header deviation ("SetTargetMode's cursor update is injected") is retired.

**Host (stand-ins deleted).** `apps/game/main.js` loses the cursor canvas, the `pointer` tracking, the
`elementFromPoint` surface pick and `drawCursor()` (56 lines); `style.css` loses `.game-cursor` and the
`has-game-cursor` toggle, and the game canvas carries `cursor: none` so the browser arrow does not double
the engine arrow. DOM chrome panes keep the browser arrow — they are the host's own UI, not engine windows,
until CHUI moves them onto the engine surface (`WindowManager::DrawWindows`, `:700–730`).

**Deviation recorded.** `boot.js getGameCursor(surface, mouseDown)` stays as a read-only seam for the
interim DOM roster/action-bar panes only; its JSDoc now says so and it retires with those panes. It is not
the game surface's cursor path anymore.

**Pinned.** `packages/engine/test/gui-cursor.test.js` (12 tests): arrow drawn while the hint is empty and
not while a text hint is up (`:492–495`, including the frame where the hint first appears — `DrawMouse`
decides before `DrawTooltip` fills the text in, `:492–496`); `MOUSE_NONE` / `MOUSE_NO_CURSOR`; the
gameWin → hoverWin → pressed/released priority; `IsDisabledCursor` greying; the no-art refusal;
`loadSprites` BAM and `<NN>` paths, the fatal shortfall, and table rebuild on re-entry; `View::Cursor` as
the override slot; and `SetTargetMode` installing/clearing the cursor on an aliased `PORTWIN`.

**Behavioral note for the owner.** With the clock frozen a tooltip does not re-arm (`DrawTooltip` only
resets when `TooltipTime + delay` changed, `:544–555`); live events advance `GetMilliseconds()` so this
never shows — the test advances the clock to stay honest.

## 2026-11-24 — round 1059: the ornate window frame is engine pixels (DrawWindowFrame + WinFrameEdge)

**Why.** The CHUI window stack was complete except for one inert flag: `drawWindows` computed
`drawFrame` but never consumed it, because `WindowManager::DrawWindowFrame` had never been ported
(the r1022-era deviation note in `WindowManager.js`). CHUI windows draw their own chrome, so this is
not about the game's main HUD — it is the mechanism upstream uses for framed windows (`MessageBox`-style
pop-ups, the load screen) and it gates nothing else. Porting it removes the last "flag tracked but
inert" in the GUI composition path.

**What was dug.** Upstream never used a `WINF*` family — the frame art is **`STON`**:
`WinFrameEdge` (`core/GUI/WindowManager.cpp:764–802`) builds `STON` + `08` (800 ≤ screen.w < 1024) or
`10` (w ≥ 1024) + `L`/`R`/`T`/`B`, loads it as an `ImageMgr` resource
(`gamedata->GetResourceHolder<ImageMgr>(refstr)->GetSprite2D()`, `:796–799`) and caches it in the
manager's `winframes` map (`WindowManager.h:83`), **caching misses too** so a screen without frame art
probes once. The map is per-instance, not static, because sprites must be released before the video
driver is unloaded. Upstream's own TODO (probe `CSTON<width><height>` custom art) is carried as a comment.

`DrawWindowFrame` (`:588–618`) drops the screen clip and blits the four edges onto the **current**
buffer — in `DrawWindows` that is the HUD buffer, pushed after all window buffers (`:693`) — because the
window buffers have no room for the frame and it must be drawn once per frame for all windows
(`:589–593`). Geometry (`:605–617`): `v_margin = (screen.h − left.h)/2`,
`h_margin = (screen.w − left.w − right.w − top.w)/2`; left `(h_margin, v_margin)`, right
`(screen.w − right.w − h_margin, v_margin)`, top `(h_margin + left.w, v_margin)`, bottom
`(h_margin + left.w, screen.h − bottom.h − v_margin)`. It assumes right/left share height and top/bottom
share width, and that all four load or none do (`:600–601`).

The `drawFrame` decision (`:658–690`): set by a non-borderless **modal** (`:670`) or by any other visible
non-borderless window smaller than the screen in either axis (`:686–689`) — a window as big as the screen
needs no frame. `frame_flags` comes from the modal shadow: `ModalShadow::Gray` → `HALFTRANS` (`:700–703`),
and reaches all four edge blits.

**Port.** `WindowManager#winFrameEdge(edge)` + `WindowManager#drawWindowFrame(video, flags)` in
`core/GUI/WindowManager.js`, the `#winFrames` cache field (`winframes`, WindowManager.h:83), and the real
call site replacing the inert comment. The resource load goes through the existing `getImageMgr` DI seam
(same shape as `GameData.getAnySprite`'s ImageMgr fallback, `GameData.cpp:296–308`); the host wires it to
`cache.peekImageMgr` in both CHUI window stacks' service bags. Upstream's silent miss becomes a logged
WARNING naming the resource (rule 12), still cached so it is logged once.

**Pinned.** `packages/engine/test/gui-windowframe.test.js` (5 tests): the width→`STON`/`STON08`/`STON10`
family, the four-edge margin math on an 800×600 screen, clip dropped before the blits, `HALFTRANS`
pass-through, cache behavior for hits and misses, and the `drawFrame` decision end-to-end through
`drawWindows` (borderless → none; framed smaller than screen → four edges; full-screen framed → none;
modal Grey shadow → shadow rect + `HALFTRANS` edges).

**Deviation retired.** `WindowManager.js`'s drawWindows doc no longer claims DrawWindowFrame is
unported, and `gui-draw-chain.md` § "Window / WindowManager composition" now states the frame law
(replacing the stale "WINF*" bullet).

## 2026-11-24 — round 1060: the thieving flow re-read against the oracle — what is ported, what is unwired

**Why.** The owner asked how pickpocketing/lockpicking are _expected_ to work. Re-read the
oracle end to end (`Actions.cpp:4647–4790`, `Highlightable.cpp:171–213`,
`GameControl.cpp:1349–1499,1819–1850,2276–2300,2650–2658`, `Door.cpp:327–341`,
`Container.cpp:64–78`, `Interface.cpp:832,878–882`) and checked every link against this port.

**Verdict on the mechanics.** Already ported and pinned — `specs/thieving.md` holds the law
(distance 10 approach, `ppbehave`/`sltsteal`, the `RandomNumValue` slot choice, the AD&D
`skill − tgt + LuckyRoll(1,100)` vs DC (default 50) branch, the gold quirk, noticed-attempt
→ cure invisibility + hostile/trigger, XP; and for locks `difficulty == 100` unpickable,
the deterministic BG2 `IE_LOCKPICKING < difficulty` compare — no roll at all — versus the
3E `×7 + DEX` percent, `DS_PICKFAIL`/`DS_PICKLOCK`, `picklockfailed`/`unlocked` triggers,
`ResetTargetMode`, `XP_LOCKPICK` shared). No behavior change was needed.

**What was missing from the docs.** The chain that makes a target mode _legible_, i.e. how
`lastCursor` becomes a sprite on screen: the game window is the hovered window over the world
(`NextEventWindow` returns `gameWin` when nothing else is hit, `WindowManager.cpp:394–397`),
`DrawCursor`'s qualified `gameWin->View::Cursor()` bypasses `Window::Cursor()` on purpose so
only drag art trumps, and the mode cursor arrives through
`Window::Cursor()` → `hoverView->Cursor()` → `GameControl::Cursor()` → `core->Cursors[]`
— which works only because `Interface::EnterGameWorld` attaches the GameControl **as a
subview of the game window** (`Interface.cpp:878–882`, torn down at `:832`), and the grey
"illegal target" state rides `Window::IsDisabledCursor()` → `GameControl::IsDisabledCursor()`.
Written into `specs/thieving.md` § "How the Pick-mode cursor reaches the pointer".

**Gaps found (recorded, not fixed).** `GameControl` is not a `View` subclass in this port and
nothing performs that attach, so the world shows the default arrow instead of
`IE_CURSOR_PICK`/`LOCK`/`LOCK2`/`TRAP`/`STEALTH|GRAY`; and the mode cannot be armed from the
mouse at all — the CHUI action bar is composited but receives no pointer events (the host
only calls `renderGuiWindow`), while the interactive bar is the DOM one
(`apps/game/ui/gameui.jsx:968+`), which has quick weapons, items and spells and no Thieving
button. Both are the
same GUI-on-the-engine-surface problem; filed as boot-plan "Next moves" item 7 rather than
patched with a DOM shortcut (rule 13).

## 2026-11-24 — round 1061: the spellbook's data path lands — the GemRB spell bindings, their two identity overloads, and the Spellbook.py module home

The report that "the spellbook UI/window implementation is completely missing" was true, and
the dig showed _why_ at two levels: no `GUIScripts/GUIMG.js`/`GUIPR.js` window script exists,
and the GUIScript bindings those scripts read and write through were never ported either —
`GUIScript.js` had `spellCast`, `setupQuickSpell` and `setSpellIcon`, but nothing for
GetKnown*/GetMemorized*/Memorize/Unmemorize/Remove. A spellbook window built on an absent data
path would have been a DOM ghost, so this round landed the path first.

**The bindings (GUIScript.cpp:8094–8313, 8613–8760).** Ported as `getMemorizableSpellsCount`,
`getKnownSpellsCount`, `getKnownSpell`, `getMemorizedSpellsCount`, `getMemorizedSpell`,
`removeSpell`, `memorizeSpell`, `unmemorizeSpell` on the port's `(gs, actor, …)` binding
convention (the caller resolves the actor, so no `GET_ACTOR_GLOBAL` seam). Three laws the
spellbook depends on and that a re-derivation would have got wrong:

- `GetKnownSpellsCount` / `GetMemorizedSpellsCount` treat **`Level < 0` as a different query**,
  not a clamp: known sums levels 0–8 (:8198–8204); memorized asks either the castable-spell
  cache size or the whole-book count (:8270–8277).
- The cache-size branch goes to `GetSpellInfoSize`, whose `type` argument is a **book-type
  bitfield** (`1 << seh.type`, Spellbook.cpp:984–1004), so passing the value
  `IE_SPELL_TYPE_WIZARD` (1) selects level-0 _priest_ entries. Pinned deliberately, because
  GUIMG only ever passes `level >= 0` and the trap is one refactor away.
- `MemorizeSpell` resolves the **known spell at index** (not the resref) and forces
  `enabled = 1` for the innate book — "memorisation defaults to depleted" (:8707–8713), with
  the IWD2 variant keyed off `GFFlags::HAS_SPELLLIST` and `IE_IWD2_SPELL_INNATE` (8).

**Two identity overloads were missing from `core/Spellbook.js`.** Upstream's write bindings act
on the _object_ the query returned: `RemoveSpell(const CREKnownSpell*)`
(`Spellbook.cpp:374–387`) and `UnmemorizeSpell(const CREMemorizedSpell*)` (`:765–780`) erase
that one entry (plus its memorizations, for the known-spell form) and return success. The port
had only the resref overloads, which clear **every book holding the resref** — a real
behavioral difference for a dual-class/sorcerer book that knows the same spell on two levels.
Landed as `removeKnownSpell()` / `unmemorizeKnownSpell()`, and the test pins the difference:
the index form leaves the level-1 known entry and its memorization standing.

**`GUIScripts/Spellbook.js` becomes the module's one home** (rule 13: upstream structure first,
and Spellbook.py is the upstream home of the spellbook helpers the windows and the action bar
share). Ported so far: `isSorcererBook` (Spellbook.py:688–690, CLSSKILL `BOOKTYPE` bit 1) and
`hasSorcererBook` (`:691–705`, `"*"`/unresolved row → 0, else the BOOKTYPE value when it marks
a sorcerer book) — the predicate that decides whether BG2:EE opens the mage page or the
sorcerer charges page. The aggregation/learn families (`:32–190`, `:192–463`, `:464–687`,
`:706–928`) stay pending, and `ActionsWindow.js` still carries its own `SetupSpellIcons` copy
until this module grows the real one.

**`GUICommon.js` picked up the three helpers GUIMG calls** (GUICommon.py:99–116, 734–739):
`cantUseSpellbookWindow` (CLSSKILL `MAGESPELL`, or both priest columns, is `"*"`; IWD2 never
disables the book), `getGuiSpellButtonCount` (24 on HOW/BG2:EE, 20 elsewhere) and
`adjustWindowVisibility` (the book window stays on screen but disabled unless the selection is
a live `GA_SELECT | GA_NO_DEAD` target).

**Deviations recorded.** The bindings return JS booleans where GemRB returns `PyLong` 1/0 —
the callers use truthiness, and `removeSpell`'s resref form passes the core's `knowSpell()`
boolean through; only `MemorizeSpell`'s `enabled` parameter became a local (`usable`) because
the linter rejects parameter assignment. Semantics unchanged.

**Still missing for the window itself (filed, not stubbed).** `GUIMG.py` is a 839-line script
whose BG2 core is Toggle/Init/Update + level navigation + the spell-info, unmemorize and
remove confirmation windows (`:36–418`); the contingency/sequencer half (`:420–839`) is a
BG2:EE-only feature set. Before it can be ported the CHUI control seams it leans on must
exist: `SetVarAssoc`, `SetValue`/`Value`, `MakeDefault`, `MakeEscape`, `DeleteControl` and
`SetPos` are absent from `core/GUI/{Button,Window}.js`, and the CHUI panes still receive no
pointer events, so a book that paints cannot be clicked. Both are the same
GUI-on-the-engine-surface problem as boot-plan item 7; no DOM shortcut was taken (rule 13).

Pinned by `packages/engine/test/gui-spellbook.test.js` (8 tests). Ledger:
`core/Spellbook.cpp` notes + `plugins/GUIScript/GUIScript.cpp` notes.

## 2026-11-24 — round 1062: GUIMG.js — the mage spellbook page, its slots and its confirmations

With r1061's data path in place, `GUIScripts/GUIMG.js` could be ported for real: the GUIMG
winpack's book page (`InitMageWindow` GUIMG.py:49–141, `UpdateMageWindow` `:143–233`), the
level navigation (`:255–281`), the spell-info modal (`:283–312`) and the memorize /
unmemorize / remove-confirm writes (`:314–418`), plus `ToggleSpellWindow` (`:36–47`) which
picks the mage or sorcerer page from `Spellbook.HasSorcererBook`. `GUIPR.py` (priest) is the
same shape and lands next.

**Laws the port now owns:**

- The memorized slot row is twelve buttons `3..14`, each `SPELFRAM`-framed, `LOCKED`,
  un-animated, and `SetVarAssoc("Memorized", i)` — and it is the _binding_ that carries the
  slot index into `btn.Value`: `Control::BindDictVariable` (`Control.cpp:179–196`) blanks the
  var name, sets the range, **`SetValue(val)`**, then installs the name. The fake control in
  the test had to mirror that law for the unmemorize path to address the right slot.
- Depletion decides the click: a spent copy (`Flags != 0`) opens the "are you sure" window
  (`:175–178`), an unspent one unmemorizes straight away, and only the spent one loses its
  border (`EnableBorder(0, Flags == 0)`, `:181`).
- Empty slots split at the memorizable count: usable below it (`IE_GUI_BUTTON_NORMAL` = 0),
  picture-less at or above it (`:184–187`).
- BG2 sorts the book by _resolved name_ but each button carries the **book index**
  (`SetValue(knownSpells[i][1])`, `:214`) so `RemoveSpell` can address the entry; display
  order and data order are deliberately different.
- BG2:EE re-lays the 4×3 grid along the bottom of the book (`:106–124`, `width = 54 + 8*(1+sorcerer)`,
  `y = 644`, `NO_IMAGE` because "the bam isn't centered, so let's cheat") and deletes the
  leftover slot/sorcerer/label controls (`:126–131`, including the label at `0x10000000 + 51`).
- The spell-info modal shows **erase** only for a book spell (`kind == "Memorized" or Sorcerer`
  kills the button, `:294–299`); `kind` is upstream's `Button.VarName` and the port passes the
  explicit `"Memorized"` at the two sites that bind that name — the comparison is identical.
- `View_SetText` (`GUIScript.cpp:1391–1397`) accepts a StrRef _or_ literal text; the name
  label feeds it `GetPlayerName(pc, 0)` which is already a string, so the port's text helper
  resolves numbers and passes strings through.

**Pending in this file, not stubbed (rule 13):** the EE contingencies button (`:61–78`, needs
a `GemRB.CountEffects` binding doing name→opcode lookup) and the whole contingency / sequencer
/ spell-list-exclusion half (`:420–839`).

`SetPos` and `MakeDefault`/`MakeEscape` turned out **not** to be engine bindings at all: they
are `GUIClasses.py:118–121, 346–350` wrappers — `GetFrame`/`SetFrame` and
`SetHotKey(GEM_RETURN/GEM_ESCAPE)`. The port expresses them with `View.setFrameOrigin` and
`setHotKey`, matching what `GUIMA.js:327–335` already does.

Pinned by `packages/engine/test/gui-spellbook-window.test.js` (7 tests) on a recording
CHUI-window stand-in — the window scripts stay testable headlessly, and the stand-in mirrors
the real `setFlags`/`bindDictVariable` semantics rather than shortcutting them. What the
player still cannot do is click it: the CHUI panes receive no pointer events (boot-plan item 7).

## 2026-11-24 — round 1063: authored-window key guard restored; host Close shortcut deleted; engine vocabulary swept

The CHU input audit found one concrete `Window::OnKeyPress` divergence. GemRB
checks `View::IgnoreEvents` first and returns `false` before Escape, root scrolling,
or the event-proxy fallback (`core/GUI/Window.cpp:673–695`). The port checked Escape
first, so a directly dispatched key could close an event-ignoring authored window.
`Window.onKeyPress` now follows the upstream order and logs the ignored key at DEBUG;
`gui-control-window.test.js` pins that neither the Closed handler nor the proxy runs
until the flag is cleared.

The host also projected an invented floating **Close** button outside the authored
CHU layout for inventory, record and options windows. It duplicated engine-owned
Escape/authored close behavior and was not a GemRB control, so its creation, modal
disable bookkeeping, pointer exclusion and CSS are deleted. Authored controls and
the engine key path remain the only close routes.

The universal-engine vocabulary sweep removed the last explicit storage API name
from `MainLogger.js` and the platform-specific renderer name from `Video.js`;
engine source now describes persisted configuration and the injected host video
plugin without naming a browser implementation. `gui-draw-chain.md` is corrected
to the r1022 back-buffer coordinate law (window-local drawing, screen-space events),
the r1059 ported window frame, and the r1024 TextEdit caret instead of retaining
superseded direct-to-screen claims.

## 2026-11-24 — round 1064: GUIPR.js — the priest spellbook replaces the host panel; spell-info event proxies corrected

`GUIScripts/GUIPR.js` now mirrors `GUIPR.py:26–320`: the seven level radios
(`55..61`), twelve memorized slots (`3..14`), known-spell row (`27..50` on
BG2:EE), paging, memorize/unmemorize writes, spell information and the two
confirmation functions. `apps/game` opens it from authored menu control 6 through
`togglePriestWindow`; the temporary spell-panel dispatch is deleted. The port is
exported beside the mage window and uses the existing top-window loader for pause,
focus and HUD restoration.

**Laws pinned:**

- BG2:EE re-lays the twelve slots in three four-button rows at `y = 644`, width
  62, `x = 100 + row * 248 + col * 62`, and applies `NO_IMAGE` because the authored
  frame is not centered (`GUIPR.py:61–68`). The first usable empty slot loses that
  flag during repaging; slots at or above the memorizable count regain it.
- A spent memorization (`Flags != 0`) opens the shared confirmation, which copies
  the slot index into its Remove button; a ready copy unmemorizes immediately.
  Return is the default action, Escape cancels, and success plays `GAM_44` plus
  the flash animation (`:175–184,270–308`).
- BG2/EE sorts known spells by resolved spell name, but each button uses
  `SetVarAssoc("Memorized", originalBookIndex)` so memorize still addresses the
  unsorted book (`:130–163`). Sorcerer-book actors hide and disable all twelve
  slots; classes with neither priest spell column disable the window.
- Priest spell information is the authored `GUIPR` modal with Back, icon, name and
  description. `OpenPriestSpellRemoveWindow` and `OnPriestRemoveSpell` remain dead
  upstream paths; the latter's button-as-window argument quirk is preserved.
- Both mage and priest information windows now call `Window.SetEventProxy(Text)`,
  not `Icon.SetEventProxy(Text)` (`GUIPR.py:217`, `GUIMG.py:310`). This follows
  `View::SetEventProxy` through the text area's existing proxy chain to its
  scroll view. All six modal load failures in the two scripts now log their pack,
  window id and caller instead of returning silently (rule 12).

`gui-spellbook-window.test.js` now covers both books with nine new priest pins
and the corrected mage proxy. Its stock BG2:EE integration opens both packs from
the real `GUIW10` menu controls, verifies their authored layouts, live known-spell
actions, tooltips, spell-info modal/event proxy, mage-to-sorcerer repaging, pause
state and HUD restoration. `chu-parse.test.js` also parses the demo's real `GUIPR`.
The broader live-pointer limitation for authored CHU panes remains recorded in the
boot plan; no host-side stand-in was retained.

The full gate also exposed two stale GUI test doubles: the container interaction
pin expected an unmatched press to be dropped, but `NextEventWindow` deliberately
falls back to the game window (`WindowManager.cpp:457–461`, documented in
`specs/thieving.md`); the window-position video double lacked the draw stack's
`popDrawingBuffer`. The demo's real-container boot fixture also lacked the
logger's `event` hook now used by `boot.js` event dispatch. These pins now
assert/model the established engine contracts.

## 2026-11-25 — round 1065: the authored journal page opens from the HUD; the native title= hint retires

**Journal wiring (rule 13, stand-in deleted).** `GUIJRNL.js` was already
engine-complete (journal bindings r1040, fake pins in `gui-journal.test.js`), but
the HUD stood it in with `hud.invoke("journal")` — an unmapped row that only
logged a warning. Now the authored page is the visible path:
`apps/game/gui-window.js` routes keymap row `GUIJRNL.ToggleJournalWindow` to the
engine `toggleJournalWindow`, `windowServices` gains the seams GUIJRNL.py needs
(`getGameVar`, `getJournalSize/Entry`, `setJournalEntry`, `hasResource`,
`isTOB` per `GameCheck.py:65–66`), menu control 2 and the Journal hotkey open
`GUIJRNL:2` on the HUD's own WindowManager, and `menuActions.journal` calls
`hudCanvas.toggleJournal()`. The host journal drawer remains only as the interim
debug log, not the journal UI.

**Pressed-button law.** `CreateTopWinLoader`'s closure takes the pressed option
button (`GUICommonWindows.py:176–229`): the button gets `ButtonState.SELECTED`
and `OPTBTN` records its id, restored by `TopWindowClosed`. `GUIJRNL.py` declares
`ToggleJournalWindow()` with no arguments, but `Interface::RunFunction` hands the
button through (`GUIScript.cpp:RunFunction` button parameter), so the engine
signatures accept an optional button exactly like GUIMG/GUIPR.

**Native tooltip stand-in retired.** The `title=` hint on CHU icon buttons is
gone (rule 13): hover motion reaches `WindowManager::NextEventWindow` engine-wide
(the window-level mousemove tap sets `hoverWin`), so `DrawMouse`/`DrawTooltip`
(`WindowManager.cpp:476–497, 531–585`) raise the authored tooltip and hide the
cursor while it is up. `aria-label` stays — it is the host's own accessibility
API (rule 6), not a visual hint. The overlay preview's own `pointermove` dispatch
stays capture-only: the window-level tap already delivers one motion event per
frame; a second per overlay would double the tooltip clock (`WindowManager.cpp:442–467`).

**Live EE pin.** `gui-journal.test.js` gains the stock BG2:EE integration: the
authored page opens paused behind the top-window law, the HUD declutters,
`OPTBTN` records control 2, `WIN_JRNL` aliases the page, the chapter label and
entry `TextArea` exist, and toggling again restores pause, HUD visibility and the
button's unpressed state.

**Fixture note (rule 11 dig).** `Game::SelectActor` gates on
`validTarget(GA.SELECT | NO_DEAD)` (`Game.cpp:SelectActor`); a party fighter
created outside a loaded area fails that gate while a cleric selects, so
area-less GUI fixtures use `selectPCSingle` (the party-slot path), which works
for both. In the live host the area is loaded and the world selection path is
normal.

## 2026-11-25 — round 1066: the authored map page opens from the HUD menu button

**Map wiring (rule 13).** Keymap row `GUIMA.ToggleMapWindow` now opens the
authored `GUIMAP:2` page on the HUD's WindowManager instead of the host's
`hud.invoke("map")` warning stand-in. Menu control 1 and the Map hotkey drive
`toggleMapWindow(windowServices, btn)`; `menuActions.map` calls
`hudCanvas.toggleMap()`. `windowServices` gained the two GemRB bindings GUIMA.py
needs: `RevealArea` (`GUIScript.cpp:10042–10054` — `ExploreMapChunk` on the
**current area's searchmap**, not a worldmap fog trick) and `SetMapnote`
(`GUIScript.cpp:9845–9862` — add a note when text is present, remove it when it
is empty), both reaching `Map.exploreMapChunk`/`addMapNote`/`removeMapNote`; a
missing current area logs instead of silently returning (rule 12).

**Pause law dug (rule 11).** `GUIMA.py:170`'s `ToggleMapWindow` omits the
`CreateTopWinLoader` pause parameter while `GUIJRNL.py:253` passes `True`: the
map page disables the game window and declutters the HUD but does **not** pause
the game. The live pin asserts exactly that; the earlier draft assumed pause and
failed against the oracle-derived behavior.

**Pressed-button law.** Same as r1065: `toggleMapWindow`/`openMapWindow` accept
the optional pressed button that `Interface::RunFunction` hands through, so the
`OPTBTN`/`SELECTED` state and the `TopWindowClosed` restore match the authored
menu law (`GUICommonWindows.py:176–229`).

**Map control law.** `InitMapWindow` replaces CHU control 2 with the engine
`MapControl` view via `ReplaceSubview` (`GUIClasses.py:145–158`,
`GUIScript.cpp:1984–2116`); mouse-up publishes the clicked cell into the GUI
dictionary as `MapControlX`/`MapControlY` (`MapControl.cpp:199–208`) for
`RevealMap`/note placement — the pin drives `onMouseUp`, not a synthetic
`performAction`, because the publish is the mouse-up path.

`gui-guima.test.js` gained the stock BG2:EE integration: page opens from the
real `GUIW10` menu control, `WIN_TOP` is `GUIMAP:2`, the map view replaces
control 2, the note label starts empty, mouse-up records the cell, and toggling
again restores visibility, the game window and the unpressed button.

## 2026-11-25 — round 1067: the authored options page pauses behind the top-window law

**Options wiring (rule 13).** `GUIOPT.ToggleOptionsWindow` was a host
`hud.invoke("options")` warning row; it now calls the engine
`toggleOptionsWindow` — `GUIOPT.py:104–105`'s `CreateTopWinLoader(2, "GUIOPT",
ToggleWindow/OpenWindowOnce, InitOptionsWindow, None, True)` — so the authored
`GUIOPT:2` page opens paused, disables the game window, declutters the HUD and
records `OPTBTN`, with `bindOptionsWindow` binding Load/Save/Quit and the three
pane buttons. The HUD's menu control 7 and the Options hotkey drive it;
`menuActions.options` routes through `hudCanvas.toggleOptions()` (the interim DOM
harness keeps the fallback for runs without the HUD canvas).

**Option seams.** `windowServices` gained the gameplay dictionary seams
`getOption`/`setOption` (`GUIOPTControls.js:40,46` — the dictionary variables,
boot restores persisted values) plus thin host boundaries for Load/Save/Quit and
the config save on pane close (`GUIOPT.py:286–292`; browser storage and page
reload are platform boundaries, so they stay one-line seams).

**Difficulty-lock law moved into the engine (rule 11).** The old
`svc.isDifficultyLocked()` seam was a host-vocabulary guess; the upstream law is
`GUIOPT.py:310–313`: if `GetVar("Nightmare Mode") == 1` the Difficulty slider is
disabled. Engine code now reads that dictionary variable directly.

**Scripting-alias hygiene in tests.** `ToggleWindow` resolves the pack alias
(`GUICommonWindows.py:279–291`), so a GUIOPT window left open by an earlier test
in the same process made the loader close the stale window instead of loading
the new one. The live pin closes the leftover alias first (`Window.cpp:38–39`
clears aliases on close); this is a test-process isolation note, not an engine
deviation.

`gui-options.test.js` gained the stock BG2:EE pin: the page opens paused from
the real `GUIW10` menu control, the Gameplay pane opens modally with its help
control, Done closes it and fires the config save, and toggling again restores
pause, HUD visibility and the unpressed button.

## 2026-11-25 — round 1068: the authored inventory page pauses behind the top-window law; the WIN_INV alias lands

**Inventory wiring (rule 13).** `GUIINV.ToggleInventoryWindow` was a host
`hud.invoke("inventory")` warning row; it now calls the engine
`toggleInventoryWindow` — `bg2/GUIINV.py:124–125`'s
`CreateTopWinLoader(2, "GUIINV", ToggleWindow/OpenWindowOnce, InitInventoryWindow,
UpdateInventoryWindow, True)` — so the authored `GUIINV:2` page opens paused,
declutters the HUD and updates slots on selection. `menuActions.inventory` routes
through `hudCanvas.toggleInventory()` (the DOM harness keeps its fallback without
the HUD canvas). `windowServices` gained the InventoryCommon seams: `getPC`,
`vars` (the shared GUI dictionary), `getWindow`, `refresh`, `inCombat`,
`useItem`, `setGlobal` and `openBag` (a thin host seam into the store flow; a
missing seam logs, rule 12).

**Alias law dug (rule 11).** `GUIINV.py:27` aliases the inventory window as
`WIN_INV`; the engine port had no alias, so `InventoryCommon.getWindow()` found
nothing and `updateSlot` crashed when the loader's selection handler ran before
`SetTopWindow`. `InitInventoryWindow` now calls `viewAddAlias(window,
"WIN_INV", 0, true)` and the host seam reads that alias — upstream's lookup
order, not a host workaround. The same pack-alias stale-window hygiene applies
to the live pin (closing a leftover alias from earlier tests,
`Window.cpp:38–39`).

**Action bar Thieving re-checked.** The authored bar already binds
`ActionThievingPressed` through `setupControls`' action row and
`SetActionIcon` handler resolution (`ActionsWindow.py:1245–1252, 1259–1321`);
`gui-hud.test.js` pins its tooltip. Boot-plan item 7's "no Thieving button"
claim was stale — the remaining bar gap is only the World Map travel pane
(`GUIWMAP:0`, which needs `Map::CreateMovement`).

`gui-inventory.test.js` gained the stock BG2:EE pin: the page opens paused from
the loader, the game window is disabled, the HUD declutters, the EE message text
area (control 64) and the locked paperdoll exist, the name label fills, and
toggling again restores pause, visibility and focus.

## 2026-11-25 — round 1069: the authored records page; CommonTables loads at the GUI-boot moment; mixed-column QueryField fixed

**Records wiring (rule 13).** `GUIREC.ToggleRecordsWindow` was a host
`hud.invoke("record")` row; the engine now ports
`GUIREC.py:218–219` (`CreateTopWinLoader(2, "GUIREC", ToggleWindow/OpenWindowOnce,
InitRecordsWindow, UpdateRecordsWindow, True)`) plus `InitRecordsWindow`
(GUIREC.py:33–74) and `UpdateRecordsWindow` (GUIREC.py:88–215): export/dual-class/
level-up eligibility states, locked portrait slot with `GetPlayerPortrait`,
`DisplayAC` (GUICommon.py:772–777) with the stylbonu style bonus
(GUICommon.py:778–793), HP labels with tooltips 17184/17378, the `%d/%02d`
strength form, stat colours from `GetStatColor` (GUIREC.py:234–241), class title,
race/alignment/gender labels, and the stat overview on PC change. Menu control 4
(Stats) and `menuActions.record` route through `hudCanvas.toggleRecords()`.

**CommonTables boot moment dug (rule 11).** `GUICommon.py:18` runs
`CommonTables.Load()` at module import — the engine had `loadCommonTables` but no
caller, so `getCommonTables()` stayed null and the record labels (race, class via
`ClassText`) silently answered empty. `boot.js` now calls it when the GUI facade
is assembled (its equivalent import moment), through the
`loadTable`/`hasResource`/`gameType` seam.

**Table law bug.** `Table.queryField(numericRow, "NAME")` passed the column name
straight to the numeric core overload and answered the table default (`-1`) — the
EE `racetext` NAME lookup for row 0 came back `-1` while `queryField("HUMAN",
"NAME")` worked. The wrapper now resolves a named column for numeric rows too
(upstream's overload pair takes both indexes; our callers mix them, documented in
`Table.js`).

**Capability shape.** Core ports return `{can, reason}`; `GUIREC.js` normalises
boolean-or-`{can}` seams (`capability`), so a `{can: false}` object no longer
reads as enabled. Host `windowServices` passes `.can` booleans plus
`combatDetails`.

**Facts dug:** a freshly created PC has `IE_ALIGNMENT = 0`, which matches no
`aligns` row (column 3 holds hex values like `0x22`), so stock records show no
alignment until the stat is real; `createPartyMember` classId 0 has no
`clastext` row (classes start at 1) — fixtures use classId 2 for a fighter.
The portrait background sprite (`NOPORTMD/NOPORTLG`, GUIREC.py:119–121) is not
ported: `Button::SetPicture` takes only the sprite (`Button.cpp:598`), so the
authored CHU control background shows instead — recorded deviation.

`gui-records.test.js` gained the stock BG2:EE top-window pin (pause, declutter,
SELECTED menu button, labels: name, AC, HP, STR, race, alignment, gender, class
title, stat overview, restore on toggle).

## 2026-11-25 — round 1070: the authored save screen on the HUD; the screenshot law lands (Video.h:169)

**Save wiring (rule 13).** `main.js` `onSave` no longer opens the host save
menu on the HUD path: `hudCanvas.openSaveWindow(gameVideo)` runs the engine
`openSaveWindow` — `GUISAVE.py:31–151` — on the HUD manager with the BG2 slot
rows already ported in `bindSaveWindow`. The host DOM save menu stays only as
the fallback when no HUD canvas exists.

**Screenshot law dug (rule 11).** `GemRB.GetGamePreview` (GUIScript.cpp:4537–4548)
is `WindowManager::GetScreenshotPreview` → `GetScreenshot(gameWin, 5)`
(WindowManager.cpp:734–762): draw the window without composition, read the
renderer target through `Video::GetScreenshot` (`Video.h:169`,
SDL20Video.cpp:732–754 — reads the buffer's texture or the display), then
`SpriteScaleDown`. Ported: `Video.getScreenshot` as the injected driver seam
(rule 12 logs when missing), `WindowManager.getScreenshot/getScreenshotPreview`,
and the canvas driver's `getScreenshot` (reads the buffer canvas or the display
canvas — the platform boundary, cited). `openSaveWindow` mirrors
GUISAVE.py:35–39 exactly: the game window is re-enabled only while the preview
is captured, then disabled again; the save screen never pauses (contrast with
the top-window pages, which pause).

`gui-save.test.js` gained a headless pin of the 1/5 preview scale law and the
stock BG2:EE HUD pin: preview captured once, game window disabled again, no
pause, empty slot row (15304), Save label (15588), the confirm dialog opening
with Done disabled until a name is typed, and Cancel closing both windows.

## 2026-11-25 — round 1071: the authored load screen on the HUD; the slot-row law is the visible path

**Load wiring (rule 13).** `loadButton.onclick` and the GUIOPT page's Load
button no longer open the host DOM load window on the HUD path: they call
`hudCanvas.openLoadWindow()`, which runs the engine `openLoadWindow`
(`GUILOAD.py:22–67`) on the HUD manager — `SetSaveDir` token, `GUILOAD:0`,
cancel 34 (13727), the four slot rows (26/30 + preview 1+i + portraits 40+),
the `TopIndex` scroll proxy, and `LoadGamePress`'s GUIOPT:4 abandon-confirm law
already ported in `bindLoadWindow`. The host half of `LoadGamePress`
(GUILOAD.py:135–150) is `loadFromSlot`: reload the page bound to the chosen
slot — the browser boundary for `Interface::LoadGame`, through the `loadGame`
seam (a missing seam logs, rule 12). The DOM harness window stays only as the
fallback without a HUD canvas.

No pause and no top-window law here: like `GUISAVE.py`, upstream loads the pack
window directly (`GUILOAD = GemRB.LoadWindow(0, "GUILOAD")`), so the engine
loader mirrors that exactly.

`gui-load.test.js` gained the stock BG2:EE pin: the screen opens as window 0 on
the HUD manager, the cancel/load labels land (13727/15590), an empty slot list
keeps the load row disabled with no confirm dialog, and Cancel closes it.

## 2026-11-25 — round 1072: the GUIWMAP travel pane rides the HUD chain; GemRB.CreateMovement dug

**Travel wiring (rule 13).** The engine `GUIMA.js` loader chain was already
complete (`initMapWindow` binds control 1 → `openTravelWindow`,
GUIMA.py:65; `OpenTravelMapWindow` = GUIWMAP:0, GUIMA.py:174–175), but the host
`svc` never carried the world-map kernel, so the pane could not open on the
HUD. `boot.js` now ports **GemRB.CreateMovement** (`GUIScript.cpp:2773–2789`):
the binding — not `Map.cpp` — reads `TEAM_MOVEMENT` (`GFFlags:3`) and sends
`CT_WHOLE` (3) for team-movement games, `CT_GO_CLOSER` (2) otherwise, onto the
current map's `MoveToNewArea` (Map.cpp:258–354) with a null actor. Boot exposes
`createMovement`/`getWorldMap` (Interface.cpp:1292–1302) once, shared with the
game-control services; `gui-window.js` adds the `getWorldMap`, `createMovement`
and `executeString` seams. No host stand-in existed for travel; nothing to
delete.

`gui-guima.test.js` gained the stock BG2:EE chain pin: the authored map page's
World Map button opens GUIWMAP:0 behind the top-window law (control 4 replaced
with the `WorldMapControl`, GUIMA.py:103), EE scroll button 11 lands unpressed
(GUIMA.py:134–142), the pane does not pause, and Done reopens the map page
(GUIMA.py:163–167).

## 2026-11-25 — round 1073: the authored store pane opens on the HUD (GUISTORE.py:166–260 dug)

**Store wiring (rule 13).** `openBag`, `eng.onStoreOpen` (StartStore /
EF_OPENSTORE) and `gameUI.onRequestStore` now route through
`hudCanvas.openStore(ref)` → engine `openStoreWindow` on the HUD manager; the
DOM store harness stays only as the fallback without a HUD canvas. The law
(GUIScripts/GUISTORE.py): `ChangeStoreView` (:172–180) focuses WIN_TOP and keeps
portraits live; the service window opens **first** via
`CreateTopWinLoader(windowIDs["shop"], ..., StoreWindowPlacement)` (:468,
placement = HCENTER|VCENTER, GUISTORE.py:97–102); then the store bar
(`GUISTORE:3`) loads with `IgnoreEvents` (:218), alias `WIN_STORE` (:222), and
`PositionStoreWinRelativeTo` snaps it below the service window (:146–162); the
menu is dimmed (:225–227); the game pauses only when the inventory is not the
top window (:202–204); footer radios (`GUISTBBC` sprites, storetips :71) switch
services. `CloseStoreWindow` (:112–137) closes the bar, leaves the store,
re-enables OPTWIN/PORTWIN, and either reopens the inventory or unpause-closes
the top window.

**Deviations (recorded):** identify/heal/donate/rumour/rent windows are not
ported yet — those footer tabs log (rule 12) and stay on the current service.
`bindStoreShoppingWindow`/`bindStoreStealWindow` bind the footer only when one
is passed (upstream binds radios in OpenStoreWindow after the bar exists).
Upstream's zero-size escape button (`CreateButton(99,0,0,0,0)`, :152) has no
engine `View::CreateButton` port yet; the host keymap closes top windows on
Escape.

`gui-inventory.test.js` gained the stock BG2:EE pin: Roger's store opens bar 3
under shop 2 (frame snap), pauses without an inventory open, dims the menu,
labels Done 11973 and the store name, keeps identify on buy, opens the steal
window (GUISTORE:6) from radio 3 with the bar re-snapped, and Close restores
pause, menu and windows.

## 2026-11-25 — round 1074: the store identify window lands (GUISTORE.py:470–517, 1385–1487)

**Identify wiring (rule 13).** Footer radio 2 now opens **GUISTORE:4** instead
of logging a gap: `bindStoreIdentifyWindow` + `openStoreIdentifyWindow`
port InitStoreIdentifyWindow (:470–509 — textarea 23 `AUTOSCROLL`, Identify
button 5 = strref 14133 with right-press info, rows `IDBTN` 8+i `SetVarAssoc
("Index")`, NUMBER font, ALIGN_RIGHT|ALIGN_BOTTOM, borders),
UpdateStoreIdentifyWindow (:511–523 — `inventory_slots = GetSlots(pc,
SLOT_INVENTORY)`, scrollbar 7 `TopIndex`), RedrawStoreIdentifyWindow
(:1385–1450 — `UpdateStoreCommon` labels (:969–988), per-slot
`IsValidStoreItem(ITEM_PC)` with the Select-flag hack (:7240–7243), item icons,
stack counts, ITEMNAME/ITEMCOST tokens, border on/off, the aggregate price
`IDPrice × selected` with Identify disabled when 0), SelectID (:1027–1031 →
`IE_INV_ITEM_SELECTED`), IdentifyPressed (:1455–1487 — gold precheck with the
`idtoocostly` error window (:11050), `ChangeStoreItem SHOP_ID` through
`StoreSession.identify` (charges per item, GUIScript.cpp:7544–7554), the
identified name/description appended to the textarea).

`gui-inventory.test.js` extends the stock BG2:EE store pin: radio 2 opens
window 4 with the bar re-snapped, the uppercase store-name label, price "0"
and Identify disabled for an empty pack. Deviation: heal/donate/rumour/rent
tabs still log and stay.

## 2026-11-25 — round 1075: the temple cure pane lands (GUISTORE.py:704–743, 1734–1746, 1843–1902)

**Cure wiring (rule 13).** `bindStoreHealWindow` + `openStoreHealWindow` port
InitStoreHealWindow (:704–738 — `WINHEAL` alias, radio rows `HWLBTN` 8+i,
Heal button 5 = strref 8786, scrollbar 7), UpdateStoreHealWindow (:747–800 —
`UpdateStoreCommon` title/gold, per-row `GetStoreCure` + `GetSpell`,
`SetSpellIcon` cycle 1, the raise-dead shading law (:764–775: a living PC
shades non-living spells and vice versa, red border `{200,0,0,100}`),
ITEMNAME/ITEMCOST tokens, the selected row feeds the textarea with
`GetSpellDesc` and enables Heal), GetRealCurePrice (:1734–1746 — `raisdead.2da`
by `IE_CLASSLEVELSUM`, `sppr504` exact, `sppr712` ×150%), BuyHeal
(:1843–1902 — gold precheck with the `spelltoocostly` error 11048, non-living
spells cast from `Store['StoreOwner']` so the temple teleport works, sound from
`storespl.2da` SOUND else the spell's CompletionSound), and InfoHealWindow
(:1488–1510, the GUISTORE:14 cureinfo modal).

**StoreButtons dug (rule 10).** `GetStore.StoreButtons`
(`GUIScript.cpp:7047–7055`, `7144–7163`) is a per-StoreType action table
(`StoreActionType` `Store.h:38–46`, `Optional = 0x80` dropped when
`store->Flags` lacks `storeBits`), not a flag scan — the footer order differs
by store kind (temple: Cure, Donate?, BuySell?, Identify?, …). The engine's
footer now uses that table (`storeButtons()` in `GUISTORE.js`), and
`OpenStoreWindow` opens the **first** action as the initial service (a temple
shows its cure pane first, not shopping).

Deviations: upstream's heal scrollbar hardcodes `- 4` (:735); the port uses the
real row count (EE rows = 6). Donate/drinks/rooms tabs stay logged-and-stay
(rule 12). Binds attach the footer only once the bar exists (upstream binds
radios in OpenStoreWindow :239–257).

`gui-inventory.test.js` gained the stock BG2:EE temple pin: TEMHELM opens
GUISTORE:5 as the first service with the bar snapped below, the cure radio
selected, gold + Heal labels, a living-PC cure row selectable (non-living rows
shaded), price label matching `GetRealCurePrice`, and Heal charging the party.

## 2026-11-25 — round 1076: the temple donate pane lands (GUISTORE.py:634–700, 1802–1835)

**Donate wiring (rule 13).** `bindStoreDonateWindow` + `openStoreDonateWindow`
port InitStoreDonateWindow (:634–686 — `WINDONAT` alias, graphics control 10
picture+LOCKED, Donate button 3 = strref 15101, numeric-only entry field 5
(`ALPHACHARS` OP_NAND), +/− buttons with `SetActionInterval(50)`, clamped to
party gold), UpdateStoreDonateWindow (:688–698 — `UpdateStoreCommon`, gold
clamp rewrites the field, Donate disabled at 0) and DonateGold (:1802–1835 —
textarea autoscroll, the `DONATE` BAM animation played once (`A_ANI_PLAYONCE` =
`AnimationFlags.Once`, ScriptedAnimation.h:21), `donarumr.2da` RUMORRATE ×
donation capped at 100 → `GetRumour`, gold deduction,
`IncreaseReputation` (GUIScript.cpp:7754–7769: repmod row 8 limit, row 4 raise),
`donorgood`/`donorfail` feedback text, `DEF_DONATE1/2` sounds).

**GetRumour port.** `Interface::GetRumour` (`Interface.cpp:3551–3569`) rides the
boot API: the `GemRB.GetRumour` roll (`GUIScript.cpp:7815–7831`) then loads the
rumour DLG and `Dialog::FindRandomState` (`Dialog.cpp:35–53`) picks a random
eligible state's StrRef; a missing dialog logs ERROR, as upstream.

**Law digs (rule 10).** `Button::SetDisabled` marks the view flag and leaves the
state (`Button.cpp:315–335`) — pins assert `isDisabled()`, not `state`.
`TextArea::AppendText` is the append path (`TextArea.cpp:446`); the donate and
identify panes had `textarea?.append?.()` silent no-ops (rule 12 violation) —
fixed to `appendText` with a WARNING when the control is missing.

`gui-inventory.test.js` gained the stock BG2:EE donate pin: TEMHELM radio 2
opens GUISTORE:9 with the bar snapped below, entry "0" → Donate disabled, plus
→ 1 → enabled, Donate deducts gold and the donor-feedback text lands in the
textarea.

## 2026-11-25 — round 1077: the tavern rumour pane lands (GUISTORE.py:806–888, 1906–1930)

**Rumour wiring (rule 13).** `bindStoreRumourWindow` + `openStoreRumourWindow`
port InitStoreRumourWindow (:806–847 — `WINRUMOR` alias, textarea 11 seeded
with strref 14144, the tavern quality image `TVRNQUL{(Flags>>9)&3}` locked on
control 12 (:827–831), the scrollbar unhidden as "falsely linked to a TextArea"
(:833–835), scroll range `DrinkCount - 5` (:842)), UpdateStoreRumourWindow
(:849–886 — `UpdateStoreCommon`, `ItemButtonCount + 1` drink rows, ITEMNAME/
ITEMCOST tokens rendered by strref 10162, empty rows disabled) and GulpDrink
(:1906–1930 — autoscroll textarea, the >80 intoxication refusal with `toodrunk`
10832, the `drinktoocostly` 11049 error window, gold deduction,
`IE_INTOXICATION += Drink.Strength`, `GetRumour(Strength, TavernRumour)`,
`DEF_DRUNK`).

**Law digs (rule 10).** EE `ItemButtonCount = 6` (`GUISTORE.py:44–47`) so a
tavern shows 7 drink rows; control 5 is BOTH the scrollbar and drink row 5 in
GUISTORE:8 — rows must be built before the scroll wiring, or `setValue` fires
the scroll callback into an uninitialized row table. `SetPlayerStat` clamps to
the stats-table max (`Scriptable.cpp`), so the >80 `toodrunk` branch is
unreachable on BG2-era intoxication ranges; the pin asserts the increase, not
the refusal. `storeFromRecord` had dropped the drink `strength` field — mapped
to `STODrink.Strength` (`Store.h:103`).

Deviations: upstream `Window.DeleteControl` (:820–823, BG1 price labels) has no
C++ binding in the oracle checkout to port; the engine hides those labels
instead. Heal rows now also scroll (the `SetupScrollBar` callback, :727–735),
which earlier rounds left unwired.

`gui-inventory.test.js` gained the stock BG2:EE tavern pin: GORCH opens
GUISTORE:8 as its first service (Drink is the mandatory tavern action in the
StoreButtons table), bar snapped below, rumours label, locked quality image,
row name+cost, gold deduction, intoxication increase.

## 2026-11-25 — round 1078: the inn rent pane lands (GUISTORE.py:890–966, 1932–1957)

**Rent wiring (rule 13).** `bindStoreRentWindow` + `openStoreRentWindow` port
InitStoreRentWindow (:890–935 — `WINRENT` alias, four room icons 0–3 and radio
labels 4–7 from `roomnames` 14294–14297, unpriced rooms DISABLED ("disabled
room icons are selected, not disabled", :922), `RentIndex` seeded to the first
priced room (:907–913), Rent button 11 = strref 14293), UpdateStoreRentWindow
(:937–963 — `PORTWIN` disabled while the pane is up, roomdesc 17389/17517/
17521/17519, price label, Rent enabled/disabled) and RentRoom (:1806–1831, the
GUISTORE:11 modal — Rest 17199 / Cancel 13727 / confirmrest 15358, gray modal)
plus RentConfirm (:1932–1957 — gold charge, `restheal.2da` heal amount,
`RestParty(18, 1, healFor)`, error window on refusal, cutscene closes the store,
otherwise `restedfor` 16476 with the HP token and `RentIndex = None`).

**Law dig (rule 10): Python None in the GUI dictionary.** `SetVar(None)` stores
the `Py_NoneAsInt` magic `-12345` (`GUIScript.cpp:3924, 3961`) and `GetVar`
answers None for it (`:4060`). The engine's `setVar` coerced `null` to `0`, so
after a rest the pane re-selected room 0 and rewrote `restedfor` back to the
room description. `boot.js` now round-trips the magic exactly.

**RestParty seam.** The sync binding shape ({Error, ErrorMsg, Cutscene},
`GUIScript.cpp:11597–11635`) is exposed on the boot API as `syncRestParty`; the
host forwards it for RentConfirm (the async `restParty` host button keeps its
own GameControl path).

`gui-inventory.test.js` gained the stock BG2:EE inn pin: BERNARD opens GUISTORE:7
as its first service (RoomRent is the mandatory inn action), radio 1 moves the
price label, Rent opens GUISTORE:11 with Rest/Cancel/confirmrest, confirming
charges the room, runs RestParty once, shows `restedfor`, disables Rent and
closes the modal.

## 2026-11-25 — round 1079: the store stand-ins are deleted (rule 13)

With every store pane ported engine-side (r1073–r1078), the host's store harness is
gone — port the mechanism, make it the visible path, delete the stand-in:

- **DOM barter window deleted** (`ui/gameui.jsx`): the `StoreWin` component, its
  tabs/buy/sell/steal/identify rows, `REASONS` table, the "Barter" dock entry, the
  store keyboard fallback, and `api.openStore/closeStore` (`gameui.css` store
  selectors removed). The engine HUD store is now the only store UI.
- **Second engine store path deleted** (`gui-window.js` `renderGuiWindow`): the old
  `services.store` projection (`bindStoreShoppingWindow`/`bindStoreStealWindow` on a
  throwaway `WindowManager`) was a duplicate of the HUD manager owned by
  `GUISTORE.js openStoreWindow`/`gui-window.js openStore`. Dead code removed; the
  store imports dropped with it.
- **main.js**: `openLegacyStore`/`openAuthoredStore` replaced by `openEngineStore`,
  which forwards to `hudCanvas.openStore` and logs a WARNING when the HUD canvas is
  not mounted (rule 12 — no silent store failure). `eng.onStoreClose` now just
  closes the HUD top window (engine `CloseStoreWindow` law).

## 2026-11-25 — round 1080: one window stack (rule 13) — the renderGuiWindow harness is gone

The host kept a _second_ authored-window path next to the HUD: `renderGuiWindow`
built GUIINV/GUIREC/GUIOPT/GUISAVE/GUILOAD pages on a throwaway `WindowManager`
for the no-HUD fallback, and `gameui.jsx` carried DOM `CharacterWin`/`SpellsWin`
duplicates of the engine records and spellbook pages. Both are deleted:

- **`gui-window.js`**: `renderGuiWindow` (~900 lines) removed. `openHudCanvas` is
  the only window stack; it gained the rail APIs the harness had provided, now
  delegating to engine law: `getTopPage()`, `hasModal()`, `giveItem(pc)` →
  `InventoryCommon.onDropItemToPC` (InventoryCommon.py:161–171), `selectPC(pc)` →
  GUIINV's TopIndex reset + `updateInventoryWindow` / GUIREC's
  `updateRecordsWindow`, and `showFeedback(text)` onto the inventory page's
  msgSys. `windowServices` gained the records seams (`levelUp`, `onLevelUp`,
  `saveCharacter`, `listCharacters`, GUIREC.py:46 + GUIRECCommon.py:116–145).
- **`main.js`**: `guiPreview`/`toggleGuiWindow`/`openTopWindow`/`guiActiveKey`/
  `guiLoading` are gone; menu actions call `hudCanvas.toggle*` (rule-12 WARNING
  when the HUD canvas is not mounted), the save/load buttons reach
  `openSaveWindow(gameVideo)`/`openLoadWindow`, `syncGameWindowInput` mirrors the
  engine top-window state into the stage class and releases held scroll keys
  (GameControl.cpp:1116–1124), and the no-HUD keyboard fallbacks (I/R/O/Z/C/W/P)
  stand down — the authored keymap owns those keys on the HUD's EventMgr.
- **`gameui.jsx`**: DOM `CharacterWin`/`SpellsWin` and the dock "Spells" entry
  deleted; the rail still routes inventory/character/options through
  `api.onToggle` into the engine windows. `LootWin` stays only for packs without
  the authored Container window (GUIW 8), as documented.

Totals stay: the deleted paths were duplicates, not behavior.

## 2026-11-25 — round 1081: the DOM action bar is gone (rule 13)

`ActionsWindow.py` is ported engine-side (`core/GUI` bindings + the HUD's
`actionsBinding`, standard/group rows, quick weapons/spells/items, target modes,
modal toggles) and is drawn by the HUD's `WindowManager` on the canvas. The
interim Preact `ActionBar`/`Dock` (quick-slot rows, memorized-spell buttons,
resize handles) duplicated that law, so it is deleted along with the host's
`gameUI.onCast`/`gameUI.onUseItem` arming hooks — spell and item use now go
through the authored spell/equipment sub-rows (`ActionsWindow.js`), exactly as
upstream. The rail keeps inventory/character/options/log/pause/rest as
shortcuts into the engine windows.

## 2026-11-25 — round 1082: the DOM dialog panel is gone (rule 13)

Dialog display is engine law end to end: lines go to the authored message pane
with the speaker markup (`DisplayMessage.cpp:350–372` via
`displaymsg.getSpeakerColor`), options are `TextArea::SpanSelector` spans in the
message window (`TextArea.cpp:18–208`, numbered hotkeys registered at
`:92–99`), and the continue/end button is the GUIW 9 pane
(`GUIWORLD.py:25–47`). The interim `#dialog` panel (transcript, speaker name,
face initial, DOM option buttons, its 1–9 key handler) duplicated all of that,
so it is deleted from `apps/game/main.js`, `apps/game/index.html` and the CSS.
When the authored message area is somehow not mounted, the refusal is a rule-12
WARNING naming the missing pane — never a silent DOM fallback.

CSS hygiene with it: the dead `record`, `spells`, `action dock` and `dialog`
sections (chrome whose components were retired in r1080/r1081) are removed; the
base button rule now covers only `.btn`.

## 2026-11-25 — round 1083: portraits own the drag, icons and party selection (rule 13)

Ported the remaining portrait law and deleted the DOM party rail:

- **`PortraitWindow.js` `ButtonDragDestHandler` (GUICommonWindows.py:302–313)**:
  a portrait-to-portrait drag swaps party slots; when there is no `DragButton`
  (an inventory item drag) the portrait under the pointer receives the item via
  `InventoryCommon.OnDropItemToPC` (InventoryCommon.py:161–171). The host wires
  `swapPortraits`/`dropItemToPC` seams; a missing seam is a rule-12 WARNING.
- **`AddStatusFlagLabel` (PortraitWindow.py:222–230)** ported as a real engine
  label (id 199+pcID, BG2/EE top-center alignment, inset frame 4), registered
  through `RegisterScriptableControl` (GUIScript.cpp:2102–2105) so
  `Window.GetControl(199+pcID)` finds it like upstream.
- **`SetIcons` flag text (PortraitWindow.py:325–351)**: blank slot (238 on
  BG2/EE), dialog icon 154 when `DLG_SPEAKER` matches, shopping icon 155 when
  `BARTER_PC` matches and no `WIN_INV` is open (`BARTER_PC` is written by
  `Interface::OpenStore`, Interface.cpp:3514–3534 — still unported, so that
  icon stays absent), level-up icon 255 padded with blanks.
- **Effect glyphs now print through `Button.SetText` rows** (:352–362, four
  columns on BG2EE/IWD2, DrawLabel in the States font) instead of a host-side
  icon list.
- **DOM `Roster` deleted** from `gameui.jsx`: selection, shift/ctrl multi-select,
  right-click inventory, hover-locate and drag swap are the authored portrait
  bindings; the chrome only projects the selected PC.

## 2026-11-25 — round 1084: BARTER_PC lives; DOM chrome shrinks again (rule 13)

- **`Interface::SetCurrentStore`/`CloseCurrentStore` var law** (Interface.cpp:3512–3536)
  ported in `boot.js`: opening a store sets `BARTER_PC` to the selected PC's party
  slot (`GetSelectedPCSingle().InParty` — set once at open, never updated when the
  PC changes), a failed open and a close set it to 0. The portrait shopping icon
  (PortraitWindow.SetIcons :335) is now live end-to-end; pinned in
  `boot-items.test.js` (open/close/failed-open) and in `gui-hud.test.js`
  (icon 155 while bartering with no `WIN_INV`).
- **Label font bug fixed**: `AddStatusFlagLabel` was passing the font _ref string_
  to `Label`, so `Label.drawSelf` hit `this.font.print is not a function` in the
  web build. Upstream resolves `StatesFont` once (PortraitWindow.py:20–22); the
  port now resolves it through `svc.getFont` before `Button.CreateLabel`.
- **Dead DOM chrome deleted** (rule 5/13 — projection only, no stand-ins):
  unused `KnownRow`/`SlotIcon`/`useSpell` in `gameui.jsx`, and the dead CSS blocks
  — `.party`/`.pc` (the party rail is gone), `.tabs`, `.slot`, `.inv-top`/`.doll`/
  `.ga-*`/`.figure`/`.inv-side`/`.tiles`/`.tile`/`.pack`/`.qty`, `.win-foot`/`.hint`/
  `.weight`, `.gold`/`.msg` — plus their unused tokens (`--ui-gold`, `--ui-good`,
  `--ui-warn`, `--party-w`, `--dock-h`). The combat log docks at `bottom: 8px`.

## 2026-11-25 — round 1085: portrait hover crash, host glyph rows, tooltip law dug

- **`locateActor` crash fixed** (browser): `PortraitWindow` HoverBegin hands the
  pcID, but `GameControl::SetLastActor` (GameControl.cpp:2808–2826) takes the
  Actor — the host seam now resolves `eng.game.findPC(pcID)` and passes `null`
  for HoverEnd (-1). (`lastActor.getGlobalID is not a function` gone.)
- **Host glyph rows deleted** (rule 13): `paintPortraits` no longer rasterizes
  the status-icon rows; the engine prints `Button.SetText` rows through
  `DrawLabel` (Button.cpp:243–312). `paintGlyphs`/`glyphCanvas` and the stale
  "DOM mirror painted" comment are removed; only the dead/HP tint remains as the
  interim canvas overlay.
- **Tooltip law dug** (Tooltip.cpp:13–128, Interface.cpp:1521–1541): BG2:EE
  `TooltipBack = TOOLSCRL` (margin 5, speed 10). EE frames probed: paper pos(96,24)
  182×46, left curl pos(0,24) 15×48, right curl pos(7,24) 15×48. `TooltipBackground::Draw`
  clips the paper to `dp.x + leftW … dp.x + animationPos - 14` and slides `dp`
  as the paper unrolls (`dp.x = rect.x + rect.w/2 − animationPos/2`); the ctor
  Resets before `SetAnimationSpeed` lands, so the roll only starts on
  `Tooltip::SetText` (:99). At the clamped `maxw` the right curl's raster
  (xpos 7) lands **6px past** the paper's clipped edge — an upstream seam (the
  paper's edge pixels are transparent there), not our bug. Pinned headlessly in
  `gui-tooltip.test.js` (reset order, unroll clamp, steady geometry).

## 2026-11-25 — round 1086: SetupDamageInfo lives; host portrait tint deleted (rule 13)

- **PortraitWindow.py:25–81 `SetupDamageInfo` ported** into
  `GUIScripts/PortraitWindow.js` and called from the refresh loop at
  `EnablePortrait`'s spot (:376–378, after `SetIcons`). The law: ratio
  `hp/maxHP` (:31–38); dead → `SetOverlay(0, grey 64)` over the whole portrait
  (:40–42); living → `SetOverlay(ratio, 0x70→0xf7)` blood animation (:61–64);
  severity bands (white/green/yellow/orange/red) drive the IWD2 `GUIHITPT` bar
  (:44–58, :66–71 — `SetBAM` = `SetPicture(GetSprite)`, GUIClasses.py:343–344)
  and the IWD HP label colour (:77–81); the tooltip is `name\nhp/maxHP`
  (:73–75). Engine `Button.setPictureClipping` added (Button.h:143 — just moves
  `Clipping`; the draw path Button.cpp:159–175 interprets it). The BG2 path
  always takes the blood overlay (no `Old Portrait Health` var needed); the
  IWD2 branches warn per rule 12 when the authored bar/label is missing.
- **Host stand-in deleted**: `paintPortraits` (dead tint + red damage flash) is
  gone from `apps/game/gui-window.js`, along with its export and the `main.js`
  overlay call — `Button::DrawSelf` now blits the portrait picture and the
  animated overlay through the video seam (`COLOR_MOD` shading is implemented in
  `canvas-video.js` `shadeRGBA`, BlitRGBA.glsl:23–49).

## 2026-11-25 — round 1087: the portrait hit area stops covering the engine art

- **DOM portrait text deleted** (rule 13): the CHU portrait targets no longer
  paint `hp/maxHP` over the button (`gui-window.js`); the engine draws the
  picture plus the blood/grey overlay (r1086). The target keeps the hit area,
  `data-party-slot`, `aria-pressed`, and an `aria-label` mirroring the engine
  tooltip text (`name\nhp/maxHP`, PortraitWindow.py:73–75) as the host's own
  accessibility API (rule 6). The Georgia white-text styling in `style.css` is
  gone — it would have covered the portrait art.
- **Dead DOM picker deleted**: `Portrait`, `PartyPicker` and `charName` in
  `gameui.jsx` (unused — party selection is the engine's PortraitWindow press
  law) and their `.who` CSS block (gameui.css 517 → 480 lines).

## 2026-11-25 — round 1088: the CHU DOM overlay mounts are retired; the canvas is the input path

- **Dead stand-ins deleted** (rule 13): `gui-window.js` lost its five unused
  overlay mount helpers — `mountTextArea` (DOM projection of TextArea lines +
  SpanSelector option rows), `mountCaption` (DOM button/label text over the
  engine's `Button::DrawLabel` / `Label::DrawSelf`), `mountScrollbar`,
  `mountSlider`, `mountTextEdit` — plus `tabStops`, and ~140 lines of `.chu-*`
  CSS that styled DOM elements nothing creates anymore (style.css 519 → 376).
  The merge from the remote sweep had already dropped the call sites; these
  were the leftover definitions.
- **The visible path is the engine**: CHU windows are drawn by
  `WindowManager::DrawWindows` through the video seam (controls' `DrawSelf` —
  Button.cpp:107–240, Label.cpp:25, TextContainer.cpp:320–344, TextArea.cpp:245,
  ScrollBar.cpp:114), and input reaches controls through the canvas listeners →
  `EventMgr` → `WindowManager::dispatchEvent` (WindowManager.cpp:589–673), which
  hit-tests each window top-down. The engine cursor (`WindowManager::DrawCursor`,
  :499–527) is the pointer affordance over buttons; dialog replies select through
  `TextArea::OnMouseUp`/`SpanSelector::MakeSelection` (TextArea.cpp:180–195), not
  DOM buttons.
- **What stays DOM**: `has-chu-hud`/`chu-top-window-open` hide rules (the DOM
  chrome still exists during boot), `#world-labels`/`#worldinfo` (engine overhead
  state projected), and the save-slot preview/menu seam. `aria-*` on removed
  targets was host convenience, not engine law; the engine's own tooltip and
  hover law carry the same information (r1085).

## 2026-11-25 — round 1089: message-window speaker markup resolves to coloured runs

- **Verified, not re-implemented** (rule 13): `DisplayMessage` already ports the
  markup format strings (`DisplayMessage.cpp:13–18`) — `formatName` puts the
  speaker's palette colour (Actor major colour via `GetSpeakerColor`,
  DisplayMessage.cpp:149–175) and the message colour into `[color=…]` tags, and
  the message pane is a `TextArea` (MessageWindow.py binds `MSGWIN` control 1),
  whose `AppendText` parses markup into coloured spans
  (`TextArea.cpp:446–515` → `GemMarkup.cpp:140–160`). No host re-coloring exists.
- **Pinned headlessly**: `gui-textarea-api.test.js` now appends a
  `formatName(speaker, "PC1", body, "Hello")` line and asserts the runs carry
  `0x800000ff` (name) and `0xff1100ff` (body) with the tags parsed away. The
  ledger's pending clause for this is closed.

## 2026-11-25 — round 1090: the DOM menu rail retires behind the authored MenuWindow pane

- **Stand-in deleted** (rule 13): `Menu`, the `MENU` hotkey table and every
  `.rail` CSS rule are gone from `gameui.jsx` / `gameui.css` (−60 lines each),
  plus the `has-chu-hud` rail hide in `style.css` and the now-unused
  `gameUI.onToggle` / `gameUI.isAuthoredWindowOpen` seams in `main.js`. The
  engine's GUIW window 0 pane is the menu: `bindMenuWindow` wires its buttons to
  the same authored actions (MenuWindow.py rows), and the keymap rows keep the
  I/R/O hotkeys (r1030-era wiring) — no second open-windows mechanism remains.
- **Pause/rest/log affordances** are engine-side too: pause is the engine's
  `setPause`/clock law (the `Paused` badge is pure projection), rest is
  `MenuWindow.RestPress`, the game log is Debug-only. The DOM loot shell stays
  only for packs without the authored container window (Container.py:23–50).

## 2026-11-25 — round 1091: the item description window dispatches its special uses

- **`GetItem`'s `Function` bits are engine-side** (`GUIScript.cpp:9164–9202`):
  `itemFunction` (InventoryCommon.js) computes `CAN_DRINK` (potion itemtype),
  `CAN_READ` (copyable scroll — the 2nd header's 1st feature must resolve to
  `Spell:Learn`, `GUIScript.cpp:9170–9187`, and the spell resref rides along),
  `CAN_STUFF` (bag itemtype _and_ a store file exists, `:9191–9198` — the pst
  eye-item law) and `CAN_SELECT` (more headers on a non-scroll, `:9188–9190`).
  The name→opcode lookup reaches the opcode registry through a new
  `guiScript.resolveEffect` seam (boot.js), mirroring
  `EffectQueue::ResolveEffect(fx_learn_spell_ref)` (`GUIScript.cpp:102, 9181`);
  an unresolved ref keeps opcode `-1`, so a scroll stays unread — upstream's own
  behavior before the FX table binds.
- **Spellbook.js grew the scroll-learning law**: `hasSpell`
  (`Spellbook.py:677–687`, case-insensitive resref scan of the known-spell row),
  `cannotLearnSlotSpell` (`:706–730` — sorcerer book → `LSR_STAT`, known spell,
  core+ intelligence gate via `GetAbilityBonus(IE_INT,1)`, level-full gate via
  `GetAbilityBonus(IE_INT,2)`) and `learnFromScroll` (`:880–896` —
  `LS_STATS|LS_ADDXP` learn, destroy exactly one scroll, `TutorialLesson=20`
  for `ttscrl01`).
- **The description window (GUIINV window 5) now follows the upstream dispatch
  order** (`InventoryCommon.py:455–516`): drink → read → container → dialog →
  familiar → locked. `readItemWindow` (`:897–945`) opens `openErrorWindow`
  (`:872–881`, GUIINV window 7, close button 11973, text area control 3) with
  the success/failure strrefs and sounds (`GAM_44` / `EFF_M10`). The dialog
  branch runs `StartDialogOverride(dialog, Myself, 0, 0, 1)` on the _acting PC_
  (`DialogItemWindow`, `:960–968`) through a new `executeStringForActor` host
  seam; the familiar branch (`item.Type==38` + `IE_INV_ITEM_UNDROPPABLE`,
  `:512–516, 865–870`) reuses the `useItem(pc, slot, 0, 5)` seam.
- **Select-branch fidelity**: the abilities button follows the plugin's
  `CAN_SELECT` bit, not the item's identified state (`InventoryCommon.py:427`);
  identification only gates the Identify button (`:431–442`), which is still
  pending (`IdentifyItemWindow`, `:996–1035`).
- **Deviation recorded**: `GameCheck.HasTOB()` is answered by `isBG2OrEE` —
  BG2:EE ships Throne of Bhaal, so its failure strrefs (72873/72874/48806)
  apply; the PST/demo strref sets (`:910–911, 924–928`) land with those games.
  The container fallback stays the literal "Open container" for packs with no
  bag strref (`:490–492`).
- **Lint fix**: `GemMarkup.js:158` keeps `parseInt(token, 0)` — upstream parses
  the state-icon codepoint with `wcstoul(..., 0)` (`GemMarkup.cpp:229`), an
  auto hex/decimal radix; Biome's `useParseIntRadix` is suppressed with a cite.
  This was the one error-level diagnostic the gate had been missing.
- **Pinned** (`gui-item-description.test.js`, 6 tests): the `Function` bit
  matrix, the `HasSpell` scan, every `CannotLearnSlotSpell` gate, the
  `LearnFromScroll` flags/consumption/tutorial global, the read press closing
  the description window and opening the error window (success `10830`/`GAM_44`,
  full book `32097`/`EFF_M10`), and the dialog/familiar presses.

## 2026-11-25 — round 1092: the identify chain lands on the engine side

- **`TryAutoIdentification`** (`InventoryCommon.py:595–630`) replaces the inline lore
  check in `openItemInfoWindow`: the persistent `IdentifiedItems` set (module global,
  like upstream) rides the `GUIEnhancements & GE_PERSISTENT_IDENTIFICATION` bit
  (`GUIDefines.py:330`), and identification writes through `Inventory::ChangeItemFlag`
  (`Inventory.cpp:911–921`) exactly like `MarkAsIdentified` (`:585–592`). The IWD2
  arcana/alchemy roll-feedback branch (`:612–630`) logs as pending — BG2/EE law only.
- **`IdentifyItemWindow`** (`InventoryCommon.py:996–1023`) is authored: GUIINV window
  9, spell button 17105 and scroll button 17106 (PST strrefs kept as dispatch), escape
  13727, prompt 19394. The buttons disable when the actor has neither route; pressing
  one closes the window and runs `IdentifyUseSpell` / `IdentifyUseScroll` (`:970–994`),
  which mark the item and reopen the info window — the upstream `ItemPress` order.
- **The plugin predicates are ported** (`plugins/GUIScript/GUIScript.js`):
  `hasSpecialSpell` (`GUIScript.cpp:11729–11752` — splspec.2da flag bits against the
  spellbook, `useup` passed as `HaveSpell` flags; missing table raises through
  `scriptError`) and `hasSpecialItem` (`:11673–11712` — itemspec.2da rows cached like
  the C++ statics (`ReadSpecialItems`, `:7786–7798`), a candidate must still have
  `Usages[0]`, and `useup` spends one use via `UseItem(slot, 0, self,
UI_SILENT|UI_FAKE|UI_NOAURA)`).
- **The identify sound** reaches `defsound.2da` index 30 (`DEF_IDENTIFY`,
  `ie_sounds.py:25`) through the new `playDefaultSound` host seam
  (`GUIScript.cpp:3738–3751`, `PlayDefaultSound`).
- **Description-window order respected**: Identify first (`InventoryCommon.py:430–436`),
  then `CAN_SELECT` (`:427`) — an unidentified item shows the Identify button (14133)
  instead of abilities.
- **Pinned**: `gui-item-description.test.js` grew the identify test — spell route marks
  and plays 30; without the spell the spell button is `ButtonState.DISABLED` and the
  scroll route (itemspec + charges) identifies.

## 2026-11-25 — round 1093: GUIEnhancement bits drive inventory behavior

- **GE_TRY_IDENTIFY_ON_TRANSFER** (`GUIDefines.py:325`) now runs in
  `bindItemSlotActions`: every slot binding tries `TryAutoIdentification` on the item
  the character receives (`InventoryCommon.py:795–804` — "characters should
  auto-identify any item they receive"), gated by the enhancement bit, so a transfer
  never shows an unidentified label twice.
- **GE_ALWAYS_OPEN_CONTAINER_ITEMS** (`:327`) short-circuits the description page for
  bags: the store opens and the page closes without drawing the container button
  (`InventoryCommon.py:483–486`).
- **Pinned** in `gui-item-description.test.js`: the transfer bit marks the slot item
  through `ChangeItemFlag`; the container bit calls the bag seam and closes window 5.

## 2026-11-25 — round 1094: the reform party button runs the engine chain

- **OpenRecReformPartyWindow** (`GUIREC.py:222–225`) is now the visible path: pressing
  Records control 51 calls `toggleRecordsWindow(svc)` then
  `PartyReform.openReformPartyWindow(svc)` — the upstream "returns to the game before
  continuing" order. The host's `onReformParty` stand-in was dropped (rule 13).
- **Kit info pack deviation fixed**: `OpenKitInfoWindow` (`GUIREC.py:771–774`) loads
  window 24 on its **own GUIREC pack**, not the generic GUIW pack — PartyReform uses
  the same id on `GUICommon.GetWindowPack()`, so the pack argument is what separates
  the two pages.
- **Pinned** in `gui-records.test.js`: the reform press opens window 24 on the GUIW
  pack, sets Done (11973) and registers the `WIN_REFORM` alias; the kit press records
  `[24, "GUIREC"]`.

## 2026-11-25 — round 1095: the customize page follows its exportable law

- **OpenCustomizeWindow** (`GUIRECCommon.py:54–113`) now loads window 17 on the
  **GUIREC pack** and gates portrait/sound/colour/biography buttons on
  `IE_MC_FLAGS & MC_EXPORTABLE` (upstream disables them for non-exportable
  characters; the script button is never gated). The blanket "disable everything"
  stand-in is gone.
- **Game dispatch respected**: the colour button exists only outside IWD2 (`:77–83`),
  the biography button only outside BG1/PST (`:90–96`). Done is explicitly enabled
  (`:102`) and Cancel gets `MakeEscape` (`:105`, `GUIClasses.py:349–350`).
- **Pending sub-windows** (`:115–128`: portrait select, sound, PaperDoll colour,
  script) keep their buttons live but log the pending action on press (rule 12) —
  the SCRPDESC table load (`:63`) rides the script window.
- **Pinned** in `gui-records.test.js`: pack `[17, "GUIREC"]`, exportable vs locked
  states, IWD2 colour absence, PST biography absence.

## 2026-11-25 — round 1096: the sound sub-window and the resource-directory seam

- **Interface::GetResourceDirectory** (`Interface.cpp:2267–2305`) is ported: per-type
  path + filters (portraits BMP∨PNG when the PNG class is available, sounds WAV
  unless the game uses sound folders, exports CHR, scripts BS∨BCS). The user-profile
  branch exists but the host has no profile dir, so it logs and yields an empty
  listing — upstream `UserProfilePath() == ""` behaves the same way.
- **TextArea::ListResources** (`GUIScript.cpp:4619–4694`) with **ExtractPaths**
  (`:4582–4608`): entry names lose their extension, and CHR_SOUNDS also drops the
  trailing soundset letter (`male005A.wav → male005`). The suffix filter (`EndsWithFilter`)
  and the game→profile two-pass loop are faithful; results sort and install as select
  options.
- **OpenSoundWindow** (`GUIRECCommon.py:120–199`) is authored: GUIREC window 20 with
  the `SUB_WIN` alias, the voice list, **AddDefaultVoiceSet** (`GUICommon.py:792–799`,
  "default" prepended for BG1/BG2-EE), the current set preselected via the
  `Selected` dict binding, **PlaySoundPressed** probing the letter/numeric sequences
  (wrap-on-full behavior of `NextSound`), **OverrideDefaultVoiceSet** gendered
  fallback when `defaulta` is missing, Done applying `Actor::SetSoundFolder` and
  Cancel restoring the old set. The Customize button now opens it instead of logging
  pending.
- **Gate note**: two error-level `useTemplate` diagnostics in `scripts/diag-area.mjs`
  and `scripts/port-filesystem-audit.mjs` were fixed (unsafe autofix), and
  `overrideDefaultVoiceSet` keeps its parameter unassigned (Biome `noParameterAssign`).
- **Pinned** in `gui-sound.test.js`: the CHR_SOUNDS filter pipeline (wav + trailing
  A, dot-hidden skipped), default preselect, Done/Cancel soundset law, play probe
  answer `male005b` on channel `CHARACT0`.

## 2026-11-25 — round 1097: the script sub-window lands

- **OpenScriptWindow** (`GUIRECCommon.py:220–304`) is authored: GUIREC window 11 +
  `SUB_WIN` alias; the script list comes from `TextArea_ListResources(CHR_SCRIPTS)`
  (BS∨BCS filter from round 1096), descriptions built from **SCRPDESC** rows — the
  manual `"none"` entry stays first to preserve display order (`:229–232`), a matched
  row shows title + description (`:245–251`), an empty SCRPDESC row drops the entry
  (`:252–253`), and a custom script tokenises `script` into strref 17167
  (`SetToken("script", …)` + `GetString`).
- **Selection law**: `OnSelect` previews the chosen entry into control 4
  (`UpdateScriptSelection`, `:274–277`); the class slot preselects via the `Selected`
  dict binding (`GetPlayerScript` default index `SCR_CLASS`, `None` → "None",
  `:261–266`). Done runs **SetPlayerScript** on the class slot with `ai=true`
  (`GUIScript.cpp:6232–6244` → `Scriptable::SetScript`, `Scriptable.cpp:120–136`)
  through the ported `Actor.setScript`, then closes `SUB_WIN`. Cancel is MakeEscape
  and only closes.
- **Pinned** in `gui-script-window.test.js`: option order/texts (None,
  title+desc double newline, custom via token), preview on Select, Done applying
  `[custom1, SCR.CLASS, true]`.

## 2026-11-25 — round 1098: the portrait sub-window and FillPlayerInfo

- **FillPlayerInfo** (`GUIScript.cpp:6294–6379`) is ported as a plugin wrapper:
  `Actor::SetPortrait` for both sizes (`Actor.js:8119–8129`), `updateAnimationID(false)`
  with the three upstream avprefix error messages surfaced (rule 12), the `clear`
  PCStats reset keeping away-time/unknown10/happiness/sound folder+set/portrait
  states (`:6357–6372`), `setOver(false)`, forced `initButtons`, and the
  `HAS_DPLAYER` → `DPLAYER3` default-slot script for party slot 1 (`:6375–6378`).
- **GUIPortraitCommon** authored (`GUIPortraitCommon.py`) for the GUIREC appearance
  mode: window 18 with `PICTURE|NO_IMAGE` locked preview, radio left/right buttons
  cycling through the **PICTURES** table skipping other genders (`PortraitNext/Prev`,
  `:213–233`), the current row found by stripping the size suffix (`FindPortraitRow`,
  `:144–154` — note upstream strips lowercase `m/s` only, so EE resrefs arrive
  lowercase), preview drawn as row name + `PortraitSuffix["set"]` (`:420–425`),
  Cancel (13727 MakeEscape), Custom (17545), Done applying **FillPlayerInfo** with
  the `large`/`small` suffixes (`PortraitApplySelection`, `:273–286`).
- **PortraitCustomPress** (`:339–406`) lands with it: window 19, blank picture
  previews, the two `CHR_PORTRAITS` lists (mode 1 = medium `M`, mode 0 = small `S`)
  with `Row1`/`Row2` dict bindings, the `PortraitCommonCustom` relabel/preview law
  (`:289–337`) including the RowVar==RowCount "no selection yet" guard, Done disabled
  until a pair exists, Cancel keeping the appearance window open (abort).
- **Pinned** in `gui-portrait-window.test.js`: row lookup from the current resref,
  gender-skipping cycling, Done applying `[p0M, p0S]` + `setOver(false)` + forced
  `initButtons`, window closing.

## 2026-11-25 — round 1099: the PaperDoll colour editor

- **PaperDoll.js** authored: `ColorStatsFromPC` (:65–74), `SaveStats`/`ResetStats`
  (:219–229), `GetActorPaperDoll0` (:117–141 — chargen anim id 0x2000 rebuilt from
  avprefr race + avprefc class prefix + avprefg gender, then `pdolls.2da` row
  `0x…` column `LEVELn`; the `"*"` guess falls back to the avatar armour level +
  `INV` and logs a missing BAM), `OpenPaperDollWindow` (:143–217, GUIREC window 21
  with aliased controls DOLL/HAIR/SKIN/MAJOR/MINOR/DONE/CANCEL),
  `SelectColorForPC`/`OpenColorPicker` (:231–327, GUIREC window 22, offset 1).
- **Dug laws**: `ACTION_WINDOW_CLOSED = 0` (`GUIDefines.py:163`) is the window-level
  `Closed` handler (`Window.cpp:31–39`) — engine `Window.setEventHandler(WindowAction.Closed)`
  fires it exactly when a scripting ref exists. `AliasControls`/`GetControlAlias`
  (`GUIClasses.py:210–220`) map to `viewAddAlias` + `getScriptingView(alias, windowId)`.
- **SetBAM** is the python wrapper (`GUIClasses.py:343–344`) =
  `SetPicture(GetSprite(resref, pal, cycle, frame))`; `GetSprite` palette law
  (`GUIScript.cpp:3555–3562`): copy the sprite, replace palette colours **4..15**
  with `core->GetPalette16(palidx)[0..11]` (`Palette::CopyColors(offset, begin, end)`).
  `Button_SetAnimation` gained the same paperdoll palette path
  (`:3621–3629`: `*pal = SetupPaperdollColours(indices, 0)` shared across the cycle).
- **Radio law**: a radio button only toggles on the primary mouse button
  (`Button.cpp:501–505`); `bindDictVariable` writes `PickedColor` through the toggle,
  and the picker restores the value after the `SetVarAssoc` sweep (:311) — the
  current band is re-selected with `ButtonState.SELECTED` (:312–314).
- **UpdatePaperDoll** for GUIINV (:167–176): centred picture, recoloured animation
  when the doll BAM exists. The Customize colour button opens the editor now.
- **Pinned** in `gui-paperdoll.test.js`: picker row/offset, band re-selection,
  toggle-then-close picking band 9, Done saving all seven colour stats.

## 2026-11-25 — round 1100: kit info window dual-class branches

- `OpenKitInfoWindow` (GUIREC.py:771–806) now ports the full description law:
  true multi class → `clastext.DESCSTR`; dual class → previous text
  (status 1: `kitlist.HELP` of the old kit row; else `clastext.DESCSTR` of the
  previous class) + "\n\n" + current text (status 3: kit HELP of the new kit;
  else DESCSTR of the current class); unkitted single → DESCSTR; kitted single →
  `kitlist.GetValue(KitIndex, 3)` — the HELP column by raw index (:796).
  `isDualClassedDetailed` returns `[status, firstName, secondName, kitName, null,
kitRowIndex]` (GUICommon.js:185–232); GUIREC passes `gs.tables` so hosts can
  inject CommonTables.
- **Dug law**: `TextArea::AppendText` treats a string containing `[` as **markup**
  (`TextArea.cpp:464–467`) — the parser strips bracketed colour codes, so test
  stubs (and any synthetic text) must avoid `[` unless markup is intended.

## 2026-11-25 — round 1101: Interface::WriteCharacter and the export window

- **WriteCharacter (Interface.cpp:3780–3811)** ported into `core/Interface.js`:
  two candidate paths — `GamePath/GameCharactersPath` and
  `UserProfilePath()/GameProfile/GameCharactersPath`; **HAS_EE_EFFECTS clears the
  game path (:3789)**, so EE exports land only in the profile dir; the ActorMgr
  import writes the CRE body (`putActor`), then the biography is written as raw
  MBString with `STRING_FLAGS.STRREFOFF` unless NO_BIOGRAPHY (:3805–3810). A
  failed write logs "Character cannot be saved: name" and returns −1 (:3801–3804).
- **Filesystem boundary**: upstream uses a typed `FileStream`; the port adds
  `VFS.writeFileSync` (whole bytes through the injected platform filesystem) and
  boot's `writeCharacterFile` / `userProfilePath` options. `apps/game` redirects
  exports into its save overlay (`gemrb/characters/*.chr|.bio`) — recorded as the
  host's user-profile stand-in; the profile listing stays empty on this host
  (the DEBUG line in `getResourceDirectory` already names it).
- **GUIRECCommon.OpenExportWindow (:431–457)** rewritten on engine mechanisms:
  `TextArea::ListResources(CHR_EXPORTS)` (extension stripped, sorted), Done
  disabled until `ExportEditChanged (:474–480)` sees a name, `ExportDonePress`
  calls `GemRB.SaveCharacter` → engine `writeCharacter`, then closes (:459–465).
  The host `saveCharacter`/`listCharacters` seams and boot's
  `exportCharacterBytes` convenience were **deleted** (rule 13).
- **ExportParty (Actions.cpp:6182–6192)** now reaches the same engine path via
  `runtime.writeCharacter`.
- **Pinned**: `interface-write-character.test.js` (EE profile-only path, classic
  game path, NO_BIOGRAPHY, failure −1) and the Records export test now asserts
  the `ListResources` option spans + close-on-save.

## 2026-11-25 — round 1102: dialogue UI law — selection, reply, and the classic pane

- **Print law (TextContainer.cpp:93, 249–251; Font.cpp:295, 456):** upstream builds an
  ABSOLUTE print region (`lineRgn = layoutPoint + drawOrigin`) and calls `Print(...)`
  with **no point**; `Font::RenderText` re-adds `lineRgn.origin` with dp=0. The port was
  passing the pen as `point`, double-offsetting glyphs outside the margin-narrowed clip
  — dialogue text drew nothing. Now: absolute band + pen advance via
  `font.stringSizeWidth(run)`; `layoutContents()` folds `margin.top` into `line.y`, so
  `drawSelf` must NOT re-add it.
- **Dispatch law (Window.cpp:489–611):** `Window::DispatchEvent` has **no flags guard** —
  an IgnoreEvents pane (MessageWindow.py:23) still dispatches screen events to its
  controls; IgnoreEvents only steers `GetFocusWindow` (WindowManager.cpp:341). The port's
  `isReceivingEvents()` guard was removed; `Window::HitTest` falls back to the control
  list (Window.cpp:326–338); mouse events bubble through the superView chain with
  per-view conversion (View.cpp:667–684 macro).
- **Resize law:** `View::SetFrameSize` calls `ResizeSubviews` + virtual `SizeChanged`
  (View.cpp:621–632) — port seam `View.sizeChanged()`; ScrollView contentView takes
  `RESIZE_WIDTH|RESIZE_HEIGHT, OR` + `ResizeAll` (ScrollView.cpp:96–97); TextContainer
  lays out at SHRT_MAX width under RESIZE_WIDTH (TextContainer.cpp:558–566).
- **SpanSelector rewrite (TextArea.cpp:18–95):** `RESIZE_WIDTH NAND`, `numWidth =
StringSizeWidth("N. - ") + 3`, spans `ResizeHorizontal`, `SizeChanged` relayouts, a
  numbered selector registers a global EventMgr KeyDown monitor (digits 1–9 select — the
  pane never takes focus) and unregisters it on clear; the context id IS the monitor id,
  lists stay −1 (TextArea.cpp:65–72). Deviation: the number prefix is concatenated into
  the span text (no TextSpan numFrame hanging indent).
- **Select action key (TextArea.h:220):** `Action::Select = ACTION_CUSTOM(0)`, the same
  numeric key as CustomAction/EndReached; DialogHandler.cpp:436 binds it on MsgSys. The
  port enum had no `Select`, so `toActionKey` fell back to `ACTION_DEFAULT_KEY` and
  silently _replaced_ the pane's Click handler — selection never reached
  `DialogChoose`. Live AR0604 now advances through states (probe
  `scripts/probe-click-option.mjs`: state 26 → reply "I'm not going anywhere…" → state
  31, engine-drawn CONTINUE button).
- **Handler recursion law (TextArea.cpp:546–560, 145):** UpdateState remembers the
  context _before_ MakeSelection, so the recursive UpdateStateWithSelection re-fires the
  Select handler — "beware, this will recursively call this function" — pinned as a
  double fire, not a bug.
- **Classic pane via host seam:** pane width is CHU-authored
  (`CHUImporter::GetWindow` reads the WE region verbatim, CHUImporter.cpp:402–412);
  GemRB picks GUIW13 (1206px) for >1200px stages (GUICommon.py:55, "kinda works").
  Commercial BG2:EE scales its classic UI to widescreen, which is exactly the
  HasWideScreenMod branch (GUICommon.py:42–46 → GUIW10, 855px). The host reports EE as
  mod-equivalent (`apps/game/main.js`) — a documented seam deviation, the engine chain
  untouched. EE sprite sizes verified: small 50, medium 140, large 300
  (`guwbtp29/guiwdmb9/guwbtp39`; MessageWindow.py:86–116).
- **Dialog button placement deviation:** GemRB parks Continue/End at the pane's left
  edge (GUIWORLD.py:32); commercial EE centers it under the pane — `GUIWORLD.openDialogButton`
  centers horizontally, vertical placement stays upstream.
- **Dirty bubble deviation:** the boolean dirty flag replaces the DirtyAreas rectangle
  list (r1016 law), so `View.markDirty` now marks ancestors eagerly — the faithful
  emulation of the rectangle bubble through `DirtySuperViewRegions`
  (View.cpp:162–185); without it, removed option spans smear the window buffer
  (WindowManager.cpp:649–655 "smearing"). Residual: cleared rows can still smear in an
  expanded pane when the window repaint is gated; a headless redraw test is the next pin.
- **Pinned:** `gui-textarea-draw.test.js` (glyph blits inside the margin clip, option rows
  below state text), `gui-dialog-click.test.js` (screen MouseDown/Up through the pane
  selects the option under the cursor), `gui-spanselector.test.js` (digit monitor,
  unregister on clear/reinstall, Select handler fires with the option value incl. the
  upstream double-fire), `gui-dialog.test.js` (button centred under pane).

## 2026-11-25 — round 1102b: fixed 1024×768 video frame, host-scaled (owner directive)

- The host now runs **one fixed video mode** (`FRAME_W/FRAME_H = 1024×768` in
  `apps/game/main.js`): world + CHU GUI render into that frame, and the host
  letterboxes/scales it to any viewport. GemRB's law: the whole engine runs at
  `Video::screenSize` (Video.cpp:54–69); CHU windows are authored regions
  (CHUImporter.cpp:402–412), never resized; `GUICommon.GetWindowPack` reads
  `SV_WIDTH/SV_HEIGHT` (GUICommon.py:21–71). 1024×768 is the mode GUIW10 was
  authored for, so every window lands at its authored region and the pack ladder
  reads the video mode exactly — the stage-CSS seam and the EE
  `HasWideScreenMod` stand-in are retired.
- Scaling is a **platform seam** (drawing), cited here; the engine never sees the
  browser size (rule 14). `image-rendering: auto` gives smooth scaling; a later
  milestone may switch the platform driver to WebGL with post-processing shaders
  (CRT, FSR-like scaling) and a resizable window mode.
- Input mapping is unaffected: client→canvas coordinates already scale by the
  canvas rect ratio (main.js pointer handlers), so authored CHU hit-testing holds
  at any display size.

## 2026-11-25 — round 1103: view aliases + NOT_DLG dialogue law; EE side-hide deviation retracted

- **View alias law (GUIScript.cpp:1087–1107):** scripts resolve windows by the
  alias they register — MessageWindow.py:28–45 adds MSGWIN, HIDE_CUT 0, MsgSys,
  ACTWIN, HIDE_CUT 1, NOT_DLG 0; :56–58 OPTWIN, HIDE_CUT 2, NOT_DLG 1;
  PortraitWindow.py:262 PORTWIN (MessageWindow.py:62–63 add its HIDE_CUT 3 /
  NOT_DLG 2). The host HUD had only GAMEWIN aliased, so every
  `GemRB.GetView("OPTWIN")` call silently returned nothing. HUD now registers the
  exact upstream alias set.
- **Dialogue greys, not hides:** `DialogHandler::BeginDialog/EndDialog` call
  `ToggleViewsEnabled(false/true, "NOT_DLG")` (DialogHandler.cpp:112,166;
  Interface.cpp:1849–1853 sets the Disabled flag). Game.cpp:1662 disables it on
  party death. The engine seam in boot.js was a no-op; it now runs the engine's
  own law through GUIScriptInterface.GetViews. The earlier “hide OPTWIN/PORTWIN
  during dialogue” deviation is **retracted** — live screenshots show the
  authored disabled look (dimmed bar + side columns), matching GemRB.
- **Smearing pin (WindowManager.cpp:649–655):** `gui-spanselector.test.js` now
  proves clearing dialog options dirties the window and its opaque background
  blit erases the leftover rows (the boolean-flag emulation of the upstream
  dirty-rectangle bubble).

## 2026-11-25 — round 1104: Party AI button wired through the keymap law

- **Keymap repoint law (GUIScript.cpp:2986–2996):** `Button.SetHotKey("Toggle_AI",
True)` resolves the keymap.2da row and repoints OnPress at its module function,
  so a click and the hotkey run the same handler. The host's keymap table had
  `MenuWindow.AIPress` but the row's function name is **Toggle_AI**, so clicking
  the portrait-pane Party AI button hit no handler. `MenuWindow.Toggle_AI` now
  routes to the engine's `aiPress(1, svc)` (`MenuWindow.py:277–305`): XORs
  `CS_PARTY_AI` (`Game.h:68`, via `Game::SetControlStatus`), updates the
  `AI` var, tooltip and button state. `Scriptable.js:569` mirrors
  `Scriptable.cpp:337` — NPCs script at one script/frame while AI is off.
- **Alias ownership moved to the engine scripts:** the host HUD had registered
  MSGWIN/OPTWIN/PORTWIN/... aliases itself, duplicating the ported scripts and
  emitting "alias refused" warnings. The engine's `MessageWindow.js:121–266`
  (MessageWindow.py:28–63) and `PortraitWindow.js:312` own them; the host keeps
  only GAMEWIN (Interface.cpp:564). `ACTWIN` was missing entirely —
  `ActionsWindow.js` now aliases it at bind time (ActionsWindow.py:125: "needs to
  happen before the first update").
- Live: real click on GUIW10 window 1 control 6 flips the tooltip through the
  Enable/Deactivate strings and the button state; `performAction(Click)` toggles
  `game.controlStatus & CS_PARTY_AI`. The chip look is the authored GUIBTACT
  frames 46–49 (`PortraitWindow.py:289–290`); EE ships those chips taller than
  the classic frames — kept faithful, polish later by override.

## 2026-11-25 — round 1105: map-page fog perf (the 5fps culprit)

- **Measured cause:** `MapControl::DrawFog` (MapControl.cpp:45–68) walks every pixel
  of the small-map MOS (~1M cells). The port allocated a `Point` object per unexplored
  cell (~991k/frame) and the canvas seam drew each with a separate `fillRect` —
  125 ms per `drawWindows` call ⇒ ~5 fps with the map page open. The redraw every
  frame is _authentic_: `View::NeedsDraw` returns true for animated views
  (View.cpp:96–104) and MapControl is animated (actor dots move — pinned in
  `gui-map-control.test.js`).
- **Ported shape law:** upstream accumulates `std::vector<BasePoint>` — contiguous
  row-major 2-int storage. JS equivalent = a packed `Int32Array` of (x,y) pairs;
  the reused scratch game-position point mirrors the C++ stack copy. No algorithm
  change: same divide-by-mosRgn mapping, same row order
  (gui-map-control.test.js now pins the packed row-major output).
- **Platform seam (rule 13, video boundary):** `drawPointsImp` (SDL20Video.cpp:651–663)
  batches contiguous same-row runs into one `fillPx` span; identical pixels, same
  order. 125 ms → 5 ms per frame on the fixed 1024×768 frame, live-measured.

## 2026-11-25 — round 1106: page hotkeys live + live-test area map (owner)

- **Owner directive:** live UI checks use **AR0601** (no dialogue) for inventory /
  journal / records / spells / character, **AR0604** for dialogue, **AR0602** for
  cutscene scripting only. Recorded in `docs/engine/testing-areas.md` (with the law:
  `DialogHandler::BeginDialog` disables `NOT_DLG` views — DialogHandler.cpp:112,166 —
  so menu hotkeys are legitimately dead in a dialogue area) and referenced from
  AGENTS.md's doc map.
- **gameWin focus (Interface.cpp:882):** the HUD attaches GameControl and enables
  gameWin but never called `gamewin->Focus()`; without it `GetFocusWindow`
  (WindowManager.cpp:341–349) has no eligible window for TAB/ESCAPE handling and the
  GameControl key path is incomplete. Added the focused call.
- **Host keyboard gate removed:** main.js blocked _keys_ while a top window was open
  (`isWorldInputBlocked`) — a host stand-in for world-mouse gating. Upstream hotkeys
  run through the EventMgr hotkey table regardless of the open page
  (EventMgr.cpp:196–213, Button::HandleHotKey Button.cpp:713–722), so a second
  press must close the page. Keys now always dispatch to the engine; the gate stays
  for world mouse input. Live-verified in AR0601: j/m/r/i each open the authored
  page (864×710 GUIW frame, PAUSED dial, HUD bar decluttered) and close again.

## 2026-11-25 — round 1107: portrait presses run the GUICommonWindows law (not a host pick)

- PortraitWindow.py:198–205 previously called a host `svc.pick` seam — a stand-in for
  `GUICommonWindows.PortraitButtonOnPress/OnShiftPress` (rule 13). The buttons now
  invoke the engine functions directly: target-mode `ActOnPC`
  (GUIScript.cpp:6013–6027 → GameControl::PerformActionOn GameControl.cpp:2552–2648),
  the top-window `selectionChangeHandler` narrowing to `SelectPCSingle`,
  `SF_CENTERONACTOR` on re-click, `SELECT_REPLACE` selection, and shift/ctrl toggles
  via `Game::IsPCSelected`. Right-click: `OpenInventoryWindowClick`
  (GUICommonWindows.py:306–309) with needControls, plain press otherwise.
- Host seams (gui-window.js): `gameSelectPC`, `gameIsPCSelected`, `getTargetMode`,
  `actOnPC`, `gameSelectPCSingle`, `openInventoryWindow`, plus the
  `GUIINV.OpenInventoryWindow` keymap row.
- gui-hud.test.js re-pinned to the law's exact call sequence (EE + demo both pass);
  live AR0601: portrait click replaces selection, shift toggles, right-click selects
  the Fighter and opens the authored inventory page.

## 2026-11-25 — round 1108: SelectedSingle default + inventory windows live in their own packs

- `Game.h:246` — `SelectedSingle` defaults to **1**, not -1. Our default left
  `GetSelectedPCSingle` null right after boot, so the inventory page said "no
  selected PC" and its slot handlers never ran. Faithful default restored.
- `InventoryCommon.py:370,705,883,997,1037` load windows **from the GUIINV pack**
  (info/amount/name/picker windows), not the main window pack; `GUIOPT.py:134–382`
  likewise loads from `GUIOPT`. The engine was passing no pack, so these loads hit
  the GUIW pack and found nothing. Pack args added at all sites with cites.
- `WindowManager::LoadWindow` returned `null` silently when the pack had no such
  window; upstream `GUIScript.cpp:528` aborts. Rule 12: logged ERROR refusal added.
- Rule 12 marks: `OnDragItem` empty-slot lift and `DragItem` failed lift now log
  debug refusals; boot exposes `draggedItem()` debug seam; the HUD debug handle
  carries `chuName` (the resolved window pack).
- Live AR0601: right-clicking an inventory item now opens the authored GUIINV
  info window (frame 864×710, visible). Unit test pins the pack law
  (`gui-item-description.test.js` asserts `[5, "GUIINV"]`).

## 2026-11-25 — round 1109: one clock for timers (GetMilliseconds), inventory drag live

- GemRB runs ONE clock: `GetMilliseconds` feeds `Interface::SetTimer` and the
  MainLoop sweep (`Interface.cpp:1030–1039`), and `Timer.h:26–29` computes the
  fire date from the same clock. The host injected a `performance.now()`-based
  game clock while engine timers dated themselves with `Date.now()` — the sweep
  was always _behind_ every fire date, so `Control::DragOperation`'s
  `SetTimer(h, 0, 0)` (`Control.cpp:232–250`) never ran and inventory drag could
  never lift an item.
- Port seam: `Interface.setTimerClock(fn)` (stands in for the `GetMilliseconds`
  global); `boot` installs the host clock, so Timer fire dates and MainLoop's
  sweep agree by construction. The host clock is `Date.now`-based too, so save
  overlays that suspend it simply delay timers, exactly like a paused MainLoop.
- Live AR0601: a real mouse drag lifts the sword from slot 10 (cursor item
  `SW1H01`) and drops it into the empty slot 11; auto-equip refusal and empty-slot
  refusals log (rule 12). Debug seams `draggedItem`/`timerCount` moved to the
  FINAL boot result object (they had been added to an inner bundle object).
- `Control.dragOperation` logs its DragDropCreate scheduling (rule 12 mark);
  `gui-dragop.test.js` pins the one-clock law (zero-delay timer fires once, on
  the installed clock only).

## 2026-11-25 — round 1110: drag laws verified live (equip, portrait swap, records)

- Live AR0601 mouse drags now exercise the whole chain, and the results are the
  authored law:
  - Inventory grid → paperdoll: `GUIINV` binds `OnAutoEquip` as `DragDropDest`
    (`bg2/GUIINV.py:66`, `InventoryCommon.py:64–78`); the sword lifted from the
    grid equips into the doll slot and the source empties.
  - Portrait → portrait: `PortraitWindow.py:204` binds
    `GUICommonWindows.ButtonDragDestHandler` (`:299–313`), which runs
    `GameSwapPCs` — the party order swaps (`findPlayer(1)↔findPlayer(2)`) and
    `SelectedSingle` follows its PC.
- Records page (`GUIREC.py:88–215`) fills live: hotkey `CHARACTER_RECORD` (key
  `r`) loads window 24 from the GUIREC pack and the labels show the selected
  PC's abilities (STR 14 / DEX 16 / CON 10), class `FIGHTER`, race `human`.
- No code change; this is the verification pass that closes the r1109 drag fix
  (`Interface.setTimerClock`), whose scheduling log and refusal logs (rule 12)
  stayed silent exactly where success is lawful.

## 2026-11-25 — round 1111: journal fills, engine tooltip draws

- Journal page (`GUIJRNL.py`) verified live in AR0601: hotkey `j` loads window 2
  from the GUIJRNL pack; `UpdateLogWindow` fills the text area from the engine's
  journal store — an added quest entry renders as its title plus the date line
  (`Day 0, Hour 7 (14 Flamerule, 1369)`), and a missing TLK strref logs a warning
  instead of silently printing nothing (rule 12). Default section is Quests (1),
  chapter comes from the `CHAPTER` game variable, exactly upstream.
- The engine tooltip is the visible path (rule 13): hovering a portrait draws
  `WindowManager`'s tooltip — `FIGHTER / 84/84` — through the overlay buffer,
  built by `Interface::CreateTooltip` (`Interface.cpp:1973–1980`) from
  `game.ini` TooltipFont/TooltipBack and GUIColors. No host `title=` stands-in
  on CHU controls; the only remaining native `title=` is the world-object hover
  hint, which upstream has no CHU control for.
- Headless law already pinned (`gui-journal.test.js`, tooltip tests); this is the
  live-parity confirmation pass.

## 2026-11-25 — round 1112: dialogue replies are clickable live (AR0604)

- Real mouse dialogue in AR0604 runs the authored chain end to end:
  clicking the NPC opens the CHU dialog pane (855×300) with the speaker line;
  the menu hotkeys stay dead while the dialogue holds the views
  (`ToggleViewsEnabled(false,"NOT_DLG")`, DialogHandler.cpp:112,166 — pressing
  `i` opens nothing), exactly the documented law.
- Reply rows are `TextArea::SpanSelector` spans (TextArea.cpp:18–208); the
  release over a span selects it (`OnMouseUp`, :180–195) →
  `UpdateStateWithSelection` (:573–581) → the `Select`/`ACTION_CUSTOM(0)`
  handler (`DialogHandler.cpp:436`) → `DialogChoose` (:369–449) appends the
  next NPC line and re-presents options. Live proof: clicking reply row 2
  selected value 3 and the pane tail became the next authored line
  (`…RrrrRRAARGH! I WILL KILL YOU ALL!`); the following state had no replies
  (Continue-law path).
- Note for live probes: actor positions are `Scriptable.Pos` (not `.x/.y`);
  `FindNPC`/`FindPC` take a script-name string or one-based party index
  (`Game.cpp:171–205`), not a predicate.

## 2026-11-25 — round 1113: dialog continue/end window flow live (AR0604)

- After a reply, the reply-less state raised `DF_OPENENDWINDOW`; boot's
  `updateDialogBehaviour` ran `GUIWORLD.OpenEndMessageWindow`
  (`GUIWORLD.py:94–105` via `Interface.cpp:1939–1941`), the authored button
  ("end dialogue") appeared, and a real mouse click on it cleared the prompt.
- The views came back: pressing `i` right after the click opened the inventory
  page again — the `NOT_DLG` re-enable (`DialogHandler.cpp:166`) is the live
  path, not a host workaround.
- Live probe coordinates must come from the engine frame chain (window +
  control + selector + span origins × canvas scale); puppeteer rejects NaN, so
  probe points are validated before dispatch.

## 2026-11-25 — round 1114: item info window is authored content; dead seams gone

- Right-clicking an inventory item in AR0601 shows the authored GUIINV item
  window (`InventoryCommon.py:376–553`): "ITEM" header, the item icon BAM,
  the identified name ("Bastard Sword"), the full description and the
  STATISTICS block (damage, speed factor, proficiency type, weight), and the
  DONE button. Nothing host-drawn (rule 13).
- The retired host seams `svc.pick` / `svc.openInventory` have no callers left
  (`PortraitWindow` presses run `GUICommonWindows` law since r1107); the only
  inventory-open seam left is `svc.openInventoryWindow`
  (`GUICommonWindows.js:386` — a thin host seam for the same authored call) and
  `reopenInventory` for the store flow (`GUISTORE.js:1436`).
