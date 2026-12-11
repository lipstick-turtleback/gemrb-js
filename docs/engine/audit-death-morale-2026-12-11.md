# Death, kill XP, morale and depth-flag audit — 2026-12-11

Gameplay-logic pass after r2276. The ledger had few or no entries for these
areas. Each JS body was compared line by line with the oracle; the five depth
flags come from `npm run port:depth -- --out grb-tmp/depth` over `Actor.cpp`,
`Inventory.cpp` and `FXOpcodes.cpp`.

## Verified clean

| Area                          | Port                                                                                                   | Oracle                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| party XP sharing              | `Game.shareXP`, `getXPFromCR`, `getTotalPartyLevel`                                                    | `Game.cpp:1209–1270`, `:650–662`, `IsAlive :145`                                                     |
| XP award                      | `Actor.addExperience`                                                                                  | `Actor.cpp:8172–8208`                                                                                |
| kill XP                       | `Actor.processKillXP`                                                                                  | `Actor.cpp:5573–5611`                                                                                |
| death event                   | `Actor.die` (cures, flags, triggers, rep mods, EXTRACOUNT)                                             | `Actor.cpp:5613–5752`, `ID_Alignment Objects.cpp:1204`                                               |
| death bookkeeping             | `Actor.checkOnDeath`                                                                                   | `Actor.cpp:5788–5920`, `APP_* Actor.h:199–212`                                                       |
| resurrection, healing         | `Actor.resurrect`, `Actor.heal`                                                                        | `Actor.cpp:5455–5508`, `:8162–8170`                                                                  |
| morale                        | `pcf_morale`, `shouldModifyMorale`, recovery in `refreshPCStats`, HP-threshold hits, `sendDiedTrigger` | `Actor.cpp:827–862`, `:3061–3073`, `:4504–4515`, `:5539–5562`, `:11820–11833`                        |
| panic, turn undead            | `Actor.panic`, `Actor.turn`                                                                            | `Actor.cpp:4040–4090`, `:5387–5453` (miscrule TURN_* = 3/7, so the unsigned compares cannot diverge) |
| party-death window            | `Game.everyoneDead` (fires on `IF_JUSTDIED`, before `STATE_DEAD`)                                      | `Game.cpp:1543–1573`, `:1658–1664`                                                                   |
| depth flags (false positives) | `fxSetStun`, `fxSetSilenced`, `fxDetectAlignment`, `fxRemoveCreature`, `getArmorSkillPenaltyParts`     | `FXOpcodes.cpp:2397–2434`, `:2184–2201`, `:3789–3846`, `:5196–5223`, `Actor.cpp:11380–11427`         |

Live: a BG:EE debug party placed among AR1900's 20 hostile bandits fought
until the protagonist died. The death window opened and no exception or new
error was logged.

## Findings

| id    | severity | port location              | oracle                    | finding                                                                                                                                                                                                                                                                                                                             |
| ----- | -------- | -------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DMA-1 | P3       | `boot.js` `panicFlee` seam | `FXOpcodes.cpp:1891–1911` | `fx_set_panic_state`'s flight seam returns silently when the session has no script compiler or the flee action cannot be generated. Upstream `assert(action)`s (`:1905`), so the port must at least log (rule 12). The depth tool's FEATURE-DROP on this row is a false positive: the `IWD_MAP_DIMENSIONS` check lives in the seam. |
| DMA-2 | P3       | `GSUtils.js` `beginDialog` | `GSUtils.cpp:1122–1149`   | The two dialog refusals logged bare lines through `runtime.log`. Upstream names the sender, its type and the flags, dumps the sender and prints the target object. Found live: a BG:EE debug boot of AR2600 logged a context-free `Target for dialog couldn't be found` every second.                                               |

### DMA-2 follow-up — the Candlekeep loop

With the context restored, the AR2600 line reads `(Sender: Imoen, Type: 0)` with
target object `IDS Targeting: 2 …` (`[PC]`). Imoen's `IMOEN.BCS` block is
`IF Global("TalkedToGorion","GLOBAL",0) !Allegiance(Myself,ENEMY)
NumTimesTalkedTo(0) THEN Dialogue([PC])`. Upstream resolves an IDS object only
within the sender's visual range and line of sight (`Matching.cpp:117–121`). The
debug party spawns about 2,000 px away, so upstream fails the same way on every
script pass. A campaign start places the protagonist next to her. The loop is
listed in `known-issues.md` as a debug-boot artifact.
