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

## 2026-11-25 — round 1116: journal menu page tab law live (AR0601)

- The HUD menu button opens the authored Journal page (`GUIJRNL.py`), and the
  tab buttons are real engine controls: clicking **BY NAME** flips the sort
  header from "Sorted by date" to "Sorted by name" (`UpdateLogWindow` fills
  the title control), and reopening the page re-applies the module defaults
  (section Quests, sorted by date) exactly as upstream's module state.
- A live `addJournalEntry(strref, section, group, false)` entry renders with
  the game-date line (`Day 0, Hour 7 (14 Flamerule, 1369)`) — the engine owns
  the date law, the host projects nothing.
- Dialogue continue/end flags are pinned headlessly (`dialog-handler.test.js`
  asserts `DF_OPENCONTINUEWINDOW`; `gui-dialog.test.js` pins
  `OpenContinueMessageWindow` label 9372 and the DialogOption dispatch); the
  authored AR0604 flow exercises the end variant live.

## 2026-11-25 — round 1117: scroll ghosting fixed — background blits opaque

- Owner-reported symptom: scrolling the message window left faint traces of
  previously scrolled lines. Root cause: `View::DrawBackground`
  (`View.cpp:204–235`) called `video.blitSprite(sprite, dp, clip)` **without
  the flags argument**; `Video::blitSprite` then ran the flag bookkeeping on
  `undefined` and the web driver's `blitAlpha(undefined)` collapsed to `<= 0`
  — the window background was never blitted at all. GemRB's
  `BlitSprite(background, dp)` carries `BlitFlags::NONE` (`Video.h:150–157`),
  an opaque copy that erases the previous frame's glyphs.
- Fix: `View.js` passes `BlitFlags::NONE` explicitly; `Video.js` defaults
  `clip = null, flags = BlitFlags.NONE` on `blitSprite` so no caller can
  silently skip or blend a background.
- Pinned: `gui-draw.test.js` asserts the background sprite is blitted with
  `BlitFlags::NONE`. Live AR0604 scroll frames are clean (grb-tmp probes).

## 2026-11-25 — round 1118: bottom action bar geometry is authored GUIW10, not a bug

- Owner-reported "wrong size": right black rectangle (~26 px) and a wide black
  cell around the loot-all diamond. Live dump matched CHU pack **GUIW10**
  exactly (`grb-tmp` dumps of `data/GUICHUI.bif` locator 20, window 3):
  window `770×58` at `x0,y710`, bg MOS **GUWBTP10**, buttons `54×54` at
  `x=68,122,177,231,299,353,407,461,528,582,636,689`, loot-all control 63 at
  `x9,y13,32×32`.
- The black strip is authored: `GUWBTP10` decodes to **744×57** (`GUIMosc.bif`
  locator 112), so `View::DrawBackground` (`View.cpp:204–235`) paints 744 px
  and leaves the window's last 26 px uncovered — upstream carries the same
  caveat comment ("areas outside the BG wouldn't get redrawn"). The loot-all
  diamond is a 32×32 BAM inside a black-left cell in GUIW10 as authored; the
  full-width EE bar belongs to **GUIW13**, which GemRB only picks when
  `width > 1200` (`GUICommon.py:25–47 GetWindowPack`). Our fixed video frame
  is 1024×768, so GUIW10 is the correct pack.
- No code change: the layout is the CHU, not our renderer. A wider bar is a
  later "look" milestone (GUIW13 + resizable window), layered by overriding
  at a seam, not by repositioning controls here.

## Round 1119 — LevelUp proficiency window: pack arg, star sprites, scrollbar paging (GUIREC 3)

- `LevelUp.py:63` passes **LoadWindow(3, "GUIREC")**; the host seam defaulted the pack
  to the HUD's GUIW pack, so the alias lookup landed on the HUD action bar (same id 3)
  and the level-up script silently rewired the wrong window. The pack argument is now
  mandatory in `GUIScripts/LevelUp.js` — same law as r1108's pack fix.
- **ProfsRedraw** (`LUProfsSelection.py:316–373`) ported fully for BG2/EE: invalid
  weapprof rows stay in their positions (`:262–264` only subtract them from ProfCount);
  a row with MaxProf 0 disables its +/- pair AND sets NO_IMAGE on both (`:340–347`);
  stars get `SetSprites("GUIPFC",0,0,0,0,0)` every redraw (`:365`, GUIScript.cpp:2386–2414)
  and NO_IMAGE per allocated star count (`:366–371`). The skip list feeds the scrollbar's
  starting value (`:373`), then `SetVarAssoc("ProfsTopIndex", value, 0, ProfCount)` and
  `AddScrollbarProxy` over the press column (`:308–312`).
- Host `windowServices` gained `getAnimationFactory` (the BAM factory seam the
  SetSprites binding uses). Live AR0601: LEVEL UP opens the authored window — prof-points
  label, weapon rows, +/- allocation, star sprite visible, wheel-scroll shifts the row
  window (Bastard Sword → Two-Handed Sword). Pinned in gui-levelup.test.js (star NO_IMAGE
  law, scroll shift); fighter gains a prof point crossing level 5→6 (profs.2da RATE).
- Probe law learned: GUI scripts that `await` (levelUp, dialog) must settle before a
  live probe asserts modal state; synchronous checks read the pre-await state.

## Round 1120 — lessons-learned doc + rule 17 (refresh every 10–20 commits)

- `docs/engine/lessons-learned.md` (owner directive): recurring error classes distilled
  from recent commits with **generic prevention rules** — dropped seam arguments
  (pack r1108/r1119, blit flags r1117), `undefined`-as-skip platform adapters, one-clock
  (r1109), header defaults (r1108), pack/id window collisions (r1119), asserting state
  before an async GUI flow settles (r1119 probe), probes guessing live shapes
  (`controls` is a Map; packed action keys; real mouse events), authored geometry vs
  "renderer bug" (r1118), host gates vs EventMgr hotkey law (r1106), erase/dirty law
  (r1117), silent refusals (rule 12), 2DA base-0 parse semantics, and table-derived
  test expectations instead of remembered constants.
- AGENTS.md gains **rule 17**: consult the file before porting/UI work; every 10–20
  commits re-audit the commits since the last refresh and append new recurring classes
  (generic rules only; per-round detail stays in decisions.md). Doc-map row added.

## Round 1121 — LUSkillsSelection port + LevelUp Done gating (RedrawSkills)

- `GUIScripts/LUSkillsSelection.js`: SetupSkillsWindow offset branches (:69–137 BG2/EE
  levelup press 120 / +/- 17–24 / sum 37 / names 32 / points 43 / textarea 110 /
  scrollbar 109; classic, dualclass, chargen, PST branches dispatched generically),
  GetAvailableSkillPoints (:200–296: THIEFSKILL detection via clskills, thiefscl kit
  column with class fallback, thiefskl START_POINTS/LEVEL_POINTS, cap by total
  assignable, display mods = stat − base), SkillsRedraw (:318–350 enable/disable +
  NO_IMAGE law), SkillIncrease/DecreasePress (:370–408, refund only above base,
  LUSKILLS_MAX 250), SkillsSave (:420–423 write value − display mod).
  Deviation: Window.AliasControls pairs kept as local refs (numeric scripting refs).
- `LevelUp.js`: autohide skill rows (:254–257 HideSkills), SetupSkillsWindow call,
  shared RedrawSkills (:294–316) gates ACCEPT on profs+skills points (HLACount stays
  0 until lunumab/HLA lands); Done press commits ProfsSave + SkillsSave (:458–477).
- Unit tests: fighter window Done-gating + thief allocation law (EE green; classic
  demo skipped — the demo install ships no THIEFSCL.2DA/THIEFSKL.2DA, named skip).
  Fixture law learned: IE_CLASS is the clastext CLASSID (THIEF=4), not the
  classes.2da row index — added as lessons-learned class 14.
- Live AR0601: fighter level 9 window shows blank SKILLS column, +/- rows, scrollbar,
  ACCEPT disabled while a proficiency point remains.

## Round 1122 — priest spell save (GetNewSpells / SaveNewSpells / LearnPriestSpells)

- `Spellbook.js`: GetClassFlag (:898–905 cleric/paladin 0x4000, druid/ranger/shaman
  0x8000), GetPriestSpellTable (:627–633 MXSPLDRU→MXSPLPRS fallback),
  GetLearnablePriestSpells (:590–623 aligns col3→col5 usability vs SpellExclusion
  (ExclusionSchool), SpellDivine (PriestType, GUIScript.cpp:8371), hidespl skip),
  LearnPriestSpells (:749–768, min(7) cap). IWD2 domain walk logged pending.
- `LevelUp.js`: GetNewSpells (:603–657 per-class MXSPL slot counts incl. specialist
  +1), divine/wizard slot news (:392–412, 5373/5374 + token LEVEL 61269), and
  SaveNewSpells (:648–700) on Done: SetMemorizableSpellsCount per level, then
  LearnPriestSpells for castable divine levels.
- Unit test EE: cleric 2→4 shows divine slot news, Done learns priest spell level 2
  (SPPR2xx); prof points must be spent first (RedrawSkills gate).
- Seam lesson: script helper seams (getSpell) must be in the service bag of every
  caller — a missing one silently no-ops the learn path; added to lessons class 2.

## Round 1123 — GetStatOverview: the full record sheet behind the LevelUp INFORMATION button

- `GUIRECCommon.js`: TypeSetStats (:594–690) — tuple formatter with the '+', 'p',
  's', 'x', 'a' (states-font icon), 'c', '0' types, heading fallback, [p] wrapping,
  PST noP law; GetValidSkill (:486–500) with the BG2 MOVE_SILENTLY rename;
  GetAbilityBonuses (:510–565) and GetBonusSpells (:567–589).
- `GUIREC.js`: GetStatOverview (:256–282) with all limbs — GetClassTitles
  (:283–397 multi/dual/single + level drain, MIXED strrefs expanded via GTV_REF),
  GetEffectIcons (:398–413 statdesc cycle−66), GetProficiencies (:415–445
  dual-wield off-hand, odd-APR icon), GetLore, GetMagicResistance,
  GetPartyReputation (reptxt clamp 20), GetSkills (haterace, BG2 additions,
  Layhands SPCL211), GetActiveAIscript, GetSavingThrows, GetWeaponProficiencies
  (BG2EE offset 8), GetACBonuses, GetResistances (per-game strref sets),
  GetWeaponStyleBonuses (stylbonu "STYLE-profcount").
- `GUICommon.js`: IsWarrior (:644–672). `LUCommon.js`: GetNextLevelExp (:15–25).
- `LevelUp.js`: LevelUpInfoPress (:442–456) wired — press 1 shows news,
  press 2 shows the overview with LevelDiff (post-level-up preview).
- Host `windowServices` gained getTokenDictionary (core->GetTokenDictionary) so
  <CLASS>/<LEVEL>/<EXPERIENCE>/<NEXTLEVEL>/<SPELLLEVEL> resolve in TLK strings.
- Live AR0601: fighter lvl 11 overview with Experience line, Saving Throws,
  Armor Class Modifiers, Ability Bonuses, Resistances (first press keeps news —
  the InfoCounter law).

## Round 1124 — DualClass.py: the authored dual-class window chain replaces the host seam

- `GUIScripts/DualClass.js`: DualClassWindow (:40–125, GUIREC 5), DCMainClassPress
  (:292–349, GUIREC 6 with CanDualInto :402–437 gates — dualclas kit row,
  aligns col3 hex→col4 conversion, alignmnt, abdcdsrq MIN_*), DCClassSelect
  (:351–383), DCClassDonePress (:385–399), DCMainSkillsPress → DCOpenProfsWindow
  (:458–493, GUIREC 15), DCProfsRedraw/Done (:495–541 — mage slot count from the
  class spell table, priest/druid casting mask via GetRowName(0), spell _window_
  pending on LUSpellSelection and logged), OpenSkillsWindow (:553–585, GUIREC 7),
  back/cancel steps (:247–278), DCMainDonePress (:135–245) through the engine
  core dualClass (MC_WAS flag, combo row, swap layout, XP, THAC0/saves,
  usability). Wizard-slot zeroing moved out of core/DualClass.js to the GUI
  (DualClass.py:530–534 guards NewMageSpells).
- `LUProfsSelection.js`: SetupProfsWindow (:60–313) ported — the BG2/EE offset
  ladder (levelup 36/1/48/24/112/7/110/108, dualclass 40/50/0/41/66/8/74/78,
  chargen 9/11/27/1/69/8/68/78), FIRST_LEVEL points (:188–190), rate/multi
  budget (:192–218), assignable cap (:281–283), ProfsRedraw (:339–373), press/+/-
  (:375–427 with ProfsCallback), scrollbar (:306–312), ProfsSave dualclass
  back-bits law (:438–444), ProfsNullify. LevelUp.js now runs on this shared
  limb (no duplicated +/- law).
- `LUSkillsSelection.js`: SkillsNullify (:426–433) added to the setup state.
- `GUIREC.js`: records button 0 → openDualClassWindow; the host `onDualClass`
  seam deleted (rule 13); host gained the `dualClass` service seam.
- Fixture law: party CREs carry the extended alignment byte (aligns col3 hex,
  TRUE_NEUTRAL 0x22) and dual-class targets need 17 in the gating prime stat
  (abdcdsrq) — CHARBASE defaults refuse, like GemRB.
- EE unit pins 5→6→15→7 with the swap layout (IE_LEVEL 7 parked, IE_LEVEL2 1),
  XP reset and wizard slots from MXSPLWIZ. Live AR0601: records button enables
  with INT 17 + 0x22, chain opens, Done dual-classes.

## Round 1125 — spellbook descriptions, owning-Window callbacks, modal presses (2026-11-25)

- Live GUIMG/GUIPR verification found three contract breaks in the authored
  spellbook path. SPL V1 `SpellDesc` / `SpellDescIdentified` strrefs at bytes
  80 / 84 were neither decoded nor mapped (`plugins/SPLImporter/SPLImporter.cpp:119–120`;
  NearInfinity `src/org/infinity/resource/spl/SplResource.java:379–380`), so the
  information modal had a valid spell but no description. `SPLImporter.js` now
  carries both fields onto `Spell`; synthetic decode/import, real-disc and
  stock-EE tests resolve the strrefs and assert the visible modal text.
- Mage and priest memorize completion callbacks used `btn.superView`, but the
  Python `btn.Window` attribute is assigned from `View::GetWindow()`
  (`GUIScripts/GUIMG.py:318`, `GUIScripts/GUIPR.py:227`,
  `plugins/GUIScript/GUIScript.cpp:13502–13515`, `core/GUI/View.cpp:467–473`).
  Both callbacks now use `btn.getWindow()`; their tests deliberately nest the
  button under a non-Window immediate parent so the old shortcut fails.
- The host's capture-phase `pointerdown` modal guard cancelled every press on
  the engine canvas, suppressing compatibility mouse events before
  `WindowManager` could route them. Deleted the stand-in: upstream
  `NextEventWindow` already makes the modal the sole target, including presses
  outside its frame (`core/GUI/WindowManager.cpp:362–397,456–473`). Added a
  headless press/release pin proving a modal Button receives its Click and
  closes while the world receives nothing; extended lessons-learned class 9
  and the window-input spec with the generic prevention rule.
- Live Chromium / stock BG2:EE AR0602: mage and priest books open and pause,
  repage, memorize, show fully laid-out Magic Missile / Bless descriptions,
  close with Back, cancel and confirm unmemorization, then restore the HUD and
  unpause. No browser page errors. Specs updated in
  `specs/spellbook-learning.md` and `specs/bitmap-resources.md`.
- Gate hygiene: the three split manifests are generated by
  `scripts/manifest-io.mjs` with its canonical tabbed JSON layout. `biome.json`
  now disables only the formatter for those generated files (lint stays on),
  preventing `check:fix` from rewriting roughly 1,500 unrelated array-layout
  lines after every `port:report`.
- Report usability: `scripts/port-status.mjs` now leads with at-a-glance
  metrics, places verification beside completeness, renders pending work as
  scannable item summaries with collapsible detail/cites, limits the remaining
  LOC table to the top 20 files, and resolves source links. `verify-status.mjs`
  fills a placeholder in that layout and collapses the per-file marker table.
  The authored-GUI queue item carries a concise `summary`; its full history
  remains in the manifest, spec and decision log.

## Round 1126 — authored Gameplay Options controls (2026-11-25)

- Stock BG2:EE authors Tooltips, Gore, Infravision and Weather in `GUIOPT:8`,
  but the JS page left those controls disabled; its BG2/EE Assign Keys button
  also had no action. `GUIScripts/GUIOPT.py:292–338` and
  `GUIScripts/GUIOPTControls.py:31–107` are the authority for the control ids,
  buddy labels, strrefs, dictionary variables, factors and help callbacks.
- `GUIScripts/GUIOPT.js` now binds all four authored sliders and five
  checkboxes through the shared helpers. Slider values use the upstream
  `SetVarAssoc` multiplier and update on movement; checkbox presses XOR their
  dictionary bit and refresh SELECTED/UNPRESSED. Buddy labels inherit the
  control tooltip and show the authored help text. Nightmare Mode still locks
  Difficulty, and Done still saves the configuration.
- Added the missing defaults (`Tooltips=50`, `Gore=0`, `Infravision=1`,
  `Weather=1`, plus the other newly interactive gameplay values) to
  `gameplayOptionDefaults`, which is also the host persistence contract.
  Existing engine consumers already read these dictionary values dynamically.
- Button 51 now carries strref 816 and an enabled Click action. Its upstream
  target only prints a TODO (`GUIOPT.py:528–531`), so the port logs that warning
  and returns rather than fabricating a hotkey editor.
- `gui-options.test.js` pins the synthetic authored layout and both real-data
  paths. Live stock BG2:EE AR0601 verification dragged Tooltips from step 5 to
  6 (`Tooltips=60`), toggled Gore/Infravision/Weather with matching visible
  states, checked buddy tooltips/help, clicked Assign Keys, and saw no page
  errors. The behavior is documented in `specs/gui-controls-draw.md`.

## Round 1127 — authored Character Sounds controls (2026-11-25)

- Audio Options control 13 was visible but disabled even though
  `GUIScripts/GUIOPT.py:218` assigns it `OpenCharacterSoundsWindow`. The JS port
  now opens authored `GUIOPT:12` with help control 16, Done 24 and Cancel 25.
- Ported the three authored checkboxes (Subtitles, Attack Sounds, Footsteps)
  and both frequency radio groups (Command 8/9/10, Selection 58/59/60), including
  their buddy labels, strrefs, values 3/2/1, help actions and selected-state
  refresh (`GUIOPT.py:242–282`; `GUIOPTControls.py:51–99,143–164`). The radio
  buddy calls have no focused text, so their BG2 Click clears help exactly as
  `SetText(None)` does upstream (`GUIScript.cpp:1342–1347`).
- Added the five upstream defaults to `gameplayOptionDefaults`, preserving the
  host persistence contract. `setGameplayOption` now refreshes Actor config on
  every non-startup write, matching `GemRB_SetVar`
  (`GUIScript.cpp:3971–3974`); Attack Sounds and Footsteps therefore reach
  `CFGCache` immediately (`Actor.cpp:1577–1585`).
- Audio Done/Cancel now save after closing, while Character Sounds Done/Cancel
  only close the child (`GUIOPT.py:204–206,250–251`). Synthetic, classic BG2 and
  stock BG2:EE tests pin the full chain. Live AR0601 mouse verification opened
  the child, toggled all checkboxes and both radio groups, checked help/state,
  and closed both windows with no page errors. The law is recorded in
  `specs/gui-controls-draw.md`.
