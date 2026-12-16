# Round 10 audit — progression, rest, healing and fatigue (2026-12-16, r2099)

Two read-only sweeps against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior
wins, rule 11), written **before** any fix (rule 20). Probe scripts and dumps stay in
`grb-tmp/round10/{progression,rest-fatigue}/` (rule 16); this page keeps the findings and the
counts.

## 0. Scope and method

- **Progression:** `Actor::GetXPLevel`, `AddExperience`, `GetHpAdjustment`, the `pcf_xp`/`pcf_level`
  handlers, `Game::ShareXP`, and the level-up law as `LUCommon.{CanLevelUp, GetNextLevels,
GetLevelDiff, GetNextLevelFromExp, GetNextLevelExp, SetupHP, SetupThaco, SetupSavingThrows,
SetupLore}` plus `LevelUp.py` implement it. 117 numeric vectors over the real BG2:EE tables.
- **Rest/healing/fatigue:** `Game::RestParty`/`RestPartyInternal`/`CanPartyRest`/`AdvanceTime`/
  `CastOnRest`, `Map::CheckRestInterruptsAndPassTime`, `Actor::Rest`/`Heal`/`UpdateFatigue`/
  `GetConHealAmount`, `Spellbook::ChargeAllSpells`, `TimeStruct` + `Calendar`, and
  `DisplayMessage::DisplayString`/`DisplayConstantString`. 118 probe assertions over six drivers.

Method in both: every oracle body read with its callers, then the ported mirror line by line,
then probes that drive the port's real entry points with expected values **transcribed from the
C++ text**, never from a port constant. Where a claim turned on C++ semantics, the snippet was
compiled and run (the `GetPC` proof below).

## 1. Findings

| id       | pri | port location                                                                  | oracle cite                                                      | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | state                                                                                     |
| -------- | --- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **R-02** | P4  | `core/Game.js` `restParty`'s healing-message branch                            | `Game.cpp:1937–1938,1952–1953`; `DisplayMessage.cpp:194–199,203` | The two rest lines go through `DisplayString(ieStrRef…)`, whose INVALID guard drops them; the port called `DisplayConstantString` (the HCStrings overload: no INVALID guard, **adds** `STRING_FLAGS::SOUND`). BG2:EE's `strings.2da` stores rows 193/194 as `-1`, so every menu and inn rest appended a **blank line** to the message window.                                                                                                                                                                                                                                                                                               | **fixed r2099** (pinned by `r2099-rest-healing-message.test.js`: 4 cases, 4 fail pre-fix) |
| R-01     | —   | `core/Game.js` `restPartyInternal` heal loop / `getPC`                         | `Game.cpp:222–237,1878–1893`                                     | Reported as "rest skips living members when anyone but the last is dead". **DISPROVEN as a port defect**: upstream's `GetPC` decrements `slot` on every iteration (so only the element at index `slot` can match), and its rest loop then dereferences a null `tar` for a dead roster position. Compiled proof: the oracle's loop was extracted verbatim into a throwaway C++ program (grb-tmp), where `[A, B†, C]` gives `GetPC(1,true) = null` and `GetPC(0,true) = A` — `C` is never visited upstream either. The port reproduces the reachable behavior and adds the null guard upstream lacks (the deviation is now recorded in code). | disproven — folded into the existing **REST-1** row (extended, not duplicated)            |
| R-03     | P4  | `core/Scriptable/Actor.js` `fatiguePeriods`                                    | `Actor.cpp:3188`                                                 | The oracle's `FatigueDiff` is `ieDword` computed from `(GameTime − lastRested)/period − (lastFatigueCheck − lastRested)/period` in `tick_t` (`unsigned long`, `globals.h:160`) — 64-bit on LP64, 32-bit on LLP64 — and truncated **once**, after the subtraction; the port truncates each quotient to 32 bits and then subtracts. Reachable only when `GameTime < lastRested` (the rest-until-healed replay), and only distinguishable on a 64-bit `tick_t`.                                                                                                                                                                                | open (suspect; platform-dependent oracle)                                                 |
| PRG-1    | P4  | `core/CharGen.js:478` (`classcount`)                                           | `Actor.cpp:1683`                                                 | `classcount` counts `classes.2da` rows where the oracle counts `clskills.2da` rows (bg1 18 vs 21, iwd 18 vs 19, bg2ee/pst equal). Player impact **disproven**: on BG:EE, `IE_CLASS` 17–20 answer `HasPlayerClass`/`GetHpAdjustment` = 10 on both sides.                                                                                                                                                                                                                                                                                                                                                                                     | open (P4, inert on shipped data)                                                          |
| PRG-2    | P4  | `core/CharGen.js:609,614` `getLevelFromExp`                                    | `LUCommon.py:255–260`                                            | The port bounds by the row's column count and returns it; the oracle returns `GetColumnCount()` (row 0). Numerically **disproven**: every shipped `xplevel.2da` has uniform row widths (11×40, 11×41, 11×31, 8×20).                                                                                                                                                                                                                                                                                                                                                                                                                         | open (P4, inert)                                                                          |
| PRG-3    | P3  | `core/CharGen.js:738,813,833,981` and `GUIScripts/LUCommon.js:174,246,282,315` | `LUCommon.py`                                                    | One oracle law with **two live homes**: level-up calls the core copy (`LevelUp.js:277`), chargen calls the GUI copy (`CharGenEnd.js:79`, `iwd2/CharGen9.js:257`, `iwd2/GUIREC.js:666`). Numeric divergence disproven over 16 `Setup*` vectors, but rules 4/11 want one canonical home.                                                                                                                                                                                                                                                                                                                                                      | open (P3, duplication)                                                                    |
| PRG-4    | P4  | `core/CharGen.js:157` `rollDice`                                               | `Interface.cpp:2250–2265`                                        | A local `rollDice` re-implements `Interface::Roll` without its `dice<1 / size<1 / dice>100` guards; `core/RNG.js:215` already has them. Unreachable with the shipped HP tables (`rolls ∈ {0,1}`).                                                                                                                                                                                                                                                                                                                                                                                                                                           | open (P4, suspect)                                                                        |

## 2. Clean, with counts

| area                                                                                  | vectors       | mismatches               |
| ------------------------------------------------------------------------------------- | ------------- | ------------------------ |
| `GetXPLevel` (single, dual incl. `LEVEL2=0`, multi, garbage `MC_WAS`)                 | 9             | 0                        |
| `AddExperience` (thresholds, cap, negative, bonus stack)                              | 7             | 0                        |
| Level from XP (threshold boundaries, cap, MAGE 40)                                    | 45            | 0                        |
| `CanLevelUp` (thresholds, cap, XP split, dual class, `LEVELDRAIN`)                    | 16            | 0                        |
| `SetupHP` (fighter/mage/F-M/F-M-T/barbarian/kit ids, BG1 `LowLevel 0`)                | 14            | 0                        |
| THAC0 / saves / lore recomputation                                                    | 10            | 0                        |
| End-to-end level-up (HP, lore, THAC0, dual HP gate, `GetPlayerStat` narrowing)        | 33            | 0                        |
| Rest 23:00→07:00 (game time, hour bucket, day/night song, `Clock`, HP, fatigue reset) | 28 assertions | 0                        |
| Fatigue 0/1/6/7, CON 10/18/7, catch-up, load approximation                            | 25            | 0                        |
| Partial interrupt at hour 4 + resume, `Heal` clamps, `Actor::Rest` detox/charges      | 15            | 0                        |
| Inn arithmetic (0 gold), `GemRB.RestParty` flags mask, real `strings.2da` resolution  | 24            | 1 (= R-02)               |
| Rest-until-healed arithmetic and the 8-tick replay                                    | 23            | 3 (all R-02/R-01 shapes) |

## 3. Oracle names the briefs guessed wrong (recorded so no later round re-digs them)

`GetXPforLevel`, `GetLevelFromXP`, `Actor::SetXP`, `Actor::LevelUp`, `Actor::SetLevel`,
`SetBaseStats`, `RestTheParty`, `restenct.2da`, `CheckFatigue`, `pcf_fatigue`, a `GUIRest`
window and "rest until healed" as a _function_ have **zero** hits. The real names are
`Actor::GetXPLevel` / `AddExperience` / `GetHpAdjustment`, the `pcf_xp`/`pcf_level` families,
`Game::ShareXP`, the `LUCommon.*` helpers above, `Game::RestParty`/`RestPartyInternal`,
`Map::CheckRestInterruptsAndPassTime`, the ARE `RestHeaderType`, `Actor::UpdateFatigue`,
`RestChecks::NoRepeats` with the `"Heal Party on Rest"` dictionary flag, and `IE_FATIGUE = 30`.
