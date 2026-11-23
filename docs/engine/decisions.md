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
[2026-11-21 save, GUI and boot](archive/decisions-2026-11-21-save-gui-and-boot.md) preserve the earlier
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

## 2026-11-22 — Authored GUIW bottom panel: action bar and message window (round 995)

- The main screen's bottom half is now authored CHU, completing the GUIW
  layout begun with the menu and portrait panes. `ActionsWindow.js` ports
  `UpdateActionsWindow`/`SetupControls`/`SetupActionButton`/`GroupControls`
  (`GUIScripts/ActionsWindow.py:384–547,1259–1321,324–547,72–125`): the
  class action row from `GetActionButtonRow`, weapon/quick-spell/quick-item
  icons and counts, modal-state selection (stealth/search/turn/bard song),
  capability and caster-level disables, `IE_DISABLEDBUTTON`/`IE_CASTING`
  bits, and the group row's talk/attack/stop plus five formation presets.
  Presses dispatch through the existing engine seams: target modes
  (`GameControl.SetTargetMode`), `Actor.setModal`, `ClearActions`,
  `pressQuickWeapon`/`spellCast`/`useItem` (`GUIScript.cpp:11194–11427`).
- `GUIScript.js` gains `ReadActionButtons`/`SetActionIcon`
  (`GUIScript.cpp:10462–10560`, guibtact.2da cycles, tooltip and the
  `Action%sPressed` handler), `SetSpellIcon` (`6380–6425`),
  `GetInventoryInfo` (`8778–8800`) and `SetItemIcon` weapon icons 4/5 with
  the projectile stack (`6462–6568`); `SetBAM` is `GUIClasses.py:343–344`.
  Handler lookup is case-insensitive: the engine's 2DA parser uppercases row
  names (`2DAImporter.js` parse2da) while GemRB preserves file case — a thin
  marked seam, not a behavior change.
- `MessageWindow.js` ports the medium pane (GUIW 12) wiring and
  `SetMWSize`/`UpdateControlStatus`/`ToggleWindowMinimize`
  (`MessageWindow.py:22–79,154–260,125–146`): small/medium/large backgrounds
  per pack (`MWinBG` 85–122, GUIW uses guiwbtp2/3, resolution packs guwbtp2/3),
  bottom-edge-fixed resizing, dialog forcing large and restoring after, and
  the side-pane minimize buttons (menu 10, portrait 8). `TextArea.AppendText`
  (`TextArea.cpp:446–515`) appends with AutoScroll bottom-pin and the
  ClearHistory 100-line trim (`TrimHistory` 425–444); the port trims
  synchronously (no control timer seam) and `TextContainer.AppendText`
  (`TextContainer.cpp:649–668`) keeps the plain-text span seam.
- The browser renders GUIW 12 with the action bar (3) stacked below,
  bottom-center, scaled with the side panes; the canvas spans the large
  dialog height so resizing stays inside it. `onDisplayString` feeds the
  pane ("name - text", `DisplayMessage.cpp:360`); the interim dock and game
  log drawer hide once the authored HUD loads. Verified live on the BG2 demo
  (classic GUIW08) and BG2:EE (GUIW13): messages append, expand/contract
  resize, action buttons dispatch.
- Deviations kept thin and marked: Cast/Use/Innate open the interim
  spellbook/inventory until the `UAW_SPELLS`/`UAW_EQUIPMENT` sub-rows
  (`Spellbook.py`, `SetupEquipmentIcons`) are ported; Button border overlays
  (`SetBorder`/`EnableBorder`) are drawn by the host from button state pending
  the border port; message speaker color/markup and DisplayMessage token
  resolution (`<DURATION>`) remain on the display seam.
- The menu and portrait bindings now initialize on bind (`AIPress(0)`,
  `UpdatePortraitWindow`, `UpdateClock`) and are pinned headlessly together
  with the action bar and message window on both mounted GUIW packs
  (`gui-hud.test.js`). Fixed the round-985 store test pin: `buy` prices the
  whole stock entry (`purchasePrice`, `GUISTORE.py:1033–1039`), not one usage.

## 2026-11-22 — Message-window markup, full text routing and input pass-through (round 996)

- The message pane showed raw `[color=…]` tags because `DisplayStringName`
  emits markup (`DisplayMessage.cpp:350–372`) into a plain-text seam. Ported
  `GemMarkup.cpp`: `ParseColor` (13–86) and the `GemMarkupParser` state machine
  (115–249) parse `[color]`/`[cap]`/`[p]`/`[int=]`/`[+]` into colored runs.
  `TextContainer` keeps a segment map over its plain text (`appendSpan`,
  AppendContent 600–647); `TextArea.AppendText` takes the markup branch
  (466–467); the host projects each line as colored DOM spans. Speaker names
  now render in the actor's major color (`GetSpeakerColor`, 143–184).
  `markupToPlainText` strips tags where GemRB shows raw text (overhead speech,
  the debug log). `[p]` inline-block vertical growth is simplified to the
  seam's whole-line wrap; `[cap]` carries the flag pending the initials font.
- All game text now reaches the pane, matching GemRB's funnel of every
  `DisplayMessage` path into the "MsgSys" textarea (`DisplayMessage.cpp:133–138`,
  `Interface.cpp:3029`). The host routes `onDisplayString` (engine/world/trigger
  strings), dialog lines and player replies (`GSUtils.cpp:512` DisplayStringName),
  and dialog feedback constants through one `gameMessage` helper that colors
  plain strings like `DisplayString` (199–221). Messages emitted before the pane
  is built are buffered and flushed on creation, so loading narration appears.
- Owner input fix: the bottom overlay canvas reserves the large dialog height,
  so its empty top region stole world clicks. The HUD/bottom overlays are now
  `pointer-events: none` with `pointer-events: auto` only on the window layers —
  empty space passes clicks through to the world renderer while controls still
  capture (bindPointer receives bubbled layer events). Verified: a point above
  the message window hits the world canvas; the expand button still clicks.
- Owner preference: the message pane starts expanded at its authored medium
  size (not the single-line small bar), and its textarea/scrollbar carry the
  OnLoad resize flags (`MessageWindow.py:30,33`) so text stays visible at every
  dialog size. `gui-hud.test.js` updated for the medium default; new
  `gui-markup.test.js` pins the parser, color packing and colored append.
- Still on the display seam: `DisplayMessage` token resolution (`<DURATION>`
  in the rest template) — `TLKImporter.resolveTags` exists but the rest path
  emits the raw template alongside the resolved line.

## 2026-11-22 — Button borders and the rest-message duplicate (round 997)

- Ported `Button::SetBorder`/`EnableBorder` (`Button.cpp:369–388`) and the
  `ButtonBorder[3]` registry (`Button.h:55–63,176`). The host draws enabled
  borders blended over the button image (`DrawSelf`, `Button.cpp:227–238`),
  filled or outlined. `ActionsWindow.js` wires the BG2 disabled overlay
  (`ActionsWindow.py:423–424,1320`): border 1, filled `{50,30,10,120}`,
  enabled when a button is disabled — disabled action buttons now carry the
  brown tint. Weapon selection stays on the BAM state frame (BG2 sets no
  weapon border 0; `EnableBorder(0)` on the unset border draws nothing, as
  upstream). Portrait selection borders keep their host projection for now.
- Removed the host's redundant `Rested for N hours` line from `restParty`
  (`boot.js`): `Game.restParty` already displays the rested message via
  `#displayRested` (`Game.cpp:1996–2009`). The demo `dialog.tlk` entry 10690
  has flags 3 (present+sound, no token bit 4), so `GetString(..., NONE)` leaves
  `<DURATION>` raw — exactly as GemRB renders it on the demo data; this is
  parity, not a bug. `TLKImporter.resolveTags` resolves the token when the
  entry is flagged or `RESOLVE_TAGS` is passed (retail data).

## 2026-11-22 — Portrait borders on the engine border API (round 998)

- Migrated portrait selection/target borders from the host's custom stroke
  onto the engine `Button` border API ported in round 997. `PortraitWindow.js`
  now calls `SetupButtonBorders` (`PortraitWindow.py:249–250`): border 0 green
  `{0,255,0,255}` inset `(4,3,4,3)`, border 1 yellow `{255,255,0,255}` inset
  `(2,2,3,3)`, both outlines; `UpdatePortraitWindow` enables border 0 on
  selection (`:381/383`) and border 1 on target. Added `Control.getInsetFrame`
  (`GUIClasses.py:124–133`). The host border pass moved to draw last in the
  button branch (`Button.cpp:224–238` order), so selection outlines render over
  the damage overlay; the custom portrait stroke is removed. The border port
  now generalizes across the action bar (disabled overlay) and portraits.
- Scoped but deferred: the action-bar spell/equipment sub-rows
  (`Spellbook.SetupSpellIcons`, `ActionsWindow.SpellPressed`, the `UAW_*` action
  level state machine and spell-var encoding) — a larger subsystem for a
  dedicated round; Cast/Use/Innate still open the interim spellbook/inventory
  through the thin host seams.

## 2026-11-22 — Authored action-bar spell sub-row (round 999)

- Cast and Innate now open the authored spell sub-row instead of the interim
  spellbook. `ActionsWindow.js` gains the `UAW_*` action-level state
  (`SetActionLevel`, `ActionsWindow.py:1665–1668`), `SetupSpellIcons`
  (`Spellbook.py:192–360`) BG2 core, `GetUsableMemorizedSpells`/`SortUsableSpells`
  (`Spellbook.py:32–95`, spldisp.2da — BG2's USE_ROW resolves to DEFAULT, no
  sort), and `SpellPressed` (`ActionsWindow.py:1129–1163`). Memorized spells
  render as icons (`SetSpellIcon`) with memo counts and spell-name tooltips;
  left/right scroll buttons page by 10 (`ActionLeft/RightPressed`); clicking a
  spell sets `TARGET_MODE_CAST`, casts via the engine `spellCast` seam, reinits
  the spell list and returns to the standard row. The JS port binds each
  button's own `(type, index)` closure instead of the shared `Spell`/`Type`
  script vars (`SpellIndex + 1000<<BookType` encoding), and aggregates usable
  spells across the book-type mask. `IE_CASTING` disables spell sections.
- Fixed `SetSpellIcon` to read `spell.ext_headers` (snake_case), not
  `extHeaders` — the memorized-icon BAM lookup was silently failing.
- Skipped pending (marked): IWD2 modal feats, the cleric/thief extra turning
  button, Nahal's surge (`BookType -1`), `CheckSpecialSpell` (spls pec.2da)
  disables, and the `UAW_EQUIPMENT` sub-row (`SetupEquipmentIcons` — Use still
  opens the interim inventory). `gui-spellbar.test.js` pins Cast → icons →
  cast → return on both mounted GUIW packs.

## 2026-11-22 — Authored action-bar equipment sub-row (round 1000)

- Use now opens the authored equipment sub-row, completing the action bar's
  three main sub-rows (Cast/Innate spells, Use equipment). `ActionsWindow.js`
  ports `Window_SetupEquipmentIcons` (`GUIScript.cpp:10625–10710`):
  `Inventory.GetEquipmentInfo` fills the usable equipped-ability headers,
  rendered as item icons (`UseIcon` BAM cycle 1→0 fallback) with charge counts
  and tooltips; left/right scroll buttons page the list; an empty list resets
  to the standard row (`core->ResetActionBar`). `EquipmentPressed`
  (`ActionsWindow.py:1190–1200`) sets `TARGET_MODE_CAST` and uses the ability by
  equipment index via the engine `useItem` seam (slot -1 →
  `getEquipmentInfo(list, index, 1)`), then returns to standard. `CHG.NONE`
  zero-charge headers disable. `gui-spellbar.test.js` pins Use → icon → use →
  return on both GUIW packs; the gui-hud Use assertion updated for the authored
  sub-row. The action bar's standard, spell, and equipment rows are now all
  authored; remaining UAW levels (quick weapon/item ability selection) pending.

## 2026-11-22 — Action-bar selection refresh and bottom-pane button mounting (round 1001)

- Investigated a suspected action-bar selection-sync bug; the engine binding
  was correct (a created mage's starting kit includes SW1H01, so its weapon
  icon legitimately matches the fighter's). Two real improvements landed:
  - `ActionsWindow.refresh` now resets each button's text/tooltip/picture
    before redrawing, mirroring `UpdateActionsWindow` (`ActionsWindow.py:425–431`),
    so switching PCs never leaves the previous PC's icon in an empty slot.
  - Host projection fix (`gui-window.js`): `mountWindow` built the DOM button
    set once, so an action slot that was empty at first mount (e.g. the
    fighter's `ACT_NONE` slot 6) never gained a DOM element when a later
    selection put an action there (the mage's Cast). The bottom pane now
    mounts every button once and lets the per-refresh update show/hide it.
    Verified live: a mage with memorized spells opens the spell sub-row
    (Magic Missile/Shield icons + memo counts) via a real pointer click on Cast.
- Note: synthetic `element.click()` (detail 0) only drives the keyboard/assistive
  path; action buttons dispatch through the pointer capture path, so browser
  checks must use real mouse clicks.

## 2026-11-22 — Records window action buttons (round 1002)

- `GUIREC.js bindRecordsWindow` now sets up the full BG2 button row
  (`InitRecordsWindow`, `GUIREC.py:33–79`): dual-class (0), level-up (37),
  information (1), reform party (51), customize (50), export (36), kit info (52),
  with their TLK labels. Button enable states mirror `UpdateRecordsWindow`
  (`GUIREC.py:88–115`): level-up gated by the engine `canLevelUp`, export by
  `Exportable` (`GUIREC.py:228–233` — MC_EXPORTABLE, not polymorphed, not dead),
  dual-class by a `canDualClass` service (pending). Information/Customize keep
  their authored windows; level-up crosses to the engine `levelUp` seam (refresh
  after) pending the authored LevelUp window; export/dual-class/reform/kit clicks
  cross thin host seams pending their windows. Verified live: the Records window
  shows all labeled buttons with correct enable states. A synthetic test pins
  level-up/export enable/disable and the level-up dispatch.

## 2026-11-22 — Quick-spell assignment from the action bar (round 1003)

- Right-clicking a quick-spell slot (QSPELL1–3) now opens the spell selection
  (`ActionQSpellRightPressed`, `ActionsWindow.py:606–614` → `UAW_QSPELLS`),
  reusing the ported `SetupSpellIcons` with the priest|wizard|innate mask.
  Picking a spell calls the new `setupQuickSpell` (`GUIScript.js`, port of
  `GemRB.SetupQuickSpell`, `GUIScript.cpp:11039–11066`): it writes
  `PCStats.QuickSpells[slot]`/`QuickSpellBookType[slot]` and returns the spell's
  target type. `SpellPressed` (`ActionsWindow.py:1129–1163`) assigns the slot
  when `QSpell` is set; self/none-target spells (5/7) skip casting, others
  prepare `TARGET_MODE_CAST`. The standard row's `SetQSpellBtn` then shows the
  assigned icon. `gui-spellbar.test.js` pins right-click → select → assign →
  return on both GUIW packs. Quick weapon/item ability selection
  (`SetupItemAbilities`) remains pending.

## 2026-11-22 — Quick weapon/item ability selection (round 1004)

- Right-clicking a quick weapon (QWEAPON1–4) or quick item (QITEM1–5) opens the
  ability-header selection (`ActionQWeapon/QItemRightPressed` → `UAW_QWEAPONS`/
  `UAW_QITEMS`). `ActionsWindow.js` ports the `SetupItemAbilities` core
  (`ActionsWindow.py:201–290`): the item's ext headers filtered by location
  (WEAPON for weapons, EQUIPMENT for items) render as radio buttons with
  `SetItemIcon(resref, header+6)` and `F<n> - <tooltip>` labels; single-header
  items reset to the standard row (only one choice). `SelectItemAbility`
  (`:148–155`) calls the new `setupQuickItemSlot` (`GUIScript.js`, port of
  `GemRB.SetupQuickItemSlot`, `GUIScript.cpp:11068–11092`): QuerySlot translation,
  `setEquipped` header reset, `Actor.setupQuickSlot`, `cacheAllWeaponInfo`.
  Note: `Item` uses `extHeaders` (camelCase) while `Spell` uses `ext_headers`.
  The ranged ammo/quiver selection branch is pending. The demo has no
  multi-header items, so the test mocks a second header to exercise the sub-row
  and pins the single-header reset; clicking equips the chosen header
  (`Inventory.EquippedHeader`) and returns to standard, on both GUIW packs.

## 2026-11-22 — Authored Export Character window (round 1005)

- The Records Export button opens the authored `GUIREC` window 13
  (`OpenExportWindow`, `GUIRECCommon.py:116–145`): instructions (10962), the
  existing-export list (`ListResources CHR_EXPORTS`, shown as plain text — the
  TextArea listbox selection is pending), a name field whose `ValueChange`
  enables Done (`ExportEditChanged`, :152–159), and Done/Cancel. Done calls the
  new `eng.exportCharacterBytes` seam (`putActor`/`exportCreature`, CREImporter)
  and the host writes `characters/<name>.chr` through the save overlay
  (`SaveFilesystem.commitNow` + `writeFileSync`), logging the result. The
  `writeCharacter` script seam (ExportParty) shares this CRE writer. Verified
  live: typing a name enables Done, clicking exports the character and closes
  the window; a synthetic test pins the name→Done→save flow.

## 2026-11-22 — Records Kit Info window (round 1006)

- The Records Kit Description button opens the authored `GUIREC` window 24
  (`OpenKitInfoWindow`, `GUIREC.py:172–210`): the class/kit description in a
  TextArea with a Done button. Single-class PCs show `kitlist.HELP` for a kit or
  `clastext.DESCSTR` for the base class; multi-class PCs show `clastext.DESCSTR`.
  The dual-class previous-kit branch is pending. Verified live: the fighter
  class description renders; a data-gated test pins the window, description and
  Done close on both editions.
- Investigated the ranged ammo/quiver selection (`SetupItemAbilities` ammo
  branch) and deferred it: the engine `slotTable` QuerySlot/QuerySlotType
  indexing (row vs slot-index) makes quiver enumeration unreliable — a deeper
  engine slot-table concern outside the CHU UI port scope.

## 2026-11-22 — Options Quit confirmation window (round 1007)

- The Options Quit Game button (control 10) opens the authored `GUIOPT` window 5
  (`OpenQuitMsgWindow`, `GUIOPT.py:241–273`): Save (15589) → save seam, Quit
  (15417) → `onQuit`, Cancel (13727) → close, and the "Do you wish to save before
  quitting?" message (16456), shown modally. The host `onQuit` returns to the
  boot/start screen (`location.assign(pathname)`), mirroring `QuitGame` +
  `SetNextScript("Start")`. Verified live: the circular BG2 quit dialog renders
  over Options; Cancel closes it. A synthetic test pins the modal, buttons and
  Quit dispatch. Video/Audio/Feedback option windows remain pending.

## 2026-11-22 — Ranged ammo/quiver selection completes SetupItemAbilities (round 1008)

- Right-clicking a ranged quick weapon now lists its quiver ammo
  (`SetupItemAbilities` ammo branch, `ActionsWindow.py:212–258`): the weapon's
  item type maps to its ammo type (BOW→ARROW, XBOW→BOLT, SLING→BULLET), quiver
  slots (`slotType === SLOT.QUIVER`) holding matching ammo render as radio
  buttons with stack counts; the equipped ammo (`GetEquippedAmmunition`) is
  preselected. `SelectQuiverSlot` (`:158–168`) equips via the drag/drop seam.
  Ability headers follow the ammo buttons; single-choice cases reset to standard.
- Correction to round 1006: the engine `SlotTable` is faithful to GemRB
  (`QuerySlot` takes a file row, `QuerySlotType` a slot index); the earlier
  "unreliable quiver enumeration" was a probe using a bitwise type check instead
  of the exact `=== SLOT.QUIVER` the ammo branch uses. EE's `itemtype.2da` uses
  numeric row names (classic uses BOW/ARROW), so the ammo type lookup falls back
  to the stable IE type IDs (BOW 15, ARROW 5, …) when the name lookup misses.
  A data-gated test pins two ammo types with counts on both editions.

## 2026-11-22 — Feedback options window + live Effect Text Level (round 1009)

- The Gameplay options' Feedback button opens the authored `GUIOPT` window 9
  (`OpenFeedbackOptionsWindow`, `GUIOPT.py:342–371`): the Circle Feedback slider
  (displays `GUI Feedback Level - 1`, via a new `offset` option on `optSlider`),
  the Locator Feedback Level slider, and six `Effect Text Level` checkboxes
  (to-hit/combat/actions/states/selection/misc bits 1–32), with Done/Cancel.
  Added the feedback defaults (Effect Text Level 126, GUI Feedback Level 5,
  Locator 2) to `gameplayOptionDefaults`.
- Wired `Interface::HasFeedback` (`Interface.cpp:3040–3043`) to the Effect Text
  Level bitfield (default 126) for the actor, displaymsg and script feedback
  seams, replacing the all-pass deviation — the checkboxes now gate live
  feedback. Reassigned after the dictionary exists; early all-pass defaults
  cover boot-time calls. Verified live: Options → Gameplay → Feedback renders
  the sliders and checkboxes reflecting 126 (to-hit off); a data-gated test pins
  the to-hit bit toggle on both editions. Video/Audio option windows pending.

## 2026-11-22 — Audio options window (round 1010)

- The Options Sound button opens the authored `GUIOPT` window 7
  (`OpenAudioOptionsWindow`, `GUIOPT.py:208–232`): five volume sliders
  (Ambients/SFX/Voices/Music/Movie, factor 10 → 0–100), the classic-only
  Environmental Audio checkbox, a disabled Character Sounds button (sub-window
  pending), and Done/Cancel. Added the volume defaults (100) and Environmental
  Audio (1) to `gameplayOptionDefaults`. The browser audio service is a skipped
  no-op seam, so volumes persist for a future consumer. Verified live: the Sound
  window renders the sliders; a data-gated test pins slider position ×10
  persistence on both editions. Video options window pending.

## 2026-11-22 — Video options window completes the Options menu (round 1011)

- The Options Graphics button opens the authored `GUIOPT` window 6
  (`OpenVideoOptionsWindow`, `GUIOPT.py:131–174`). EE wires only Full Screen;
  classic adds the brightness (factor 4) / gamma sliders, the BitsPerPixel radio
  group (16/24/32) via a new `optRadio` helper (`OptRadio` + `PreselectRadioGroup`,
  `GUIOPTControls.py:101–118`, `GUIOPT.py:116–125`), and the translucent-shadows /
  software-blit checkboxes. Added the video defaults. These settings persist for
  a future video consumer (the canvas does not yet apply brightness/gamma/BPP).
  Verified live: the Graphics window renders sliders, color-depth radios and
  checkboxes; a data-gated test pins Full Screen toggle and BPP radio selection
  (with sibling deselection) on both editions. The Options menu is now fully
  authored: Gameplay, Autopause, Feedback, Audio, Video, Quit, Load, Save.

## 2026-11-22 — Authored dialog continue/end button (round 1012)

- Ported `GUIWORLD.js`: the dialog continue/end button window (GUIW 9) —
  `OpenContinueMessageWindow`/`OpenEndMessageWindow` (`GUIWORLD.py:80–104`,
  labels 9372/9371), `CloseContinueWindow` (`:69–72`, selects DialogOption without
  closing to avoid flicker) and `NextDialogState` (`:74–79`, hides the button while
  player options show). The host renders GUIW 9 at the message-window bottom
  (`OpenDialogButton`, `:38–50`, over the action bar) on the dialog handler's
  continue/end events, hides it on options, closes it on ended.
- The message pane now stays visible during dialog (`GS_DIALOG`, `GUIWORLD.py:52–55`)
  instead of hiding with the GUI, so the dialog transcript shows in the authored
  message window; the interim dialog panel keeps only the player options, moved to
  the top (`dialog-authored` CSS) so it no longer covers the pane. The CHU button
  font field is empty, so the label draws in the standard NORMAL font (GemRB default).
  Verified live: talking to Rielev shows the transcript in the message pane and a
  faithful CONTINUE button that advances the dialog; a synthetic test pins the
  button labels, dispatch and hide. The dialog options in-textarea listbox remains
  pending (interim DOM panel handles choices).

## 2026-11-22 — SpanSelector foundation for in-textarea dialog options (round 1013)

- Ported the selectable-option foundation for the authored dialog/listbox:
  `TextArea.SpanSelector` (`TextArea.cpp:18–208`) — a vertical stack of option
  `TextContainer` spans with numbered prefixes ("N. - "), hover/selection
  recoloring (`MakeSelection`/`ClearHover`/`OnMouseOver`), and digit 1–9 keyboard
  selection (`OnKeyPress`). Selecting reports the option's value back through
  `UpdateStateWithSelection` (`TextArea.cpp`) → `SetValue` (the bound dictionary
  variable, e.g. DialogChoose). `TextArea.SetSelectOptions`/`ClearSelectOptions`
  (`TextArea.cpp:228–262`) install the stack below the dialog text; added
  `TextContainer.SetColors` and the TA_LB option/hover/selected palette
  (`TextArea.cpp:217–219`, vendored GUIColors). The ContentContainer base is
  reduced to a View stack (the port's TextContainer lays out a single run);
  mouse hit-testing and canvas projection are the host's next step. Three
  synthetic tests pin layout, selection/value reporting, recoloring, keyboard
  and hover. The interim DOM panel still handles dialog choices until the host
  projects these spans into the message window.

## 2026-11-22 — Authored dialog options projected into the message window (round 1014)

- Completed the authored dialog: the host projects the `SpanSelector` option
  spans into the message window (`mountTextArea` renders selectable
  `.chu-text-option` rows below the dialog text, colored by the span palette,
  with hover and click → `MakeSelection` → `chooseDialogOption`). The dialog
  handler's options event calls `messageArea.setSelectOptions` (numbered) and
  binds `onSelectOption`; state/continue/end/ended clear the options. With the
  authored pane active the interim dialog panel is hidden entirely — the message
  window now carries the transcript, the selectable replies, and the continue/end
  button, matching GemRB's GS_DIALOG message-window dialog. The bottom pane
  exposes `messageArea` for the handler. Verified live: talking to Rielev shows
  the NPC line and four numbered replies in the message window; clicking a reply
  advances the dialog. The interim DOM panel remains the fallback when no
  authored pane is loaded.

## 2026-11-22 — Level-up information window first slice (round 1015)

- Ported `GUIScripts/LevelUp.js`: `OpenLevelUpWindow` (`LevelUp.py:52–277`) loads
  the authored `GUIREC` window 3, hides the "Character Generation" title
  (`:60–62`, control 0x1000007e), sets the name/class-title labels, and shows the
  level-up news in the info textarea (110) with Information (125) and Accept (0)
  buttons. `GetLevelUpNews` (`:319–440`) reports the HP, saving-throw, THAC0 and
  lore improvements (the spell/proficiency/skill/backstab/lay-on-hands limbs await
  their sub-windows). The Records Level Up button now opens this window instead of
  the direct auto-level seam.
- Deviation (first slice): the engine `levelUp` is atomic, so the level-up is
  applied on open (mirroring the irreversible setup phase upstream) and Done is
  enabled immediately; the proficiency/skill/spell selection buttons stay disabled
  pending their sub-windows (the engine auto-assigns them). Verified live: a
  fighter with sufficient XP opens the window showing proficiency slots, skills
  and the save-improvement news, and Accept closes it; data-gated tests pin the
  level application, news and Done on both editions, plus synthetic news tests.

## 2026-11-22 — Level-up proficiency-points news (round 1016)

- `levelUpActor` now returns `profPoints` — the weapon-proficiency points gained,
  `floor(newLevel/rate) - floor(oldLevel/rate)` from `profs.2da` RATE
  (`LUProfsSelection.py:184–218`); the primary class covers the common single-class
  case (multi-class best-rate selection pending). `GetLevelUpNews` adds the
  "Additional weapon proficiencies" line (5271) and `OpenLevelUpWindow` is now async
  to await the engine level-up result. A synthetic test pins the profPoints news
  line; the data-gated window tests await the async open. The proficiency/skill/
  spell selection sub-windows (point allocation) remain pending.

## 2026-11-22 — Proficiency allocation core (round 1017)

- Ported `GUIScripts/LUProfsSelection.js` `setupProfsSelection` — the weapon-
  proficiency point-allocation state for BG2/EE: the `weapprof.2da` rows past the
  BG1 offset (8), each with its proficiency stat (col 0), name/description strrefs,
  class-column max (capped 5) and current stars (`getStat & 0x07`). `increment`/
  `decrement` mirror `ProfsLeftPress`/`ProfsRightPress` (`:399–427`/`:381–397`):
  spend a point to raise toward the class max, refund down to the base stars.
  `save` mirrors `ProfsSave` (`:429–451`): preserves the high bits (`& 0x38`) and
  writes the new stars (the Proficiency effect application is pending). Data-gated
  tests pin spend/refund/save on both editions. The window star/button projection,
  kit-column max and BG1 profsmax limbs are pending; the level-up window will drive
  this core next.

## 2026-11-22 — Proficiency allocation wired into the level-up window (round 1018)

- `OpenLevelUpWindow` now drives `setupProfsSelection`: the first seven weapprof
  weapons render their name labels (0x10000000+24+i), +/- buttons (i*2+1/i*2+2 →
  increment/decrement), star NO_IMAGE flags (i*5+j+48), the points-left label
  (0x10000000+36, capped to assignable points), and info buttons (112+i → weapon
  description in the textarea). Done calls `sel.save(pc)` before closing. Skill/
  spell buttons stay disabled pending their sub-windows.
- Fixed the async-modal repaint: `OpenLevelUpWindow` is async (awaits the engine
  level-up), so the host repaint after the click ran before `displayModal`; added
  a `repaint` service called after the modal opens and after each proficiency
  redraw, so the Records window is correctly dimmed/inert under the level-up modal
  (matching the sync Export/KitInfo windows). Verified live: the level-up window
  renders cleanly over a dimmed Records window with weapon names, +/- buttons,
  points-left and the proficiency news. The star BAM mounting and click hit-testing
  in the records overlay are host nuances still to refine; the allocation core is
  pinned headlessly (gui-profs.test.js).

## 2026-11-22 — Proficiency allocation verified live (round 1019)

- Confirmed the level-up proficiency allocation works through the engine pointer
  path: clicking a weapon's "+" button at its visual position raises a star and
  decrements the points-left label (Bastard Sword 0→1 star, points 1→0), and Done
  writes the stat (`sel.save`). The round-1018 "click hit-testing" caveat was a
  probe artifact — it clicked the DOM caption target, whose screen position for a
  nested modal window does not align with the canvas button; real mouse clicks at
  the visual button reach the engine `Button.OnMouseUp` correctly. The DOM caption
  target positioning for nested modal windows remains an accessibility nuance
  (keyboard/assistive activation); mouse interaction is faithful.

## 2026-11-22 — Records BAM buttons mount as aligned DOM targets (round 1020)

- Fixed the nested-modal DOM caption positioning nuance from rounds 1018–1019:
  the level-up proficiency +/- and info buttons were drawn on canvas but never
  DOM-mounted, because the records overlay was absent from `mountWindow`'s BAM
  button branch. Added `records` to that branch (mount once, like the bottom pane,
  so buttons gain actions after the async window open). The proficiency buttons
  now mount as DOM click targets aligned with their canvas positions, enabling
  both mouse and keyboard/assistive activation. Verified live: clicking the DOM
  "+" button raises a star and decrements points-left (Bastard Sword 0→1, points
  1→0) with a visible focus border. (The earlier probe confusion was duplicate
  window-id 3 across the GUIW action bar and GUIREC level-up overlays.)

## 2026-11-22 — Proficiency list scrolling (round 1021)

- `OpenLevelUpWindow` now scrolls the proficiency list: a `topIndex` offsets the
  seven visible weapon rows, and the proficiency scrollbar (control 108) gets
  `setValueRange(0, rows.length - 7)` with a `ValueChange` handler that sets
  `topIndex` and redraws (`ProfsScrollBar.OnChange → ProfsRedraw`,
  `LUProfsSelection.py:308–312`). The +/- and info handlers index `topIndex + i`.
  A data-gated test pins that scrolling shifts the visible weapon list on both
  editions. The scrollbar's DOM projection in the records overlay is still hidden
  (a host mount nuance); the scroll wiring itself is verified headlessly.

## 2026-11-22 — Action bar artwork, input and compact message pane

- `ReadActionButtons` reads the four `guibtact.2da` frame numbers as bytes
  (`GUIScript.cpp:10462–10487,10544–10560`). The zero-bit query selected
  frame 0 for every action state and made Talk, Cast, Use and Innate repeat
  the Defend shield. The row now redraws on sprite changes even when frame
  origins match, and releases stale actions and disabled borders between rows.
- A single-character selection change restores the standard row
  (`GUICommonWindows.py:343–353`). Escape and a world right-click cancel an
  open sub-row through the shared `ActionLevel` dictionary variable
  (`Interface.h:723–727`, `GameControl.cpp:687–701,2233–2263`). `EF_ACTION`
  redraws without cancelling the current sub-row (`Interface.cpp:737–744`).
  Cast and Innate check usable spellinfo (`GUIScript.cpp:8464–8481`), and
  spell rows use the SPL header type for casting restrictions and disable
  Identify (`GUIScript.cpp:8365–8379`, `Spellbook.py:261–266,312–330`).
- Equipment paging reserves two arrow slots on multi-page rows and advances
  ten abilities at a time, like the authored spell row. The bounds correction
  avoids the out-of-range equipment slot math in `GUIScript.cpp:10646–10668,10712–10720`
  on a twelve-control CHU and preserves the index passed to `UseItem`.
- The browser projects the bottom HUD as passive artwork with DOM targets
  for enabled buttons, the scrollbar and dialogue replies. The root and
  history text stay out of the tab order. The overlay and canvas follow the
  actual message height while keeping the bottom edge fixed
  (`MessageWindow.py:154–174`). This supersedes the maximum-height canvas and
  medium default from rounds 995–996. New campaigns open in the compact
  size, saved games restore their size flag, and dialogue temporarily expands
  the pane (`MessageWindow.py:218–243`). Top windows hide both panes until
  closed (`GUICommonWindows.py:154–156,215–218`).
- Based on the owner's gameplay references, the browser caps the log at
  110% of the authored action window width. The EE pane reflows its text and
  anchors its right-hand controls to that width. The browser crops the middle
  of the MOS to retain both edges and the original pixel scale.
- The action bar and message log are sibling browser surfaces, each with its
  own canvas and input bounds. The action bar stays fixed as the log changes
  height. Log text, CHU labels and world labels are non-selectable, passive
  HTML. Buttons, replies, scrollbars and editable fields keep their input.
- The HUD audit also wired authored restore buttons 60/61 (`MessageWindow.py:65–69`),
  EE Quick Loot 63 (`ActionsWindow.py:1322–1325`, `GUIScript.cpp:8000–8011`),
  formation preset editing and hex-indexed icons (`ActionsWindow.py:50–69,98–111`),
  portrait hover location (`PortraitWindow.py:204–205`, `GUIScript.cpp:3249–3265`)
  and the toolbar target filters including Thieving (`ActionsWindow.py:1236–1250`).
  The engine sets the dialogue flag before the first authored dialogue state
  (`Interface.cpp:1935–1938`, `GUIWORLD.py:44–55`).
- Quick Loot exposed a ground-pile coordinate error. `Map.GetPile` converts
  navmap pixels to a searchmap cell and reuses the pile at that cell's centre
  (`Map.cpp:3237–3254`). Passing two numeric coordinates skipped conversion
  and placed loot far off-map. The native loot test now checks the merged
  pile opens for the selected character.

## 2026-11-22 — World cursor, authored overhead text and browser controls

- `Interface.cpp:1194–1223,3616–3622`, `GameControl.cpp:1256–1295,1492–1499`
  and `WindowManager.cpp:478–528` choose the loaded cursor, its pressed variant,
  overrides and grey targeting state. The browser draws that sprite at its
  hotspot. Pointer exit clears world hover, and an early exit for an unexplored
  tile clears the preceding object's hover. Clickable information and travel
  regions gain an owner-requested hover outline alongside the original door,
  container and discovered trap outlines (`GameControl.cpp:466–554`).
- `DisplayHeadHPNames` follows the held-Tab behavior (`GameControl.cpp:651–683`)
  and writes `Actor.overHead`. Script text enters the same queue at the
  `GSUtils.cpp:515–520` seam. The host projects that text and position from
  `Map.cpp:1183–1200` and `OverHeadText.cpp:154–194` into HTML. Damage uses the
  engine's feedback rules (`Actor.cpp` DisplayCombatFeedback) rather than a
  separate browser timer. The HTML projection uses CSS fonts and transparency.
- Fresh map loads start at the 65% engine scale step, approximately 1.54×
  magnification. Saved zoom is restored on load. The stage and both canvas
  clears are black. The browser swaps right-drag and wheel-button drag so
  they pan and align the formation respectively, while preserving the
  stationary click behaviors (`GameControl.cpp:1523–1565,2233–2272`).

## 2026-11-22 — Thieving controls and merchant theft

- The Thieving tooltip names the slot's function key and the button uses
  its selected frame while Pick is armed. Pick clicks apply the same
  self-filter as the hover cursor, an input correction at the browser
  port's existing `GameControl` dispatch (`ActionsWindow.py:1245–1250`,
  `GameControl.cpp:1334–1336,2352–2358,2580–2586`).
- `PickPockets` measures approach distance between both actors' feet circles
  (`Actions.cpp:4668–4671`, `Core.cpp:83–97`). The previous point-to-actor
  overload left a gap after the pathfinder finished approaching, and the
  action could release without attempting the theft. A BG2 demo test pins
  hover, command, approach, and inventory transfer through the live runtime.
- Store shopping and Steal switch between GUISTORE windows 2 and 6 on one
  session. Steal uses the selected portrait, the authored CHU rows and
  stock eligibility, and requires a free backpack slot. A failed check
  closes the merchant through the existing session lifecycle
  (`GUISTORE.py:537–632,1041–1051,1584–1641`,
  `GUIScript.cpp:7248–7251,11996–12031`). Classic BG2 and EE pins use their
  respective authored CHU packs. Other store services still use the interim
  panel.

## 2026-11-22 — Scripted moves on an uncached map

- `LeaveArea`, the LUA variants, `MoveBetweenAreas` and `MoveGlobal` now
  retain a direct move and its following actions when the browser has to
  prepare the destination. This includes the fallback for local NPCs
  when `CreateMovementEffect` cannot create `MoveToArea`
  (`Actions.cpp:732–743,2671–2684,3194–3255`, `GSUtils.cpp:1365–1395`).
  The normal effect path, projectile immunity and IWD2 original-save
  branch all continue without preparing a map.
- Loading art, entry operands and departure effects wait for action execution.
  `MoveBetweenAreasEffect` uses the same area-position visual path as the
  other script actions (`GSUtils.cpp:960–979`). The departure effect is
  added once, on the source map. If destination preparation fails, the
  actor stays in the source and the following script actions can run.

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
