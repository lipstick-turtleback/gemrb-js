# BG2 HUD behavior for the web host

[Web UI and window spec](ui-overhaul.md) ·
[Engine verification checklist](../engine/mechanics/mechanics-verification-checklist.md)

Use GemRB's gameplay actions and selection rules as the reference for
the HUD. Keep the browser's frosted glass, movable and resizable Preact
windows, responsive docks, original portrait and item art, and canvas
world. A GemRB control's position and artwork may guide placement.
Its enabled state, recipient, action, and result define the behavior.

Clickable pause, Select All, and Stop **landed (round 179)**; selection-aware
quick slots remain pending, described below.

## Default placement

| Region                  | Player needs                                                 | Browser surface                                     |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------------- |
| Top left                | Area, time, pause state, game session                        | Status and session controls                         |
| Left edge               | Open the area map, journal, inventory, record, and spellbook | Navigation rail with keyboard access                |
| Right edge              | See party order, health, conditions, and selection           | Party portraits, horizontal at narrow widths        |
| Bottom center           | Order the selected actor or group, use quick slots           | Compact action dock                                 |
| Bottom left             | Recent combat, dialogue, and world feedback                  | Log preview and movable full log                    |
| Bottom or user position | Read dialogue and choose a reply                             | Movable dialogue panel with a scrollable reply list |

## Selection and group commands

The web status chip's pause button and Space toggle the same state.
The icon, accessible pressed state, and status message update
together. This follows the clickable clock's pause action in
`GUIScripts/Clock.py:10–26`.

- With an active target mode, clicking a portrait addresses that
  target. Otherwise a plain portrait click replaces world selection,
  with the already-selected portrait able to center the view. Shift
  or Ctrl toggles membership. In management panels GemRB can use
  an independent single-actor selection to switch the visible record.
  The browser already supports portrait selection, modifier
  toggles, and double-click to center. Actor-specific management
  and target modes need separate verification.
  `GUIScripts/PortraitWindow.py:183–218`,
  `GUIScripts/GUICommonWindows.py:315–362`.
- Select All chooses the eligible party. Stop calls the interruptible
  stop path for each selected actor. GemRB refuses when `IF_NOINT`
  is set and checks movement, modal state, or a current target
  before stopping. Stopping clears the order and movement and
  resets the modal ability. It leaves other actors' orders alone.
  The browser's Select All and Stop commands use eligible actors in
  the active area and share the portrait and canvas selection set.
  Modal ability reset remains pending with the modal system.
  `GUIScripts/GUICommon.py:92–93`,
  `GUIScripts/ActionsWindow.py:1231–1234`,
  `plugins/GUIScript/GUIScript.cpp:5832–5847,10740–10759`.
- GemRB clears the action bar for zero selection, builds the
  selected actor's available commands for one, and uses a group bar
  for multiple actors. BG2's group bar includes Talk, Attack, Stop,
  and formation choices. The browser should only present group
  commands whose dispatch exists. Formation choices belong in the
  dock when formation behavior is implemented.
  The browser projects quick items and weapons only when the
  protagonist alone is selected, because those slots are currently
  backed by that actor's inventory.
  `GUIScripts/ActionsWindow.py:71–121,413–444`.

## Quick slots and targeting

| Use case                   | GemRB behavior and source                                                                                                                                                                     | Browser contract                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Select a quick weapon      | An alternate slot equips that weapon. Pressing the active weapon can enter attack mode. Right-click configures its ability. `GUIScripts/ActionsWindow.py:549–584`.                            | Bind to the selected actor's slot and active weapon when the engine exposes that state. Currently a quick equipment tile opens inventory.                    |
| Use or assign a quick item | Use the selected actor's quick slot, with the item's targeting and charge rules. Right-click opens ability selection. `GUIScripts/ActionsWindow.py:928–972`.                                  | The existing backpack consumable shortcut uses the protagonist's item path. Per-actor quick-slot binding and full ability targeting are pending.             |
| Cast a quick spell         | Activate the selected actor's assigned spell. Right-click configures the slot. `GUIScripts/ActionsWindow.py:596–611`.                                                                         | Show usable copies and dispatch to the proper actor once preparation and depletion exist. The current spellbook convenience remains an instant payload path. |
| Pick a target              | The mode determines allowable targets and the command. A portrait can supply the same actor as a world click. `GUIScripts/GUICommonWindows.py:315–321`, `core/GUI/GameControl.cpp:2552–2650`. | Use a shared dispatch for an armed mode. Invalid clicks must have an explicit outcome, and cancellation must clear the mode and cursor together.             |

## Windows and gameplay state

- Bind record, inventory, and spellbook panels to one clearly identified
  actor. GemRB refreshes the portrait, action bar and active selection
  handler after selection changes, and closes a stale container view.
  The browser's current protagonist-bound windows should make that
  scope clear until companion inventory and spellbooks are actionable.
  `GUIScripts/GUICommonWindows.py:343–362`.
- Keep HP, effects, weapon, slot charges and party order sourced from
  the model. Use window position, focus, visible panels and camera
  preferences as host state. Opening, dragging, minimizing, or
  resizing a window should never queue a world action.
- Preserve normal window hotkeys, focus labels and relevant DOM IDs.
  Narrow viewports can wrap the action dock and use compact portraits.
  Dialogue choices, pause, and essential order buttons must remain
  reachable by keyboard. Use the existing window geometry and style
  tokens rather than introducing a second window system.

## Order of implementation

1. Group selection, Stop, and clickable pause through existing commands.
   These are covered by the pending patch.
2. Current-actor action dock, active weapon switching, quick item
   assignment, and correct target mode lifecycle.
3. Actor-specific record, inventory and spellbook, including item
   transfers through the party portraits.
4. Formation, search, stealth, spell preparation, and rest controls
   as their simulation contracts become usable.

Verify state changes with one and several actors, including a selected
actor whose order is protected. Check the same control while paused,
during dialogue or travel, with no selection, and at a narrow width.
For quick actions inspect the actor's weapon, spell or item usage
after the action as well as the visible HUD. Use
[HUD-01 through HUD-04](../engine/mechanics/mechanics-verification-checklist.md#p1--hud-and-interaction-parity)
for the audit.
