# Round 20 audit — party membership, movement/pathfinding, the high-traffic effect opcodes

Branch `truthfulness-sweep`, UTC 2026-12-16 (r2110). Port = `packages/engine/src`, oracle =
`_refs_/gemrb-master/gemrb` (GemRB wins every behaviour dispute — AGENTS.md rules 1/11). Raw lane
reports and probes: `grb-tmp/round20/{party20,laneB,laneC}/` (rule 16: never committed).

Every lane again had to correct the brief's names before reading: there is no `AddPartyMember` /
`RemovePartyMember` upstream (it is `JoinParty`/`LeaveParty` plus `AddNPC`/`DelNPC`/`DelPC`), no
`Party.cpp`/`Party.js` (formation offsets live in `core/GUI/GameControl.cpp:41–247` over
`formatio.2da`), no movement code in `Scriptable.cpp` (it is `Movable.cpp`), and
`plugins/FXOpcodes/FXOpcodes.js` in the port is an 8-line metadata stub whose bodies live in
`handlers.js`. Each corrects the brief in its report.

## Totals

| lane                                          | assertions | matched | mismatched     | findings         |
| --------------------------------------------- | ---------- | ------- | -------------- | ---------------- |
| `party20` — party membership, roster, XP/gold | 76         | 72      | 4              | 1 × P3, 3 × P4   |
| `laneB` — pathfinding, movement, formation    | **11,772** | 11,770  | 2              | 2 × P4           |
| `laneC` — 29 opcodes / 27 handler bodies      | 2,235      | 2,224   | 11 (2 defects) | 1 × P2, 1 × P4   |
| **total**                                     | **14,083** | 14,066  | 17             | 1 P2, 1 P3, 8 P4 |

## Lane A — `party20`: membership, roster, XP and gold

The `Game` party core is faithful in everything the lane could measure: `JoinParty`/`LeaveParty`
slot bookkeeping, one gold pool with `pcf_gold`, `ShareXP`'s divisor (measured `[0,150,150]`), the
level-up `pcf_xp` latch behind the `IF_INITIALIZED` gate, one `leaves` trigger per departure, and
chunk/petrify/imprison removal. The lane also disproved its own best lead: `getPC(slot, onlyAlive)`
looked like a compacting read, but the oracle's `--slot` sits outside the `IsAlive` test on a
`size_t`, so "PCs[s] if alive, else null" is exactly right.

| id         | prio   | port location                                                                                            | oracle cite                                                                                                              | finding                                                                                                                                                                                                                                                                                                         | disposition                                                                                         |
| ---------- | ------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| party20-F1 | **P3** | `core/Interface.js` `setCurrentStore` — `varsStore.set("BARTER_PC", game?.getSelectedPCSingle?.() ?? 0)` | `Interface.cpp:3534` `vars.Set("BARTER_PC", game->GetSelectedPCSingle())` (the **int** overload, `Game::SelectedSingle`) | The port stored the **Actor object**; `PortraitWindow.js`'s `getVar("BARTER_PC") === pcID` could therefore never match, so the bartering portrait icon (155) never appeared. Measured: stored actor `=== 1` is false, the slot int is true. `DLG_SPEAKER` was already a number, so only the shop icon was dead. | **fixed** — the slot, pinned                                                                        |
| party20-F2 | P4     | `GUIScripts/PartyReform.js` (portrait loop)                                                              | `PartyReform.py:41–43` — `SetVisible(false)` then **break**                                                              | The port hid every slot past the party size (`continue`) where upstream hides only the first empty one and leaves the rest untouched; measured `[3,4,5,6]` vs slot 3.                                                                                                                                           | **fixed**                                                                                           |
| party20-F3 | P4     | `PartyReform.js` confirm handler                                                                         | `PartyReform.py` re-reads the selection                                                                                  | The port re-validates the slot in the confirm handler in a way that dismisses nobody when the selection changed.                                                                                                                                                                                                | **open** — needs the confirm path read against `PartyReform.py`'s `RemovePlayer` before changing it |
| party20-F4 | P4     | `PartyReform.js` (Remove button)                                                                         | `PartyReform.py:31–35` leaves the previous callback installed                                                            | The port clears the action and disables Remove for an exportable selection, where upstream leaves the stale callback (a click would remove whichever PC the earlier redraw bound).                                                                                                                              | **kept deviation** — marked in code; the oracle's behaviour is a wrong-PC removal                   |

## Lane B — `laneB`: movement and pathfinding

**11,772 assertions, 11,770 matched.** The lane hand-transliterated `PathFinder::FindPath`
including the 208,000-bucket queue's tie-break: **909/909 path searches node-for-node identical**
(131 correctly empty, sizes 1–5, `minDistance` 0–9, both flag modes, maps mixing walls, doors,
actors, travel regions and no-see cells), 7,712/7,712 primitives (fixup tables, radius circles
size 1–8, ray casts), 3,130/3,130 formation offsets and points. Step cost measured ortho 256 /
diagonal 362, `scaleDeltas` 2 px x / 1.5 px y. No walking through a closed door, a wall or another
actor; a blocked move cancels on the tick it learns of the block (188/187/427 `DoStep` calls, no
spin); an off-map destination terminates at the map corner at ≈tick 1250.

| id       | prio | port location                            | oracle cite                                                                                       | finding                                                                                                                                                                                                                                                       | disposition                                                                |
| -------- | ---- | ---------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| LANEB-F1 | P4   | `core/PathFinder.js` (the 15 s guard)    | `PathFinder.cpp:432–442` — `++iterationCounter` unconditional, `GetMilliseconds()` unconditional  | `iterations` was incremented **inside** the clock ternary, so with no clock seam the counter never advanced and the 15 s bound was inert; measured on one map: clock → 0 nodes (abandoned), no clock → 17 nodes. Latent (every shipped host wires the clock). | **fixed** — the counter advances unconditionally, and a missing clock logs |
| LANEB-F2 | P4   | `core/PathFinder.js` (the early returns) | `PathFinder.cpp:326–335` — the "can't fit in destination" test precedes the off-map source return | The port merged the off-map test with `start == goal` and put it first, so an off-map source skipped the DEBUG line. Same empty result.                                                                                                                       | **fixed**                                                                  |

## Lane C — `laneC`: 29 opcodes, 27 handler bodies

Audited whole on a real `Actor` with `Uint32Array` stats: AC, Cure:Sleep, Charm, Damage,
DEX/STR, Haste/Slow, CurrentHP, MaximumHP, Invisible/Cure, Morale, Panic, Poison, the five SaveVs,
Sleep, Stun, ToHit, Dispel, Blur, Disease, Protection:Projectile, Hold/HoldNoIcon, Item:Remove,
MirrorImage+Modifier and MagicResistance. 375/375 descriptor rows present, 0 flag-byte
mismatches, 36/36 integration runs with a real `EffectQueue` and no throw.

The four headline player questions are clean: a +1 STR item reads back 19 with no residual bit
pattern, a +1 AC effect lowers AC to 9 under `ReverseToHit`, +1 on a 13 save lands as 12, and the
poison/disease tick gates match at every `GameTime`/mode pair tried.

| id   | prio   | port location                                             | oracle cite                                                                                                                                             | finding                                                                                                                                                                                                | disposition                                                                 |
| ---- | ------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| C-F1 | **P2** | `plugins/FXOpcodes/handlers.js` `fxSetCharmed`            | `FXOpcodes.cpp:1196–1250` — each display sits **above** its `case 100N` label ("intentional fallthrough"); IESDP op005 lists 1000…1005 as "no Feedback" | The port merged `case N` with `case 100N`, so **Parameter2 = 1000…1005 printed Charmed / DireCharmed / Controlled** — six measured cases, where upstream prints nothing.                               | **fixed** — one `display()` per labelled arm, pinned in `fxopcodes.test.js` |
| C-F2 | P4     | `FXOpcodes/handlers.js` `MaximumHPModifier`'s percent arm | `FXOpcodes.cpp:1702`                                                                                                                                    | The percent current-HP arm drops the unsigned wrap its own sibling line and `fxCurrentHpModifier` both apply. Latent: reachable only with a negative/absurd Parameter1 (EFF parameters read unsigned). | **open** — one arithmetic line, filed as the inconsistency                  |
