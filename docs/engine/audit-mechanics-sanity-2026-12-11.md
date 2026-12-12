# Gameplay mechanics sanity audit — 2026-12-11 (r2298)

The owner asked for a recheck of every gameplay mechanic's quality and sanity. This pass
cross-checked the port's derived character numbers against the game's **own 2DA tables**,
independently of the port's code. It also ran invariant checks over live areas and repeated
the content soaks on two more games. Rule 20: this report was written before any fix.

## 1. Derived stats against the tables (BG2:EE)

Probe: `grb-tmp/probe-derived.mjs` (throwaway). `createPartyMember` builds every `CLASS.IDS`
class (1–21, multiclasses included) at levels 1, 2, 5, 9, 13 and 20, which is 126 actors. Each
base stat is compared with a value computed straight from the tables, following the upstream
rule named in the right-hand column:

| Check                                          | Expected value (upstream rule)                                                                              | Result                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| THAC0                                          | best `THAC0.2DA` row over the component classes (`LUCommon.py` SetupThaco)                                  | **match** (126/126)                                               |
| five saves                                     | best `SAVExxx` value over the components, minus `CLSKILLS.SAVEBONUS` (`LUCommon.py:192–240`, `:220`)        | **match**. Paladins' +2 is the `SAVEBONUS` column, not a port bug |
| lore                                           | Σ level × `LORE.RATE`, with sorcerer read as mage and monk as cleric (`LUCommon.py:316–320`), capped at 100 | **match**                                                         |
| current HP ≤ max HP                            | `pcf_hitpoint` clamp after the delayed `checkHP` pass (`Actor.cpp:2824–2833`)                               | **match after one tick**, see §1.1                                |
| memorizable slots, priest/druid/paladin/ranger | `SetupSpellLevels` row **label** `str(Level)` (`Spellbook.py:637–662`, `bg2/CharGen6.py:49,89`)             | **match**                                                         |
| memorizable slots, wizard tables               | same rule                                                                                                   | **MISMATCH for the bard** (MECH-1)                                |

### 1.1 HP above max before the first tick: not a bug

Right after creation, base HP for a level ≥ 10 character is `con bonus × level` above the
modified max (for example, a ranger at level 13 shows 115 against 111). `InitStatsOnLoad` adds
`GetHpAdjustment(GetXPLevel)` uncapped (`Actor.cpp:6199–6201`; the port has the same code at
`Actor.js` initStatsOnLoad). The `maxLevelForHpRoll` cap applies only to the modified max
(`Actor.cpp:2940–2990`). Upstream then clamps on the next refresh at a new game time, through
the delayed `checkHP` hack (`Actor.cpp:2824–2833` → `pcf_hitpoint`). A probe that ticks a party
in AR0604 (`grb-tmp/probe-hp-tick.mjs`) shows 115/111 → 111/111 by tick 5 for every class.
Same as upstream.

### MECH-1: bards get one extra spell slot at most levels (P2)

- **Port:** `core/CharGen.js` `setupSpellSlots`, wizard branch: `tm.queryFieldSigned(level - 1, i)`
  reads by **row index**.
- **Oracle:** chargen writes the slots through `Spellbook.SetupSpellLevels`
  (`bg2/CharGen6.py:49`). It reads `Table.GetValue(str(Level), str(i+1))` by row **label**
  (`Spellbook.py:648`). Level-up does the same through `GetNewSpells`/`SaveNewSpells`
  (`LevelUp.py:603–682`, label reads at `:638–639`).
- **Data:** `MXSPLBRD.2DA` has no row `1`: its first row is labelled `2`, because bards get
  spells from level 2. A row-index read therefore takes the next level's row. A level-1 bard got
  one first-level slot (upstream: 0). Further counts: level 2 → 2 (1), level 5 → 2 second-level
  slots (1), level 9 → 1 fourth-level slot (0), level 13 → 3 (2), level 20 → 5 (4).
  `MXSPLWIZ` starts at row `1`, which is why mages never showed the bug.
- **Why it slipped:** `setupSpellSlots` copied the slot block of `ReactivateBaseClass`
  (`LevelUp.py:565–591`). That block really does read the wizard table by index (`:572`), and a
  bard can never reach it because bards cannot dual-class. The facade then reused that block as
  the law for **chargen** (`finishChargen`) and the **level-up commit**, whose upstream
  functions both read by label. `reactivateBaseClass` (`core/LevelUp.js`) keeps its own
  faithful index-addressed copy.
- **Fix:** make the wizard branch read `String(level)`/`String(i + 1)` over the table's own
  column count. Re-cite the function to the chargen and level-up laws. Pin it with a retail
  BG2:EE check of bard levels 1, 2, 5, 9, 13 and 20, and with a synthetic table that has no
  row `1`.

## 2. Live invariants over areas (BG2:EE)

`scripts/soak-area.mjs` gained `INVARIANTS=1`. After every tick it checks each actor on the map
for:

- integer base and modified stats;
- a finite, in-bounds position;
- `HP ≤ modified max` once the first ten ticks have passed (§1.1);
- `NUMBEROFATTACKS` between 0 and 10.

Results:

- AR0604, AR0300 and AR0602 at 120 ticks with FIGHT: **no breach**.
- The 60-area run (seed 2299, MOVE + FIGHT, 300 ticks) is recorded in §4.

## 3. Content soaks on BG:EE and IWD:EE (first runs)

`soak-spells`/`soak-items`/`soak-dialogs` gained `AREA=` and `FOE=`, because the hard-coded
`MEPFIR01` foe is BG2-only. On BG:EE that crashed the probe with a null `setPos`. A missing foe
now throws, naming the creature and the game.

| Game   | Soak                               | Result                                                                                                                                                   |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BG:EE  | spells 1207/1207 (AR2600, GNOLL)   | clean. Accepted lines only: `Dialogue([PC])` in IMOEN.BCS, and `cddetect` (`Could not load spell`, data)                                                 |
| BG:EE  | items 1530/1530                    | clean. Only the FIST slot line (below)                                                                                                                   |
| BG:EE  | stores 135                         | `Invalid resource reference` / `Nonexistent random item` for SoD items (SW1H7x, XBOW09, …): they live in `dlc/sod-dlc.zip`, which is not mounted (BGE-1) |
| IWD:EE | spells 1226/1226 (AR1000, ORC2004) | clean. `#bonecir` is absent from the data, and the MGO2SDE BAM table line is already accepted                                                            |
| IWD:EE | items 1857/1857                    | clean. Only the FIST slot line                                                                                                                           |
| IWD:EE | stores 99                          | **0 issues** (253 bought, 238 sold)                                                                                                                      |
| IWD:EE | dialogs 212/212                    | clean. CDVEX `[PC]` target lines are accepted                                                                                                            |

**FIST slot line** (`Unknown slot effect type set: 2`): the item soak moves the `FIST` item in
and out of the fist slot. `KillSlot` has no `SLOT_EFFECT_FIST` case upstream either, and logs
FATAL from `default:` (`Inventory.cpp:468–470`). This is a probe artifact; no game script
empties the fist slot.

## 4. Area batch 8 and the invariant sweep (BG2:EE)

- **Batch 8** (seed 2298): 40 previously unsoaked areas — AR1303, OH7300, AR0012, OH8000,
  OH6010, AR6101, AR0021, AR2014, AR0805, AR0415, AR6103, AR0084, AR0518, AR2500, AR3019,
  AR0202, AR1003, AR0413, AR5507, AR1800, AR0507, AR0020, AR1400, AR2015, AR2018, AR0901,
  AR0812, AR2805, AR0407, AR6107, AR5506, AR0527, AR2208, AR5010, AR0402, AR5503, AR1204,
  AR0401, AR0322, AR0015. MOVE + FIGHT, 300 ticks. **No throws**; peak 549 MiB. Every line was
  already classified in `known-issues.md`:
  - `SetCutSceneBreakable` is an upstream stub.
  - The empty-name random item comes from a CRE with an all-zero resref.
  - The headless `OpenDialogButton` line.
- **Invariant sweep** (seed 2299): 60 names drawn from this audit's earlier batches, with
  INVARIANTS + MOVE + FIGHT at 300 ticks. 13 of the names are BG:EE/IWD:EE areas that BG2:EE
  doesn't have (`area resource not found`), which leaves 47 real areas. **0 invariant
  breaches, 0 throws, 0 STUCK**; peak 1.13 GiB. The remaining lines are all accepted:
  - `Dialogue([PC])` target lines;
  - `SPWI506 not known or memorized` (`Scriptable.cpp:1270/1307`);
  - the MGO4ca animation factory;
  - the headless `DeathWindowEnd` line.

## 5. Outcome

One port bug, MECH-1 (bard spell slots), fixed in r2298 and pinned by
`test/r2298-bard-spell-slots.test.js`. Covered and clean:

- THAC0, saves, lore and HP for all 21 BG2:EE classes;
- priest, druid, paladin and ranger slot tables;
- live stat, position, HP and APR invariants on 47 areas;
- BG:EE and IWD:EE spell, item, store and dialog soaks.

## 6. Second pass (r2299): thieving, trading, scripting, save/load, pause, map objects

The owner asked for a check of every mechanic: spells, dialogs, trading, stealth,
pickpocketing, traps, lockpicking, fighting, map objects, world-state scripts, and
pause/resume/save/load/reboot.

| Area                     | Method                                                                                                                                                                                                                                                 | Result                                                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| thief skill bonuses      | `grb-tmp/probe-skills.mjs`: 7 races × 9 DEX values, all 7 skills against `SKILLRAC` + `SKILLDEX` (`Actor.cpp:3128–3143`, `GetSkillBonus` `:11320–11351`)                                                                                               | **match** (63 thieves, 0 mismatches)                                                                                                                                                                                                                                                                                                                  |
| lockpicking, trap disarm | side-by-side read of `Highlightable::TryPickLock`/`TryDisarm` (`Highlightable.cpp`) against `Highlightable.js`; constants `SX_DIVIDE` 1 (`Game.h:38`) and `XP_*` (`Scriptable.h:98–101`)                                                               | **match** in logic, but the services behind it are missing: MECH-2 and MECH-3                                                                                                                                                                                                                                                                         |
| pickpocketing            | `GameScript::PickPockets` (`Actions.cpp:4647–4789`) against `ActionLinks.js`                                                                                                                                                                           | **match** (ppbehave, sltsteal DC, LuckyRoll, gold path, XP)                                                                                                                                                                                                                                                                                           |
| stealth                  | `Actor::TryToHide` against `tryToHide`                                                                                                                                                                                                                 | **match**, including upstream's unsigned light arithmetic and the shadowdancer case                                                                                                                                                                                                                                                                   |
| trading                  | `GUISTORE.py:1747–1801` `GetRealPrice` against `core/StorePricing.js`; CHR column through `GetCharismaBonus` (`Interface.cpp`, `chrmodst`); `repmodst` column `rep//10-1`                                                                              | **match** (Python floor division ported as `Math.floor`)                                                                                                                                                                                                                                                                                              |
| script coverage          | `grb-tmp/probe-links.mjs`: every name in upstream's `triggernames`/`actionnames`/`objectnames` (`GameScript.cpp:56–1265`) against the port's link tables                                                                                               | triggers 426/426 and objects 139/139. Of 629 actions, 627 match by name; `createvisualeffectobjectsticky` and `setglobalrandomplus` are bound through `actionAliases` (`ScriptTables.js:92–95`). The only stubs are upstream's own (`SetCutSceneBreakable`, `MoveToCampaign`, `SetNoWaitX`; the `CutSceneBroken` trigger logs at `Triggers.cpp:4732`) |
| save → reboot → load     | `grb-tmp/probe-roundtrip.mjs` (AR0602; a second loaded area AR0601): change globals, area and actor locals, gold, reputation, doors (open, lock), container items, trap detection, PC HP/XP and an NPC position; save; boot a fresh engine; load; diff | **match**, apart from five accounted-for differences (listed below the table)                                                                                                                                                                                                                                                                         |
| pause / resume           | `grb-tmp/probe-pause.mjs`                                                                                                                                                                                                                              | **match**: game time frozen for 60 paused ticks while real time advances; resume continues                                                                                                                                                                                                                                                            |
| map-object interaction   | `grb-tmp/probe-interact.mjs`: a level-20 thief runs `OpenDoor`/`CloseDoor`/`PickLock`/`RemoveTraps` on every door and trapped container of AR0602                                                                                                      | state **correct** (13 doors opened, 1 closed, 8 traps removed, 7 locks of difficulty 100 refused), but **0 XP** for the 8 disarms and `Missing displaymsg.displayMsgAtLocation` ×8: MECH-2 and MECH-3                                                                                                                                                 |

The five round-trip differences, all explained:

- Game time is truncated to the GAM's 15-tick unit (31556 → 31545).
- Item flag `ACQUIRED` (0x10) is masked on save (`CREImporter.cpp:2003`, `AREImporter.cpp:2056`).
- A container item's resref changes case.
- PC script names: the save writes `ignoredFields.origScriptName` (`CREImporter.cpp:2310`); the probe's harness name was never persisted upstream either.
- PC gold moves to the party pool through `pcf_gold` on the first refresh (`Actor.cpp:1277–1287`); the total is conserved. The harness sets gold before `joinParty`.

The second area's variable, door and container changes come back from the SAV. Actor
locals come back through opcode 187 on the first refresh, as upstream.

Probe misuses, not bugs:

- `joinParty(pc, 3)` sets `JP_INITPOS` for an actor with `InParty` 0, which places it at
  0,0 (`STARTPOS` column −1). Upstream's `LoadCreature` sets `InParty` from the party slot
  first (`GameData.cpp:103`, `CREImporter.cpp:816`).
- The campaign template's AR0602 "newgame" cutscene blocks saving (reason 1) until it ends.

### MECH-2: lockpicking and trap removal award no XP (P2)

- **Port:** `Highlightable.js` `tryPickLock` (`:304`) and `tryDisarm` (`:401`) read
  `this.services.getXPBonus?.(…) ?? 0`. They also call `resetTargetMode?.()`.
- **Oracle:** `gamedata->GetXPBonus(XP_LOCKPICK|XP_DISARM, GetXPLevel(1))` and
  `game->ShareXP(xp, SX_DIVIDE)` (`Highlightable.cpp`), plus
  `core->GetGameControl()->ResetTargetMode()`.
- **Data:** BG2:EE `XPBONUS.2DA` gives 250–1550 XP for `PICK_LOCK` and 1000–3250 for
  `DISARM_TRAP`.
- **Defect:** neither the map services (`boot.js` `mapServices`), which doors and
  infopoints copy, nor the container bag supplies `getXPBonus` or `resetTargetMode`. Every
  successful lockpick and disarm shared 0 XP, and the cursor stayed in pick/disarm mode.
  Measured: 8 disarms by a level-20 thief gained 0 XP.
- **Fix:** add both seams to `mapServices`.

### MECH-3: container lock and trap feedback dropped (P3)

- **Port:** `Map.addContainer` (`core/Map.js`) builds a hand-picked services bag:
  `autopauseTrap`, `game`, `hasFeature`, `gameData`, `checkItemType`, `getItem`,
  `freeItem`.
- **Oracle:** containers reach the global `displaymsg` and `core` like every
  Highlightable (`Map.cpp:3262–3275`; `Highlightable.cpp` TryPickLock and TryDisarm
  messages).
- **Defect:** the bag has no `displaymsg`, `getXPBonus`, `resetTargetMode` or
  `scriptRuntime`. "Trap disarmed", "lock picked" and "lockpick failed" never showed for
  containers, and each one logged `Missing displaymsg…; message dropped`.
- **Fix:** build the container's bag from the map's services, as `AREImporter` does for
  doors (`new Door({ ...map.services, … })`), then apply the container-specific seams.

## 7. Combat pass (r2300, 2026-12-12)

The owner confirmed continuing with fighting and reload-into-a-running-game.

| Area              | Method                                                                                                                                                                                                               | Result                                                                                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kill → XP         | `Actor::Die` XP block (`Actor.cpp:5585–5610`) against `Actor.js`                                                                                                                                                     | **match** (`SX_DIVIDE \| SX_COMBAT`, plus `SX_CR` behind CHALLENGERATING; summons and familiars grant XP)                                                                                                                                                                                                        |
| duels             | `grb-tmp/probe-duel.mjs`: a level-15 fighter with SW1H01 attacks 15 BG2:EE creatures until death                                                                                                                     | **9 kills, each sharing exactly the creature's `XPVALUE`** (orc 95, ogre 270, giant spider 450, skeleton warrior 4000, …). The iron golem and balor take no damage from a non-magical sword (weapon immunity). The troll regenerates. The mind flayer kills by draining Intelligence to 0 (state `0x800`, INT 0) |
| attacks per round | `grb-tmp/probe-apr.mjs`: fighter, ranger, paladin, thief and mage × levels 1/7/12/13/20 × 0–5 proficiency stars, against `WSPATCK.2DA` decoded as `GameData.cpp:596–603` and `GETS_PROF_APR` (`Actor.cpp:3000–3027`) | **match** (125 cases). An unproficient wielder keeps the default of 1 attack (`Actor.cpp:3104`)                                                                                                                                                                                                                  |
| melee timing      | `InitRound`/`PerformAttack` traced: round = `ATTACK_ROUND` `DURATION` 100 ticks, initiative `round*spdfactor/(apr*10)`                                                                                               | **match**                                                                                                                                                                                                                                                                                                        |
| area fight soak   | `FIGHT=1 INVARIANTS=1 scripts/soak-area.mjs`, 40 seeded BG2:EE areas (seed 2300) plus 6 hand-picked ones                                                                                                             | 0 throws. The only invariant hits came from the probe itself (see below)                                                                                                                                                                                                                                         |

Harness defects found and fixed (no engine change):

- **Melee damage never landed headless.** The hit's Damage effect rides the attack
  projectile, which `UpdateActorState` fires on frame 8 of the attack animation
  (`Actor.cpp:7915–7931`). Frames advance only in the draw pass
  (`Map.cpp:1051` → `UpdateDrawingState` → `NextFrame`, `Actor.cpp:8454`). `soak-area.mjs`
  stepped only REALLYDIED actors, and `soak-creatures.mjs` stepped none. Every
  `FIGHT=1` run before r2300 logged `[Hit]` lines that dealt no damage. Both now step
  every actor, as `r1340-combat-ee.test.js` does.
- **HP grace period.** The HP-over-max invariant waited 10 _area_ ticks. The clamp after a
  max-HP change is delayed until game time moves on (checkHP, `Actor.cpp:2822–2836`), and
  script-created actors (OHRTREYA in AR2000, at tick 275) appear late. The grace period
  now counts from the actor's first tick.
- **APR bound.** The 0–10 bound was wrong. APR is stored doubled, opcode 1 tops out at 10
  (`FXOpcodes.cpp:1044–1052`), the style bonus is added on top when an opcode 1 with
  Parameter2 1 is present (`Actor.cpp:3095–3096`), and improved haste doubles the result
  (`:2842–2845`). Senani04 reached 26 from `SPCL901` (opcode 1 set to 5, plus improved
  haste), which the port computes as upstream does. The new bound is 0–40.

**BO-7** (loading over a running game) stays open, for the reason given in
`audit-boot-order-2026-12-11.md` (r2288): upstream swaps in a new `Game`, while the port's
seams close over one object. The browser host restarts its session for every load.
