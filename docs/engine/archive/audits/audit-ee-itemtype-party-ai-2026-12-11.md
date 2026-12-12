# EE item slots, debug party and party AI — 2026-12-11

Owner request: party AI on by default (the debug party stood idle in fights)
and a more realistic five-member debug party. Building it surfaced an
equipment defect on BG:EE and IWD:EE. Live: IWD:EE AR2000.

## Findings

| id    | severity | port location                                       | oracle                                                                                                             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | -------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EIT-1 | P1       | `core/Resources/game-sources.js` `OVERRIDE_BY_TYPE` | `Interface.cpp:342–396` (search order), `Interface.cpp:2676–2700` (`InitItemTypes`), `override/bg2ee/itemtype.2da` | Every EE install ships an EE-format `ITEMTYPE.2DA` (`TAKESOUND DROPSOUND SLOT`) in its BIFs, and game data precedes `unhardcoded/`. Read as a slot table, its `SLOT` column (-1 for most rows) sets only bit 2 (`SLOT_SHIELD`), so `slotmatrix` was `0x8004` for every item type. `CanUseItemType` then refused armor, helmets, weapons, cloaks and quick items in their slots: only shields could be equipped, by chargen or by dragging. Upstream fixes BG2:EE with `override/bg2ee/itemtype.2da`, mounted above the game data. r2275/r2276 moved IWD:EE and BG:EE to the `bgee` override set (`wildmag.2da` only) and lost it. Upstream's own `bgee` profile has the same gap. |
| EIT-2 | P2       | `apps/game/main.js` debug party                     | `demo/SetupGame.py:18`, `Scriptable.cpp:337`, `Actions.cpp:3114–3119`, `GUIScript.cpp:6235–6245`                   | The debug party had no AI scripts and `CS_PARTY_AI` off (`ControlStatus` 14 from the GAM), so `Scriptable` ran only the override slot for party members and they never fought back. GemRB's own demo setup turns `GS_PARTYAI` on for its host-built party.                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Fix

- EIT-1: `bgee` and `iwdee` mount upstream's `override/bg2ee/itemtype.2da`
  next to `wildmag.2da` (a recorded port deviation for upstream's `bgee`).
- EIT-2: host-built parties (debug and the provisional fighter) start with
  `GS_PARTYAI` on. Chargen and saved games keep the GAM's value. The debug
  party is five level-7 members: dwarf fighter, human cleric, elf mage,
  halfling thief and half-elf druid. They have varied alignments, abilities,
  spells and gear, and each runs its `SCRPDESC` class script (`FIGHTER1`,
  `CLERIC1`, `MAGE1`, `THIEF3`, `CLERIC3`) set as `SetPlayerScript` does.
  Gear goes through `giveStartingItem`, the extracted per-row body of
  `GiveEquipment` (`CharGenEnd.py:170–227`). Looks come from
  `UpdateAnimationID(false)`, as `FillPlayerInfo` derives them.

Live: in AR2000 the party, placed beside two goblin archers, killed both
without orders ("Goblin Archer – Takes 6 missile damage from Fenwick … Death").

Note: a hidden Browser pane throttles `requestAnimationFrame` to about 1 Hz,
so the HUD's `1 fps` there is the browser, not the engine (main-thread gaps
stayed under 35 ms).
