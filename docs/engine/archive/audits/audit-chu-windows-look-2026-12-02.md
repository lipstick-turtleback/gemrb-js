# BG2:EE CHU window audit — logic, quality, 1:1 parity and look

December 2, 2026 · port baseline `5a61e026` (`truthfulness-sweep`) · GemRB oracle at
`_blobs_/gemrb-master/gemrb/` · install `_blobs_/Baldur's Gate II Enhanced Edition`.

## What was audited and how

Every authored CHU window record of the shipped BG2:EE install — **35 packs,
476 window records, 4 449 control records** — was instantiated through the port's
own import and draw path, rendered to PNG, and swept with input. Two questions per
window: _does it look right_ and _does it behave right_.

The tooling this audit needed did not exist, so it was built and is now permanent
([`chu-window-audit-harness.md`](../../verification/chu-window-audit-harness.md)):

- `npm run chu:gallery` — `tools/chu-gallery.mjs`: one PNG per window record
  (engine-drawn: `parseChu` → `createWindowFromChu` → `WindowManager::DrawWindows`
  → `SDL20VideoDriver` over `@grb/sdl`'s CPU backend), one contact sheet per pack,
  and `manifest.json` with every imported control's geometry plus the engine's own
  `Log()` diagnostics for that record.
- `npm run chu:interact` — `tools/chu-interact.mjs`: `MouseMove`/`Down`/`Up`/`Scroll`
  at every control, reporting created?, action keys, consumed?, exceptions.

Results: **476/476 records render, 4 449/4 449 controls exist, 0 exceptions**,
208 controls carry import-time actions (the rest are wired by GUI scripts at open
time). Full pass peaks ~1.9 GiB tree RSS under the rule-22 guard, ~70 s.

The work was split across auditors by subsystem and pack group; each compared code
against the GemRB sources and used the harness for evidence. Coverage and gaps are
listed honestly in [Coverage](#coverage-and-what-is-not-verified) — several groups
were cut short by infrastructure failures, and their scope is marked as such.

## Result in one paragraph

The port's CHU import and draw law are genuinely 1:1, verified on real data rather
than by reading: every drawn control sits at its authored rect in authored z-order,
the window composition (game window → back-to-front list with the occlusion cull →
HUD → modal shadow/frame → cursor → tooltip) reproduces upstream's call order, and
button state→frame, text clipping and the TextArea/ScrollView nesting hold on
pixels. What the audit found is not draw bugs but **six behaviour/wiring bugs** —
one of them a real gameplay bug (a stale clickable spell icon after repaging) and
two player-visible store bugs — plus a large body of **data facts**: BG2:EE ships
legacy CHU records whose art it no longer contains, and several packs that no
script opens in GemRB either.

## Findings

| ID        | Sev       | Where                                                                                                | What is wrong                                                                                                                                                                                                                                                                                                                                                                                                                                     | Oracle                                                                                                                                                                                                                             | Port                                                                                                                                                                                                                                             |
| --------- | --------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **SB-1**  | **P1**    | `GUIMG:2` mage/sorcerer book, `GUIPR:2` priest book — the known-spell grid (controls 27…50)          | After a repage, the **first unused book button is never cleared**: it keeps the previous page's icon, its `Value` (book index) and a live `OnPress`. Clicking it memorises the wrong level's spell, and the page shows one slot of stale art. Probe: mage level 1 (4 known) → controls 27–30 filled; page to level 2 (1 known) → 27 refilled, **28 still `live:true, value:1, icon set`**, 29/30 correctly cleared; priest reproduces it at 28.   | `GUIMG.py:212,225` — Python's fill loop leaves `i == known_cnt-1`, so `range(i+1, btncount)` starts at the first _unused_ button; same shape in `GUIPR.py:141–163`.                                                                | `GUIScripts/GUIMG.js:328` (`for (i += 1; i < btnCount; i++)` after a fill loop that leaves `i == knownCnt`), identical at `GUIPR.js:231`. Fix: `for (let j = Math.max(knownCnt, 0); j < btnCount; j++)`.                                         |
| **STO-1** | **P2**    | `GUISTORE:7` rent/rooms (and the price law in 1/2/14/16)                                             | Rooms the SST marks unavailable are still drawn as available, priced and **clickable**: selecting one enables Rent, and Rent charges gold and rests. 27 such rows exist in shipped BG2:EE inns (e.g. `BERNARD` rooms 2/3), 547 across the 155 STOs with room data.                                                                                                                                                                                | `GUISTORE.py:916–935` gates each row on `Store['StoreRoomPrices'][i]`, and `GUIScript.cpp:7134–7145` builds that tuple with `Py_None` for every room whose `AvailableRooms` bit is clear; `:1965–1978` prices from the same tuple. | `GUIScripts/GUISTORE.js:1435` (`const ok = session.store.RoomPrices[i]` — a 0-only test), `:1477,1498,1499` (charge `addGold` directly instead of `StoreSession.rentRoom`, which does gate on `AvailableRooms`, `core/StoreSession.js:475–483`). |
| **STO-2** | **P2**    | `GUISTORE:2` shop pane, `GUISTORE:16`                                                                | Double-clicking a bag/pouch in a shop's right column **silently does nothing**: the host opens a _second_ `GUISTORE:2` (already registered, so `openWindowOnce` returns null) and clobbers the module globals on the way. Bags therefore cannot be opened from inside a shop.                                                                                                                                                                     | `GUISTORE.py:1136–1168` — `LoadRighthandStore` turns the **existing** window's right column into the bag (`GUIScript.cpp:6677–6690`) and `CloseBag` redraws the same window (`:1264–1272`).                                        | `GUIScripts/GUISTORE.js:419–429` (`svc.loadRighthandStore`), host `apps/game/main.js:1620` → second `openStoreWindow`; `GUISCRIPT.js:1637` `if (!topwin) return null`; probe `grb-tmp/chu-stores-once.mjs` shows the second open returning null. |
| **HUD-1** | **P2**    | `GUIW*` win 3 (ACTWIN) action bar: weapon/item slots and the quick-weapon/quick-item rows            | Item tooltips read a **raw StrRef number** (`6737`) instead of the item name (`Bastard Sword`) on the action bar. Every other tooltip call site resolves correctly, so this is a one-line outlier.                                                                                                                                                                                                                                                | `GUIScript.cpp:6578` resolves through `SetViewTooltipFromRef(btn, item->GetItemName(tooltip == 2))` (`:1399–1405`).                                                                                                                | `plugins/GUIScript/GUIScript.js:1359` `btn.setTooltip(item.getItemName(tooltip === 2))` — bypasses `setViewTooltip` (`:1500`), which `InventoryCommon.js:800` uses correctly. Re-verified by reading both sides.                                 |
| **DL-01** | **P2**    | every button with a hotkey tooltip (all 2 914 authored buttons are textless; script-set labels only) | The port transforms button text at draw time and keeps the raw member, so `QueryText()`/`TooltipText()` return the untransformed casing where GemRB returns the transformed one: with `UPPER_BUTTON_TEXT` (a BG2 feature) every button is `CAPS`, so hotkey tooltips read `O: Options` instead of `O: OPTIONS`. A script that sets `CAPS` _after_ `SetText` also keeps its original label in the port. The port's own comment misstates upstream. | `core/GUI/Button.cpp:549–562` — `SetText` mutates `Text` in place (`StringToLower`/`StringToUpper`); `Button.h:132 QueryText` returns that mutated member, which `TooltipText` (`Button.cpp:433`) prefixes.                        | `core/GUI/Button.js:173–181` (`setText` keeps `this.text` raw), `:875–879` (`buttonText()`), `:183–190` (`queryText()` returns the raw member, with a comment claiming upstream does too).                                                       |
| STO-3     | P3        | `GUISTORE:2/6` bag flows                                                                             | Upstream's "the store was opened from the inventory pane" flag (`Inventory = GemRB.GetView("WIN_INV") is not None`) is dropped at the host seam: `svc.inventoryMode` is read once and **never written anywhere** in `packages/` or `apps/`. Latent: bag-in-bag guard dead, `Inventory` decisions ride `StoreType ∈ {4,5}` instead.                                                                                                                | `GUISTORE.py:134,320,373,387,1198,1222,1233,1254`; `:168` sets the flag.                                                                                                                                                           | `GUIScripts/GUISTORE.js:417`; host takes `fromInventory` (`apps/game/gui-window.js:851`, passed at `main.js:1427`) but never forwards it.                                                                                                        |
| DL-02     | P3        | any wrapped text (350 TextAreas)                                                                     | `stringSize` kerns inside a word; upstream only kerns once `lineW > 0`, so line breaks can differ. **Inert on this install**: only `TTFFont` populates a kerning table and no face-raster driver is wired, so all 14 `fonts.2da` rows resolve to BAM fonts with empty kerning (measured 0 offsets → byte-identical layout). Becomes real the day a TTF driver lands.                                                                              | `core/GUI/TextSystem/Font.cpp:585–591` vs `RenderLine:454`.                                                                                                                                                                        | `core/GUI/TextSystem/Font.js:156–181` (a documented `PORT DEVIATION` that fixes a wrap bug).                                                                                                                                                     |
| DL-03     | P3        | every frame, every window                                                                            | `drawWindows` re-derives the screen size and re-frames the game window each frame, so a device resize reallocates the game-window and scale buffers mid-frame (upstream never resizes it); `invalidateDirtySubviewRegions()`/`dirtySuperViewRegions()` walk the whole subtree per draw → O(n²) region walks on a 98-control window (allocates regions, retains none). Rule 21 only; steady-state frames unaffected.                               | `core/GUI/WindowManager.cpp:53,629–655`; `core/GUI/View.cpp:106–119,162–185`.                                                                                                                                                      | `core/GUI/WindowManager.js:326–330`; `core/GUI/View.js:731–741,769–776`.                                                                                                                                                                         |
| HUD-3     | P3        | `GUIW13/19/20` win 1 portrait pane ctl 9, `GameControl` TAB                                          | Reveal-details button and TAB handling diverge in edge cases (tooltip strref 74260 / toggle path).                                                                                                                                                                                                                                                                                                                                                | `GUIScripts/GUIPortraitCommon.py`, `core/GUI/GameControl.cpp`.                                                                                                                                                                     | `GUIScripts/PortraitWindow.js:305–318,372`.                                                                                                                                                                                                      |
| HUD-4     | P3        | `GUIW*` win 3                                                                                        | Invented, untranslated tooltip literals where upstream uses strrefs: `ActionsWindow.js:556` (`F${i+1} · Thieving — pick locks, …` overwrites the `guibtact` strref), `:738` (`Formation ${i+1}`). Violates rule 13/12 (no home-grown strings standing in for engine data).                                                                                                                                                                        | `GUIScripts/ActionsWindow.py` uses `GetString` refs from `guibtact.2da`.                                                                                                                                                           | `GUIScripts/ActionsWindow.js:556,738`.                                                                                                                                                                                                           |
| HUD-5     | P3        | `GUIW08` message window                                                                              | `mwBG` recurses with `pack: "GUIW08"` and then cannot find the message-window background for that pack (`MWinBG: cannot find message window background for GUIW08`, `SetMWSize 0: no message window`). No effect on BG2:EE (GUIW08 is not the pack the EE ladder selects) but the fallback silently leaves the message window unbacked.                                                                                                           | `GUIScripts/MessageWindow.py` (`MWinBG`).                                                                                                                                                                                          | `GUIScripts/MessageWindow.js:103–119`.                                                                                                                                                                                                           |
| HUD-6     | P3 (data) | `GUIW10/12/13` win 32/33/34                                                                          | Authored BG2:EE "split action bar" panels outside both flows: no `LoadWindow(3x)` in GemRB's scripts and none in the port. Dead data, not missing wiring.                                                                                                                                                                                                                                                                                         | `grep LoadWindow(3[234]` over `GUIScripts/**` → none.                                                                                                                                                                              | none.                                                                                                                                                                                                                                            |
| HUD-7     | P3 (data) | most `GUIW*` records                                                                                 | Present backdrops are narrower than their window (e.g. `GUIW10` win 12: 855 px window vs 811 px `GUIWDMB0`, dx 44) — the 36–45 px gutter is upstream's own `View` blit law with the installed art, not a placement bug.                                                                                                                                                                                                                           | `core/GUI/View.cpp:204–237`.                                                                                                                                                                                                       | same law, `core/GUI/View.js`.                                                                                                                                                                                                                    |
| HUD-8     | P3 (data) | `GUIW`, `GUIW10`, `GUIW13`, `GUIW16`, `GUIW19` assorted records                                      | Authored control rects that overhang their own window (e.g. `GUIW16` windows shorter than their controls, 11/14 clipped) — exported verbatim from the bytes; the pack is never selected by the EE ladder.                                                                                                                                                                                                                                         | raw CHU bytes.                                                                                                                                                                                                                     | `manifest.json` repro.                                                                                                                                                                                                                           |
| LOAD-1    | P3        | `GUILOAD:0`                                                                                          | On **BG1** data the load-slot date lacks the chapter-title prefix. BG2:EE unaffected.                                                                                                                                                                                                                                                                                                                                                             | `GUILOAD.py:75–78`.                                                                                                                                                                                                                | `GUIScripts/GUILOAD.js:150` (vs the correct law already in `GUISAVE.js:75–88`).                                                                                                                                                                  |

## Data facts (recorded once, not bugs)

Verified against `chitin.key` and the scheduler, not inferred:

- **55 records name a backdrop MOS the install does not ship**, and ~120 controls
  name a missing BAM. Full list and census in the group reports; the sharpest case
  is `GUIW20` (the pack the EE ladder picks at height ≥ 1500), whose whole
  12-button action bar references `GUIWDB20`, absent from the install. The art the
  EE-era packs author (`GUIWLSP` etc., MOS type 1004) resolves normally, so this is
  missing game data, not a lookup failure.
- **`STON08*`/`STON10*` window-frame art does not exist in BG2:EE at all** (only the
  `STONE*` item-icon BAMs), so the ornate frame never draws in GemRB either.
  `WindowManager`'s rule-12 warning about it is correct behaviour.
- **Six TLK strrefs (1212–1217) are absent from the shipped `dialog.tlk`**
  (`GUIBASE:14` labels `0x10000018–1D`); neighbours 1211/1220 resolve.
- **Packs/records no script opens — in GemRB either**: `GUIBASE`, `GUICONN`,
  `GUIDLC`, `GUIHELP`, `WORLD` (classic HUD), `GUIPARTY`, `GUIW16`, `GUIW20` at
  some sizes, `GUIMAP` records 0/1/3/4, `GUISTORE` 0/1/15, `GUISAVE:3`, `START`
  records 1/2/4/6…, `GUIMOVIE:2` (the in-game Options "Movies" button targets a
  window BG2:EE does not ship — same in upstream). `GUIMP` is BG1-only
  (`GUIScripts/bg1/GUIMP.py:15,68`).
- `SPECIAL` holds two window records with id 0; the second is shadowed by the first
  at the ID-based entry point (carried over from the earlier structural audit).

The one diagnostic that fires for every record —
`ScrollView: Unable to add scrollbars: missing default scrollbar template` — is the
`WindowManager` constructor building the borderless game window without a template
(`WindowManager.js:107` / `WindowManager.cpp:57–59`). Verified benign: every one of
the 350 authored TextAreas has a live vscroll and the 208 CHU-linked scrollbars
reparent correctly.

## Verified clean (highlights, with evidence)

| Area                                              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Composition law                                   | Op-trace: game window (+`FadeColor` rect) → windows back-to-front with the front-window occlusion cull → `PUSH` of the screen-sized `DISPLAY_ALPHA` HUD → modal shadow (`HALFTRANS` only for `ModalShadow::Gray`, `STON*` edges inheriting `frame_flags`) → modal `BLENDED` at its own origin → 4 frame edges → cursor → tooltip, then `setScreenClip(null)`. `WindowManager.cpp:624–727`.                             |
| Frame-edge maths                                  | Synthetic 46×600 + 896×74 edges land at `(18,84)/(960,84)/(64,84)/(64,610)` = `v_margin`/`h_margin` law; a screen-sized window draws no frame. `WindowManager.cpp:588–618,686–689`.                                                                                                                                                                                                                                    |
| Control geometry and z-order                      | **4 241/4 241** drawn controls at their authored rect (the only deviations are the 208 `TextArea::SetScrollbar` growths, each equal to `RegionEnclosingRegions`); z-order reproduces upstream's list order.                                                                                                                                                                                                            |
| Button state→frame, stage order, `pushOffset`     | Two-state pixel diffs: `UNPRESSED→PRESSED` swaps the authored pressed frame (9 669 px), `FAKEPRESSED ≡ PRESSED`, label + border sink by exactly `(2,2)` while the label draws before the border. `Button.cpp:107–240`.                                                                                                                                                                                                 |
| TextArea/ScrollView nesting                       | Grown areas equal `RegionEnclosingRegions(area, bar)`; the bar reparents to `(622,0)` and reveals exactly 16 px on overflow; a filled 20-line text changed 17 215 px of which **only** the 1 267 px of the revealed scrollbar column lay outside the content region — clipping is exact.                                                                                                                               |
| Fonts                                             | **1 181/1 181** text controls resolve the exact `fonts.2da` object their CHU names.                                                                                                                                                                                                                                                                                                                                    |
| HUD pack dispatch                                 | `getWindowPack` reproduces `GUICommon.py:43–71` across a 12-point resolution grid; every script that opens a `GUIW` window consumes it; authored controls/rects byte-identical to the CHU (257/257 records, 1 528/1 528 controls).                                                                                                                                                                                     |
| HUD self-drawing                                  | Message-window `SMALL→MEDIUM→LARGE` size law (864×50 → 864×300, bottom edge fixed, textarea 740×28→740×278, expand button re-seated), scrollbar reveal, portrait status labels (`199+pcID`, `\xEE\xEE\xEE`), action-row tooltips/states.                                                                                                                                                                               |
| Stores                                            | `GUISTORE.js` is a faithful port of `GUISTORE.py`: the whole button enable/disable + selection matrix, price sums, identification/steal/lore rules and per-window control tables match; 823/823 controls across the 8 store/load packs exist with the id the script expects.                                                                                                                                           |
| Records / inventory / journal / console (partial) | All 46 records import and render; `GUIREC.py`'s information (4) and kit-info (24) windows match the port's `loadWindow(4)` / `loadWindow(24,"GUIREC")`. Deeper wiring checks were cut short (see below).                                                                                                                                                                                                               |
| Spellbooks                                        | The two packs' wiring is complete and faithful otherwise: level radios, the EE memorised-slot relocation, caption token, icon sort and contingency-button hide all reproduce upstream; BG2 has no `bg2/GUIMG.py`/`bg2/GUIPR.py` override, so the shared scripts are the oracle.                                                                                                                                        |
| Options pages (look)                              | `GUIOPT` renders all 16 records with authored backdrops: Graphics (brightness/font-size sliders + 3 checkboxes), Sound (5 volume sliders), Gameplay (tooltip delay, keyboard/mouse scroll speed, difficulty, 4 checkboxes), Feedback, Auto-Pause, Character Sounds, Assign Keys, the logo window and the shared message ovals. Slider tracks/caps and the authored diamond checkbox art draw at their authored frames. |
| CHU-01 from the previous audit                    | The pregame options gap **does not reproduce on HEAD**: `guiScriptSvc()` supplies `getOption` (`boot.js:5002`), `setOption` (`:5003`) and `saveConfig` with a real fallback (`:5004`), and `gui-options.test.js:484` pins the same fallback expression. Not re-verified through live pregame clicks — see below.                                                                                                       |

## Live pass: real data and button logic (`npm run chu:live`, added after this audit)

The first pass above judged the authored records. The owner then asked for the
harder question — _does the panel look right once its script has filled it, and do
the buttons work_ — so the harness grew a real-data pass and it was run over the
in-game panels:

| Panel         | Render (real data)                                                                                                                                                                             | Clicks                                              | Findings                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| inventory     | 864×710, real party doll (leather armour), real item icons in the quickslots and backpack (potion/amulet/sword), weight labels (`38 lbs` / `150 lbs`), gold pile, scrollbar on the ground pane | 75 controls, 8 changed state                        | looks right; the two cyan squares beside the doll are the authored colour swatches |
| records       | 864×710, real class/level/thac0 rows                                                                                                                                                           | 42 controls, 1 changed (CUSTOMIZE opens its window) | right                                                                              |
| journal       | 864×710, authored page + entry list                                                                                                                                                            | 13 controls, 3 changed                              | right                                                                              |
| mage book     | 864×710, "MAGE", real `SPWI*` icons on the Known page, level tabs 1–9                                                                                                                          | 53 controls, 9 changed                              | see LIVE-1 below                                                                   |
| priest scroll | 864×710, "CLERIC", real `SPPR*` icons on the Known page, level tabs 1–7 (page 1 selected), two memorised slots in the bottom strip, `Memorized` label mid-page                                 | 51 controls, 7 changed                              | see LIVE-1 below                                                                   |
| map           | 864×710                                                                                                                                                                                        | 6 controls, 3 changed                               | right                                                                              |
| options       | 864×768                                                                                                                                                                                        | 12 controls, 1 changed                              | page windows are opened from here, not measured individually                       |

**LIVE-1 (resolved: the harness fixture, not the engine).** The pass first reported
that the spellbook level tabs did not change the page under a dispatched click, and
that the priest's `Memorized` label sat mid-page. Re-checking it:

- The tab report was a **harness fixture bug**: `tools/chu-live.mjs` built its caster
  with `classId: 5`, which on BG2:EE is a **BARD** (`CLASS.IDS`: 1 MAGE, 2 FIGHTER,
  3 CLERIC, 4 THIEF, 5 BARD, 6 PALADIN, …). `AdjustWindowVisibility`
  (`GUICommon.py:734–739`) therefore correctly disabled the whole book window, and
  `WindowManager::DispatchEvent` delivers nothing to a disabled window
  (`WindowManager.cpp:458–467`) — so no press could ever repage it. With
  `classId: 3` the level tabs flip the page on the _unmodified_ dispatch path
  (`PriestSpellLevel` 0→2, probe `grb-tmp/probe-priest-oldcode.mjs`), and the live
  priest panel reports 7 changed clicks instead of 0. The fixture is fixed.
- What the report _did_ expose is a real port deviation next door:
  `Window.dispatchEvent` gated the release on `tracking.isReceivingEvents()` /
  `tracking.isDisabled()`, which `Window::DispatchMouseUp` (`Window.cpp:404–419`)
  never does — a tracked control under a `Disabled` ancestor lost its MouseUp and
  stayed visibly pressed. The guard is gone (upstream law only:
  `tracking == target || tracking.tracksMouseDown()`), pinned by
  `gui-control-window.test.js` ("A release reaches the tracked control whose
  ancestors do not receive events").
- The stray `Memorized` label is **parity, not a bug**: `GUIPR.py:52–68` relocates
  only the twelve slot buttons to `y = 644`; no upstream code touches the label, so
  GemRB draws it mid-page on this data too. Recorded as disproven (found-issues 14).

**Verified by the live pass** (real data, so these are no longer assumptions):
the inventory, record sheet, journal, map and options windows render their real
content; the mage book draws real spell icons on the correct page; slot frames,
parchment strips and the info pane all come from authored art; `AddSlotItemRes`
refuses a second item in an occupied slot (one item per slot in the harness).

## Coverage and what is not verified

| Group                                         | Packs                                                                                   | State                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Draw law (all 476 records)                    | all 35                                                                                  | **complete** — `grb-tmp/chu-audit/draw-law.md`                                                                                                                                                                                                                                                               |
| HUD / action-bar set (257 records)            | `GUIW`* ×9, `WORLD`, `SPECIAL`, `GUITEST`, `GUIWMAP`                                    | **complete** — `grb-tmp/chu-audit/hud-set.md`                                                                                                                                                                                                                                                                |
| Stores, dialog, load/save (62 records)        | `GUISTORE`, `GUIBASE`, `GUICONN`, `GUIDLC`, `GUIHELP`, `GUIMOVIE`, `GUILOAD`, `GUISAVE` | **complete** — `grb-tmp/chu-audit/stores-dialog.md`                                                                                                                                                                                                                                                          |
| Spellbooks (15 records)                       | `GUIMG`, `GUIPR`                                                                        | **complete** — `grb-tmp/chu-audit/spells-books.md`                                                                                                                                                                                                                                                           |
| Main menu (13 records)                        | `START`                                                                                 | **partial** — reachability table only (`grb-tmp/chu-audit/menu-start.md`); button-wiring pass did not finish                                                                                                                                                                                                 |
| Options (16 records)                          | `GUIOPT`                                                                                | **partial** — look + CHU-01 re-check by the coordinator; per-control wiring vs `GUIOPT.py` not finished                                                                                                                                                                                                      |
| Record/inventory/journal/console (46 records) | `GUIREC`, `GUIINV`, `GUIJRNL`, `GUICONT`                                                | **partial** — probes were written and run (`grb-tmp/chu-audit/work/probe3.mjs`) but the findings pass did not finish                                                                                                                                                                                         |
| Map / party / item dialogs (17 records)       | `GUIMAP`, `GUIPARTY`, `GUIMP`                                                           | **partial** — coordinator verified reachability against the oracle (`GUIMA.py:170,171,193` opens `GUIMAP:2` and `:5`; `GUIMP` is BG1-only; `GUIPARTY` unreferenced) and the `GUIMAP` render (backdrop + corner buttons; the map surface is empty until `InitMapWindow` installs the MapControl, as expected) |
| Chargen (50 records)                          | `GUICG`, `GUICHAP`                                                                      | **not completed** — an agent did produce page/record data (`grb-tmp/chu-audit/work/manifest-cg-chap.txt`, `flow/`), but no findings were written                                                                                                                                                             |

Not verified anywhere in this audit: live gameplay in a browser (real input, sound,
movies), anything requiring a running game session, and the pregame facade driven
through actual clicks. `CHU-02…CHU-14` from the earlier audit were not re-opened.

The audits that were cut short were cut short by infrastructure failures (repeated
transient API errors killed long agent turns), not by findings of a problem. Their
harness output is on disk and their scope is small — they are the natural next
increment.

## Fix queue

1. **SB-1** (`GUIMG.js:328`, `GUIPR.js:231`) — one-line loop-bound fix, P1, pins a
   stale clickable spell icon. Add a unit test: fill 4 known spells, repage to a
   level with 1, assert control 28 is `flags:1`, `value:0`, no action.
2. **STO-1** (`GUISTORE.js:1435,1477–1499`) — gate room rows on `AvailableRooms`
   (or route rent through `StoreSession.rentRoom`) so unavailable rooms are
   disabled and uncharged.
3. **STO-2** (`GUISTORE.js:419–429,1637`, host `main.js:1620`) — model the
   righthand store as data on the open window and redraw, instead of opening a
   second `GUISTORE:2`.
4. **HUD-1** (`GUIScript.js:1359`) — one-word fix: `setViewTooltip(gs, btn, …)`.
5. **DL-01** (`Button.js:173–190`) — transform once in `setText` (mirror
   `Button.cpp:549–562`) and drop `buttonText()`, fixing the comment with it.
6. **DL-02**, **DL-03**, **STO-3**, **HUD-3/4/5**, **LOAD-1** — P3 clean-ups; each
   has a one-line fix sketch in its group report.
7. Finish the four partial groups (chargen, record/inventory/journal/console,
   options wiring, map/party/item dialogs) — the harness already produces the
   evidence; only the comparison pass is missing.

## Scripted follow-up

Round 1700 fixed SB-1, STO-1 through STO-3, HUD-1, HUD-4, and DL-01. The
scripted follow-up exercised the stock BG2:EE screens in the production HUD.
Information and Biography now use the selected actor, campaign clock and
GUIREC pack. Customize opens the Biography editor, which scrolls using the
shared scrollbar and saves custom text through the game's string override.
The Store opens item descriptions from GUISTORE and keeps a
merchant-opened bag in the existing window. The journal editor accepted SDL
text input and saved it to the active campaign. In the browser, clicking the
journal's blank writing area, typing, and pressing Done also displayed the
note on both SDL and Canvas. The area and world maps draw
the original resource sprites, and the world map responds to its scroll
button.

The wider authored-window pass rendered all 476 records without cropping and
dispatched mouse events across all 4,449 controls with zero exceptions. With
AR0601 active, the scripted audit dispatched 243 clicks across seven populated
panels with zero exceptions. The production HUD regression tests assert the
resulting campaign state for selected gameplay paths. Other
state-dependent branches and upstream TODOs, including Assign Keys and the
journal delete confirmation, still need individual coverage or implementation.

The December 3 follow-up verified the stock area-map note editor through the HUD.
A right-click opens the editor and typing now reaches the authored text area.
The regression checks creation, editing with Enter, cancellation with Escape,
color selection, stored map coordinates and removal. A separate save test
checks that the text, color and coordinates survive a fresh boot.

## Reproducing

```sh
npm run chu:gallery -- --size 2048x1537  # 476 window PNGs, 34 populated pack sheets, and manifest
npm run chu:interact         # per-control input sweep -> grb-tmp/chu-interact.json
npm run chu:live             # scripted panels with real data and screen-coordinate clicks
```

Group reports with the per-window tables and probe transcripts:
`grb-tmp/chu-audit/{draw-law,hud-set,stores-dialog,spells-books,menu-start,menu-options,panels-record,panels-spells,map-party-mp}.md`.
