# S3 — Scriptable entities, dialog/journal/display, chargen & progression (wave 17)

Date: 2026-12-08 · Branch `truthfulness-sweep` · Tree `44c07ab9` (r2175) + the AddAction WIP, which
became `6e79864a` mid-audit (see below; content identical) · Auditor: slice S3
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only, never edited). All oracle cites are
relative to that `gemrb/` directory; all port cites are relative to `packages/engine/src/`.

**Tree state and WIP.** The audit started at `git rev-parse --short HEAD` = `44c07ab9` (r2175) with
the WIP the brief describes uncommitted: `core/GUI/GameControl.js`, `core/Scriptable/Scriptable.js`
(the AddAction string-overload fix), four test files, `docs/engine/decisions.md`,
`docs/engine/port-status.md`, `port-manifest.json`. **Mid-audit that WIP was committed by another
session as `6e79864a`** ("AddAction's string overload, and the decision log put back together", the
same nine files); the working tree is now clean at `6e79864a`, and every file I quote is
byte-identical to what I read (spot-checked by anchor: `Scriptable.js:799/822`, `Actor.js:5556`, the
same line numbers before and after; `Actor.js` is not part of that commit). `Scriptable.js` is in this
slice, so it was audited **as the WIP, i.e. as `6e79864a`'s content**; §5 records what the change does
and that it is sound. Nothing was edited, staged or retrieved from git by me — `git status` shows
only this report's directory as untracked. The only file written is this report; analysis scratch
lived outside the repo (`/tmp/w17s3/`).

**Scope owned by this slice** (nothing else was audited):

| #   | Engine file (LOC)                            | Oracle twin(s)                                                                    |
| --- | -------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | `core/Scriptable/Actor.js` (11 461)          | `core/Scriptable/Actor.cpp` 11 904 + `.h`                                         |
| 2   | `core/Scriptable/Scriptable.js` (1 997)      | `core/Scriptable/Scriptable.cpp` 1 687 + `.h`                                     |
| 3   | `core/Scriptable/Movable.js` (864)           | `core/Scriptable/Movable.cpp` 993 + `.h`                                          |
| 4   | `core/Scriptable/Door.js` (492)              | `core/Scriptable/Door.cpp` 388 + `.h`                                             |
| 5   | `core/Scriptable/Container.js` (214)         | `core/Scriptable/Container.cpp` 180 + `.h`                                        |
| 6   | `core/Scriptable/InfoPoint.js` (287)         | `core/Scriptable/InfoPoint.cpp` 260 + `.h`                                        |
| 7   | `core/Scriptable/Highlightable.js` (453)     | `core/Scriptable/Highlightable.cpp` 319 + `.h`                                    |
| 8   | `core/Scriptable/Selectable.js` (125)        | `core/Scriptable/Selectable.cpp` 118 + `.h`                                       |
| 9   | `core/Scriptable/OverHeadText.js` (269)      | `core/Scriptable/OverHeadText.cpp` 199 + `.h`                                     |
| 10  | `core/Scriptable/CombatInfo.js` (379)        | `core/Scriptable/CombatInfo.cpp` 325 + `.h`                                       |
| 11  | `core/Scriptable/PCStatStruct.js` (391)      | `core/Scriptable/PCStatStruct.cpp` 274 + `.h`                                     |
| 12  | `core/Scriptable/TileObject.js` (42)         | `core/Scriptable/TileObject.cpp` 37 + `.h`                                        |
| 13  | `core/Dialog.js` (51)                        | `core/Dialog.cpp` 55 + `.h`                                                       |
| 14  | `core/DialogHandler.js` (516)                | `core/DialogHandler.cpp` 519 + `.h`                                               |
| 15  | `core/DialogMgr.js` (31)                     | `core/DialogMgr.h` 22                                                             |
| 16  | `core/DisplayMessage.js` (440)               | `core/DisplayMessage.cpp` 402 + `.h`                                              |
| 17  | `core/Journal.js` (146)                      | fold of `core/Game.cpp:1009–1127` (no `Journal.cpp`)                              |
| 18  | `core/CharGen.js` (1 054)                    | folds of `GUIScripts/{bg1/GUICG2,bg1/GUICG4,bg2/CharGen*,CharGenEnd,LUCommon}.py` |
| 19  | `core/LevelUp.js` (478)                      | fold of `GUIScripts/{LevelUp,LUCommon}.py`                                        |
| 20  | `core/DualClass.js` (215)                    | fold of `GUIScripts/{DualClass,GUICommon}.py`                                     |
| 21  | `plugins/DLGImporter/DLGImporter.js` (416)   | `plugins/DLGImporter/DLGImporter.cpp` 362 + `.h`                                  |
| 22  | `plugins/CREImporter/CREImporter.js` (1 413) | `plugins/CREImporter/CREImporter.cpp` 2 793 + `.h`                                |

Read-only instruments used: `node scripts/port-methods.mjs --audit` (1 259/1 259, 0 missing;
Actor 290/290, Scriptable 64/64, Movable 27/27, Door 23/23, Container 13/13, InfoPoint 12/12,
Highlightable 12/12), `scripts/check-oracle-cites.mjs` (21 137 cites, "no stale cites", 7 860 named
cites with 9 off their definition — report-only), `scripts/check-bare-cites.mjs` (32 suspects, none
in this slice), `scripts/port-depth.mjs --check` (0 drifted), plus `git diff`, `grep`, `awk` and two
throw-away node scripts under `/tmp/w17s3/` (seam-provider sweep, `unit-tested (X.test.js)`
existence check). No test suite, no soak script was run (rule 22).

---

## §1 Verdict

This slice is a **faithful port with no missing file and no missing method**, and the wave-16 fixes
in it hold. Every one of the 22 files has a same-named oracle twin except the four documented folds
(`Journal`, `CharGen`, `LevelUp`, `DualClass`; upstream has no `.cpp` for any of them — verified with
`find`), and `port-methods` reproduces the census exactly (290/290 Actor, 64/64 Scriptable, …).

The high-traffic Actor laws I read limb-for-limb this wave — the whole damage pipeline
(`Damage`), `GetHit`, `Die`, `CheckOnDeath`, `SendDiedTrigger`/`OfType`, `ProcessKillXP`,
`GetSavingThrow`, `InitRound`, `InitStatsOnLoad`, `GetArmorSkillPenalty`(both overloads),
`AddExperience`, `Resurrect` — are faithful, including the C-arithmetic corners (ieDword wraps,
`Math.imul` in the morale ladder, signed/unsigned comparisons) that earlier waves had to fight. The
dialog stack (`DialogHandler`, `Dialog`, `Journal`, `DLGImporter`) and the whole `DisplayMessage`
chain are also faithful; I closed wave 16's last display blind spot (`GetSpeakerColor`) and found
it exact.

The dominant failure class here is **not structural but residual arithmetic-flag drift**: the two
real defects are `base`-vs-`modified` stat reads in the engine-side CharGen fold
(`W17-S3-02`, `-03`), where the port's _own other copy_ in `GUIScripts/LUCommon.js` already reads the
flag the oracle reads. Both live on the level-up path (`core/LevelUp.js` → `core/CharGen.js`), are
narrow in reach, and are invisible to every gate.

The remaining two rows are truthfulness debt: one silent long-name path in `checkOnDeath` that the
wave-16 `resurrect` fix left behind (`W17-S3-01`), and one wrong-function cite in `DLGImporter`
(`W17-S3-04`, the exact class `check-oracle-cites` cannot see). **0 P0, 0 P1, 0 P2, 4 P3.** Residual
risk is concentrated where nobody has read yet: `PerformAttack`'s 315 oracle lines, `UseItem`/
`ChargeItem`, the `pcf_*` bodies, and CREImporter's per-version record layouts (§6).

---

## §2 Coverage

Depth: `deep` = read against the oracle branch by branch **this wave**; `medium` = key limbs compared,
rest triaged; `mechanical` = census/cite/diff only — **not** declared clean. A file marked deep on a
subset names the subset.

| #   | Engine file         | Oracle                                 | Method census                                                                                     | Depth this wave                                                                                                                                                                                                                                                                                                         | Result                                                                                                                                                                            |
| --- | ------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `Actor.js`          | `Actor.cpp` + `.h`                     | 290/290 (`port-methods`), 0 missing; 445 JS members incl. `#private` helpers and merged overloads | **deep** on 26 methods (damage pipeline, `getHit`, `die`, `checkOnDeath`, `sendDiedTrigger`+`OfType`, `processKillXP`, `getSavingThrow`, `rollSaves`, `initRound`, `initStatsOnLoad`, `getArmorSkillPenalty`(+`Parts`), `getMaxEncumbrance`, `addExperience`, `resurrect`, `incrementDeathVariable`/`update             | incrementOrCreateVariable`, `getSoundFolder`, `reactToDeath` head); **medium** on the 420-line churn since r1764 (`git diff c5339b1c..HEAD`); remaining ~250 methods triaged only | 1 finding (`-01`) |
| 2   | `Scriptable.js`     | `Scriptable.cpp` + `.h`                | 64/64, 0 missing (`~Scriptable` → GC)                                                             | **medium**: the whole action-queue block `addActionString`/`addAction`/`addActionInFront`/`getNextAction`/`popNextAction`/`releaseCurrentAction` vs `Scriptable.cpp:371–505`, **including the uncommitted WIP**; wave-16 deep on `tickScripting` not re-derived                                                         | no finding; WIP audited and sound (§5)                                                                                                                                            |
| 3   | `Movable.js`        | `Movable.cpp` + `.h`                   | 27/27                                                                                             | **mechanical** + read of the 62-line churn since r1764 (`moveTag`, `logDebugPathfinder` calls; no law change)                                                                                                                                                                                                           | no finding                                                                                                                                                                        |
| 4   | `Door.js`           | `Door.cpp` + `.h`                      | 23/23                                                                                             | **medium**: `blockedOpen` seam hardening + `DNJ.JUMP` + `TargetMode.Pick` from the churn                                                                                                                                                                                                                                | no finding                                                                                                                                                                        |
| 5   | `Container.js`      | `Container.cpp` + `.h`                 | 13/13                                                                                             | **mechanical** (33-line churn reviewed: enum constants only)                                                                                                                                                                                                                                                            | no finding                                                                                                                                                                        |
| 6   | `InfoPoint.js`      | `InfoPoint.cpp` + `.h`                 | 12/12                                                                                             | **mechanical** (43-line churn reviewed: predicate order + TargetMode)                                                                                                                                                                                                                                                   | no finding                                                                                                                                                                        |
| 7   | `Highlightable.js`  | `Highlightable.cpp` + `.h`             | 12/12                                                                                             | **medium**: `triggerTrap` restructure + `setTrapDetected` autopause-seam log (39-line churn)                                                                                                                                                                                                                            | no finding                                                                                                                                                                        |
| 8   | `Selectable.js`     | `Selectable.cpp` + `.h`                | 9/9                                                                                               | **mechanical**                                                                                                                                                                                                                                                                                                          | no finding (wave 13 deep)                                                                                                                                                         |
| 9   | `OverHeadText.js`   | `OverHeadText.cpp` + `.h`              | 6/6                                                                                               | **medium**: `setText` append/spaceOut ladder vs `OverHeadText.cpp:21–62`, `display`, `fixPos`, `getHeightOffset`, `draw` vs `:104–127`                                                                                                                                                                                  | no finding; `OverHeadMsg.draw` body (oracle `:131–197`) only landmark-read → §6                                                                                                   |
| 10  | `CombatInfo.js`     | `CombatInfo.cpp` + `.h`                | 23/23                                                                                             | **mechanical**                                                                                                                                                                                                                                                                                                          | no finding (wave 13 deep)                                                                                                                                                         |
| 11  | `PCStatStruct.js`   | `PCStatStruct.cpp` + `.h`              | 10/10                                                                                             | **mechanical**                                                                                                                                                                                                                                                                                                          | no finding (wave 16 re-anchored all cites)                                                                                                                                        |
| 12  | `TileObject.js`     | `TileObject.cpp` + `.h`                | 3/3                                                                                               | **mechanical**                                                                                                                                                                                                                                                                                                          | no finding                                                                                                                                                                        |
| 13  | `Dialog.js`         | `Dialog.cpp` + `.h`                    | 3/3                                                                                               | **deep** (all 51 lines)                                                                                                                                                                                                                                                                                                 | clean (§5)                                                                                                                                                                        |
| 14  | `DialogHandler.js`  | `DialogHandler.cpp` + `.h`             | 14 defs, 0 missing (4 `#private` renames)                                                         | **deep** (all 516 lines, function-by-function vs all 17 oracle definitions)                                                                                                                                                                                                                                             | clean; two off-by-one cites noted inside W17-S3-04                                                                                                                                |
| 15  | `DialogMgr.js`      | `DialogMgr.h`                          | 2/2                                                                                               | **mechanical** (wave 16 read whole)                                                                                                                                                                                                                                                                                     | no finding                                                                                                                                                                        |
| 16  | `DisplayMessage.js` | `DisplayMessage.cpp` + `.h`            | 21/21                                                                                             | **deep** (all 440 lines, including `getSpeakerColor`, wave 16's last blind spot)                                                                                                                                                                                                                                        | clean (§5)                                                                                                                                                                        |
| 17  | `Journal.js`        | fold `Game.cpp:1009–1127`              | 7 methods vs 6 upstream functions                                                                 | **deep** (all 146 lines)                                                                                                                                                                                                                                                                                                | clean (§5)                                                                                                                                                                        |
| 18  | `CharGen.js`        | fold of the BG chargen/LUCommon Python | fold; `initActorTables` = `Actor::InitActorTables`                                                | **deep**: `setupHP` (870–954 vs `LUCommon.py:331–457`), `setupSavingThrows` (718–790 vs `:192–250`), `setupThaco` vs `:262–290`, `setupLore` vs `:297–325`, `getStartingXP`, `getLevelFromExp`, `resolveClassAbilities`; **medium** `initActorTables` vs `Actor.cpp:1654–2305`; `rollAbilities`/`abilityLimits` triaged | 2 findings (`-02`, `-03`)                                                                                                                                                         |
| 19  | `LevelUp.js`        | fold `LevelUp.py` + `LUCommon.py`      | fold                                                                                              | **medium**: `canLevelUp` vs `LUCommon.py:80–142` (all four branches), `prepareLevelUpActor`'s HP-gate/level-diff hand-off; `reactivateBaseClass`/`levelUpActor` tails triaged                                                                                                                                           | no finding; residual law unread → §6                                                                                                                                              |
| 20  | `DualClass.js`      | fold `DualClass.py` + `GUICommon.py`   | fold                                                                                              | **medium-deep**: `canDualClass` and `dualClass` limb by limb vs `DualClass.py:150–238` (levels swap ladder, THAC0 row, saves)                                                                                                                                                                                           | no finding (§5, including the priest-spell split)                                                                                                                                 |
| 21  | `DLGImporter.js`    | `DLGImporter.cpp` + `.h`               | 9 upstream defs → 6 functions + 2 inline folds                                                    | **deep** (all 416 lines): `parseDlg` tables/Order, `splitDialogStatements` vs `GetStrings`, `getActionLength` vs `GetActionLength`, `importDialog` vs `GetDialog`/`GetTransition`                                                                                                                                       | 1 cite finding (`-04`)                                                                                                                                                            |
| 22  | `CREImporter.js`    | `CREImporter.cpp` + `.h`               | 45 upstream methods → 8 functions                                                                 | **medium**: version gate + `parseCre`'s 0x00–0x2D4 header block re-derived field by field against `CREImporter.cpp:1286–1399`, `importCreature`'s stat mapping (APR fold, proficiency/UndeadLevel split, EE portrait rewrite, StrRefs), `swapKitWords`; write path and the V1.2/V2.2/V9.0 layouts **not** read          | no finding (§5); §6 blind spot                                                                                                                                                    |

**Census totals for the slice.** 18 same-named `.cpp`+`.h` → one JS module pairs; 1 fold with a
documented non-`.cpp` oracle (`Journal` → `Game.cpp:1009–1127`); 3 folds with no oracle module in the
snapshot (`CharGen`, `LevelUp`, `DualClass` — confirmed with `find _blobs_/gemrb-master/gemrb
-iname "*chargen*" -o -iname "*levelup*" -o -iname "*dualclass*"`, which returns only `GUIScripts/`
hits); 0 invented modules; **0 missing method names**; the only non-upstream member names are
`#private` renames and merged-overload helpers, each documented at its site.

**What I did not read**: `PerformAttack` (oracle `Actor.cpp:7353–7668`, port `:8010–…`),
`UseItem`/`ChargeItem`/`TryUsingMagicDevice`/`UseItemPoint`, `LearnSpell`/`Rest`/
`RestoreSpellLevel`, `ApplyKit`/`ApplyClab*`/`ApplyFeats`/`ApplyExtraSettings`, the ~60 `pcf_*`
bodies, `GetCombatDetails`/`GetToHit`/`GetDefense`/`GetProficiencyBonus`, `DropItem`, `SetPortrait`,
`AddAnimation`, `DrawActorSprite`, `Movable::DoStep`, `OverHeadMsg::Draw`, the CRE write path and
per-version layouts, `LevelUp.reactivateBaseClass`/`levelUpActor` bodies. §6 orders them by risk.

---

## §3 Findings

| #         | Sev | Kind           | Port (file:line)                         | Oracle cite                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                            | Conf.    |
| --------- | --- | -------------- | ---------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| W17-S3-01 | P3  | SILENT-FAILURE | `core/Scriptable/Actor.js:5556–5558`     | `core/Scriptable/Actor.cpp:5867–5876`                          | `checkOnDeath` builds `` `${scriptName}_DEAD` `` with no `ieVariable` length guard and no log, then writes it. Upstream formats into a 32-char `ieVariable`, **logs ERROR** on failure and writes the truncated key. The wave-16 `W16-S3-06` fix ported that guard into `resurrect` (`:3627–3646`) and into `incrementDeathVariable` (`:7584–7600`) but missed this third site — the same file, the same law, a sibling path. A 33+-char script name writes a _different_ locals key than upstream with no trace (rule 12).                                                                                                              | port: `const varname = \`${this.getScriptName()}_DEAD\`; this.updateOrCreateVariable(game.locals, varname, 1);`. Oracle: `if (!varname.Format("{}_DEAD", scriptName)) Log(ERROR, "Actor", "Scriptname {} … too long for generating death globals!", …);`then`UpdateOrCreateVariable(game->locals, varname, 1)`. Compare the port's own correct twin at `:7586–7598` (`if (varname.length > 32) { Log(ERROR …); varname = varname.slice(0, 32); }`). | high     |
| W17-S3-02 | P3  | PARITY         | `core/CharGen.js:753`                    | `GUIScripts/LUCommon.py:207`                                   | `setupSavingThrows` computes the racial-save column from the **modified** CON; upstream reads the **base** CON (`GetPlayerStat(pc, IE_CON, 1)`, and `GUIScript.cpp:6132` shows base=1 → `GetCreatureStat(…, !BaseStat)`). Level-up while a CON-boosting item/effect is active therefore picks the wrong row of the small-race save table. The port's own other copy already reads base (`GUIScripts/LUCommon.js:183`). Narrow: only races whose `racedata.2da` has a `SAVE` row (BG2 dwarves/halflings/gnomes).                                                                                                                          | port `let con = actor.getStat(IE.IE_CON) - 1;` vs oracle `Con = GemRB.GetPlayerStat (pc, IE_CON, 1)-1`; sibling port `con = pc.getBase(IE.IE_CON) - 1;`. Reached via `core/LevelUp.js:257` → `prepareLevelUpActor` on every BG2 level-up.                                                                                                                                                                                                           | high     |
| W17-S3-03 | P3  | PARITY         | `core/CharGen.js:952–953`                | `GUIScripts/LUCommon.py:455–456`                               | `setupHP`'s HP write adds the gain to the **base** hit points; upstream adds it to the **modified** hit points (`GetPlayerStat(pc, IE_HITPOINTS)` with no base flag) and writes the result as base. When an effect is modifying current HP at the moment of level-up (HP-modifier opcodes), the port lands the character on a different HP than upstream. The port's own other copy reads modified (`GUIScripts/LUCommon.js:384`). Note the neighbouring `MAXHITPOINTS` line is correct (upstream `:455` does read base there).                                                                                                          | port `actor.setBase(IE_HITPOINTS, actor.getBase(IE.IE_HITPOINTS) + currentHP);` vs oracle `GemRB.SetPlayerStat (pc, IE_HITPOINTS, CurrentHP + GemRB.GetPlayerStat (pc, IE_HITPOINTS));` (base=0 → modified, per `GUIScript.cpp:6122–6135`). Sibling: `setPlayerStat(svc, pc, IE.IE_HITPOINTS, currentHP + pc.getStat(IE.IE_HITPOINTS));`.                                                                                                           | med-high |
| W17-S3-04 | P3  | STALE          | `plugins/DLGImporter/DLGImporter.js:173` | `plugins/DLGImporter/DLGImporter.cpp:22–26` (cited `:100–110`) | The header comment attributes the v1.0/v1.0.4 detection quirk (`StatesOffset === 0x34`) to `DLGImporter.cpp:100–110`; those lines are inside `GetTransition` (`ReadResRef(dt.Dialog)`, `ReadDword(dt.stateIndex)`, the trigger/action flag tests). The detection is `Import`'s `:22–26`. A right-range/wrong-function cite — exactly the class `check-oracle-cites` cannot see. Same file, same family, two smaller drifts: `GetActionLength (…:222–264)` overruns the function (it ends at `:257`), and `core/DialogHandler.js:75` / `:196` cite "DialogHandler.cpp:167", which is the comment line — the `RunFunction` call is `:168`. | port line read verbatim; oracle `awk` of both ranges. `check-oracle-cites` reports "no stale cites" (range-only gate).                                                                                                                                                                                                                                                                                                                              | high     |

Counts: **0 P0 · 0 P1 · 0 P2 · 4 P3 = 4**. By kind: `PARITY` 2, `SILENT-FAILURE` 1, `STALE` 1.

---

## §4 Detail

No P0/P1/P2 rows. The two `PARITY` rows are subtle enough to restate with their reachability:

### W17-S3-02 · base vs modified CON in the racial save-table lookup

Upstream is explicit about the flag: `Levels, NumClasses, Class = _SetupLevels (pc, Level, -1)`
(`LUCommon.py:198`) hands over _level minus one_, and the racial block reads
`Con = GemRB.GetPlayerStat (pc, IE_CON, 1)-1` (`:207`) — the `1` is `Base`. The port keeps the level
math right (its `c.level - 1` clamp at `CharGen.js:780`) but drops the flag on CON. The consequence is
one column of `racesave.2da`-style tables: with a `CON +1` girdle worn, a halfling's save row is
read one column over. It cannot fire at chargen (no gear yet) and cannot fire for races without a
`SAVE` row, so the practical surface is "level-up while wearing a CON item, small race". The fix is
one word (`getStat` → `getBase`) and the sibling copy already has it.

### W17-S3-03 · base vs modified HP in the level-up write

`LUCommon.py:455` correctly reads `IE_MAXHITPOINTS` with `, 1` (base) and `:456` deliberately does
**not** flag `IE_HITPOINTS`, i.e. upstream adds the gained HP to whatever the actor currently has
_including_ effect modifiers, then stores that as the new base. The port mirrors the first line and
not the second. Reachability: an HP-modifying effect (or a drain) live at the moment `Done` is
pressed on the level-up screen. The port's `GUIScripts/LUCommon.js:384` reads it the upstream way,
which is the cheapest confirmation that this is drift and not a decision.

---

## §5 Verified clean (wave 18 need not re-read these)

**Prior-wave rows re-checked (2–4 as instructed; all four wave-16 rows in the slice spot-verified)**

- `W16-S3-01` (five `CFGCache` audio options) — **confirmed fixed**: the `svc()` literal now carries
  the five as live getters over `CFGCache` (`Actor.js:3020, 3023, 3026, 3029, 3032`), and the six
  readers still read `svc()` (`:5788`, `:8361`, `:8616`, `:8746`, `:10309`, `:10725`). The
  literal's other difficulty values remain snapshots, which is safe only because `updateActorConfig`
  runs at `LoadGame` before areas are built (`boot.js:7644`) — recorded as a §6 watch item.
- `W16-S3-03` (hpconbon row) — **confirmed fixed**: `CharGen.js:893` reads
  `conBonTable?.queryFieldSigned(actor.getStat(IE.IE_CON) - 1, 2)`, i.e. row `CON-1`, column 2, as
  `LUCommon.py:378` does, and `getStat` (modified) is the right flag there (`:378` has no base flag).
- `W16-S3-04` (`isBG1` gate) — **confirmed fixed**: `CharGen.js:896` reads `opts.isBG1 === true` and
  `:938` gates on `!(isBG1 && low === 0)`; producers exist at `boot.js:7028/8044/8050`
  (`guiGameFamilyFlags().isBG1`) and `:5636`.
- `W16-S3-06` (`resurrect` death-var guard) — **confirmed fixed for `resurrect` and
  `incrementDeathVariable`**, but the same law's third site is still silent → **W17-S3-01**.
- `W16-S3-02` (existence-sound seams) — **confirmed fixed**: `Actor.js:8468–8487` now logs and
  re-arms when `getListenerPosition` is missing (`boot.js:3602` supplies it), and falls back to
  Core's `withinAudibleRange` (`Core.js:171`) with the actor's own `hasFeature`.

**The uncommitted WIP (audited as-is)**

- `Scriptable.js:821–826` `addAction` now resolves the string limb of upstream's two overloads
  (`Scriptable.cpp:371–375` compile-then-queue vs `:377–411` queue-the-record) by delegating to
  `addActionString` and returning. `addActionString` (`:798–810`) still compiles first and enqueues
  the record, so the recursion is one level deep for every real `generateAction` (`boot.js:4417`,
  `:5181`); a stub that returns its input string would recurse, but the surrounding `try/catch`
  turns the resulting `RangeError` into the existing rule-12 log rather than a crash. With the
  companion `GameControl.js` change there is **no remaining `addAction("<text>")` call site** in
  `packages/engine/src` or `apps` (`grep -rnE '\.addAction\(\s*["'\''`]'`), so the queue can no longer
  receive a raw string — the r2097 family's shape, closed. No finding.

**Files read whole or effectively whole this wave (audited clean)**

- `Actor::Damage` — port `:4192–4520` vs `Actor.cpp:4296–4580`, branch by branch: the `modtype`
  switch incl. `MOD_ABSOLUTE`'s `GetBase` and `MOD_PERCENT`'s unsigned-wrap-then-trunc
  (`Math.trunc(((maxHP * dmg) >>> 0) / 100)` vs `GetStat(IE_MAXHITPOINTS) * damage / 100`), the
  Eye-of-the-Mage pop, the mirror-image pool (`LuckyRoll(1, images+1, 0) != 1`), the
  **hitter's**-EA difficulty gate, tortoise-shell bookkeeping (SHELL1/SHELL2/SHELLB + `return 0`),
  `ModifyDamage`'s by-reference pair, the frozen/petrified 123456, the `chunking+1`/PC-20 limit,
  `LastHitter`, the min-HP stun ladder (`below1hp*15`, `2*round_sec`), the four cap/drain combos,
  the innocent-reputation block, `killed`, `NoAwake`, `GetHit`, the two triggers, all three morale
  thresholds, the single `SetBase(IE_HITPOINTS)` write, `IF_ACTIVE`, the damage-type animation
  dispatch and both autopauses.
- `Actor::GetHit` (`:6714–6743` vs `:4116–4139`), `Actor::Die` (`:4789–4960` vs `:5613–5753` — the
  five cure effects, gore chunking, EXTRACOUNT ladder with `SEX_EXTRA 8`/`SEX_EXTRA2 10`/
  `SEX_MAXEXTRA 0x12` = `ie_stats.h:60–63`, `ID_Alignment`'s nibble compare vs
  `GameScript/Objects.cpp:1204–1215`, the iwd2 `MC_PLOT_CRITICAL` window),
  `Actor::CheckOnDeath` (`:5481–5600` vs `:5788–5922`, incl. all five `APP_*` bits,
  `IncrementDeathVariable`, the PST counter doubling), `SendDiedTrigger`+`OfType` (`:3554–3600` vs
  `:5520–5561`, all nine stats plus the `third`/`SUBRACE` arm), `ProcessKillXP` (`:8755–8800` vs
  `:5573–5611`, incl. `SX_DIVIDE|SX_COMBAT` and `CHALLENGERATING`→`SX_CR`),
  `Actor::GetSavingThrow` (`:3200–3380` vs `:3279–3399`) — both the 2e path (luck, save-vs-school,
  the PST litany with a **null** sender, the `FT_COMBAT` rate limiter keyed on `(prevType, prevRoll)`)
  and the 3e path (save DC, poison feats via the _provided_ `svc().hasFeat`, TRAPSAVE loop with
  `boot.js:4211`'s `classesiwd2`, aura of courage, `GetSubRace() == 0x20001`,
  `FX_CAN_RESIST_CAN_DISPEL == 1` per `Effect.h:51`, animal-taming DC via `boot.js:3540`),
  `Actor::InitRound` (`:7644–7672` vs `:6814–6850`, `secondround`, the `>>1`, the rats-in-Candlekeep
  floor), `InitStatsOnLoad` (`:7673–7702` vs `:6177–6211`, incl. `AddBonusSpells` which **is**
  supplied — `Actor.js:3087` `addBonusSpells: (actor) => actor.applyBonusSpells()`),
  `Actor::GetArmorSkillPenalty`/`GetArmorWeightClass` (`:2461–2500` vs `:11371–11450`; the 0.06 body
  ratio wave 16 flagged is the legitimate two-overload split, limb-for-limb otherwise),
  `GetMaxEncumbrance` (`:2503–2516` vs `:10368–10379`), `AddExperience` (`:5080–5110` vs
  `:8172–8208`, incl. `Math.trunc` for negative XP and the `xpCap` clamp),
  `IncrementDeathVariable` (`:7584–7600` vs `:5924–5934`), `GetSoundFolder` (`:2614–2625` vs
  `:9217–9239`, `PathDelimiterW`), `GetVerbalConstant` (`:2603–2612`, `Verbal.count` bound).
- `DialogHandler.js` (all 516 lines) vs all 17 `DialogHandler.cpp` definitions: `sectionMap` from
  `JOURNAL_HAS_SECTIONS`; `UpdateJournalForTransition`'s `1|2` section index and `Flags>>16` group;
  `InitDialog`'s three-way `initialState` ladder, `objects.LastTalker` swap, `DF_FREEZE_SCRIPTS`
  on `!(Flags & 7)`; `EndDialog`'s order (TA reset → speaker/target `LeftDialog` → `DialogEnded` →
  `SetControlStatus` → flags → viewport → `EF_PORTRAIT`); `GetDialogOptions`' descending scan,
  `idx++` count, `DialogOption` dictionary write, FINAL break and the **re-evaluated** textless
  Continue condition; `DialogChooseTransition` (`SetInterrupt(FALSE)`, the
  `AREA_OVERRIDE`/`RULES_3ED`/`IMMEDIATE` gate on `BreakInstants`, `ACF_REALLOW_SCRIPTS` on the last
  action, `DF_POSTPONE_SCRIPTS`, `SetCutSceneMode(false)`, the original-target → area → `interdia`
  → PST-item redirect order, `sameRef` before `initDialog`); `DialogChoose`'s three logged bail-outs
  and `SetVar`-style `DLG_SPEAKER`/`DLG_TARGET` = `InParty`.
- `Dialog.js` (all 51 lines): `getState`'s `index >= TopLevelCount` → null, `findFirstState`
  iterating `Order`, `findRandomState`'s `pick..max-1` then `0..pick-1` wrap (identical to
  `(start+i)%count`).
- `Journal.js` (all 146 lines) vs `Game.cpp:1009–1127`: the `-1` delete-all sentinel, the
  same-section no-op, the `Solved && group` path that deletes the group _and still appends_, the
  `CHAPTER` global gated on `NO_NEW_VARIABLES`, `unknown09 = 0`, the first-CRLF cut, the exact
  `[color=bcefbc] … [/color][p][color=ffd4a9] … [/color][/p]` markup, `FT_MISC` gating versus the
  **ungated** sound play at `:1091–1095`.
- `DisplayMessage.js` (all 440 lines) vs `DisplayMessage.cpp:1–402`: `StrRefs.loadTable`'s
  `QueryField(0,1) != QueryDefault()` flag detection and `spec2offset` table, `get`, the
  `DisplayString` three-way routing (label → inventory textarea → markup → `overHead`),
  `GetColorName`/`GetColor`, and **`GetSpeakerColor` in full** (`:151–192`, wave 16's last blind
  spot) — the `0x80,0,0,0xff` seed, the `pal16[4]` copy so the `< 75` brightening never touches the
  cache, the `ST_TRIGGER/ST_PROXIMITY/ST_TRAVEL` arm and the `default` empty name.
- `DLGImporter.js` (all 416 lines): `splitDialogStatements` vs `GetStrings` (both passes, the
  `//`-comment `ignore` flag, the `.,` and `;\r\nSetGlobal` byte-skips, the in-string whitespace
  strip), `getActionLength` vs `GetActionLength` (quote-reset on newline, `)`-depth return), the
  0x34 version quirk, the `FORCE_DIALOGPAUSE` default, the `TEXT`/`JOURNAL` strref invalidation, the
  `TRIGGER`/`ACTION`-gated condition/actions, `GetStateTrigger`'s `-1→0` + zero-length quirk versus
  `GetTransitionTrigger`'s _always-a-Condition_ behaviour, and `Order[TriggerIndex]` zero-filled for
  `StatesCount`.
- `CREImporter.parseCre`'s header vs `CREImporter.cpp:1286–1399`, field by field: reputation/
  hide-in-shadows (byte), the discarded 0x46 word then `AC.SetNatural`, the four signed AC mods, the
  signed THAC0 byte straight into `ToHit.SetBase`, the APR byte read raw in the record and folded at
  import (`×2`, `>10 → −11`, `& 0xff` — `CREImporter.js:231–234` vs `:1302–1305`), 5 signed saves,
  11 signed resistances, 9 skill bytes + signed luck, the **21-byte** proficiency run split correctly
  as 20 proficiencies + `IE_UNDEADLEVEL` (`ie_stats.h:339` = 89, `:360` = 109 = 89+20), the 32-byte
  skip, 100 `StrRefs` (`CRE_STRREF_COUNT = 100`), the level/gender/ability/morale/kit order, the
  kit word swap (`swapKitWords` = `((k&0xffff)<<16)|((k&0xffff0000)>>>16)`), the five scripts in
  `OVERRIDE/CLASS/RACE/GENERAL/DEFAULT` order, the EA/general/race/class/specific/sex byte order,
  the 5-byte SpecialCase skip, global/local id words, the 32-byte script name, and the section table
  - dialog resref. The EE small-portrait rewrite (`slice(0,-1)+"S"`) matches `:870–877`.
- `CharGen.setupThaco` / `setupLore` / `getStartingXP` / `getLevelFromExp` / `resolveClassAbilities`
  vs `LUCommon.py:262–325`, `GUICG2.py`, `GUICommon.py:137–157`; `setupHP`'s roll gate, min-roll
  floor and per-class divisor math match `LUCommon.py:410–452` for the single-class case.
- `DualClass.canDualClass`/`dualClass` vs `DualClass.py:150–238` + `GUICommon.py:545–642`: the
  `dualclas` row/`Sum` scan, the `KitIndex == 0` conjunct on the same-class refusal, the
  `aligns`→`alignmnt` column, the **base**-stat minimums, the `IE_LEVEL == 1` refusal, the MC_WAS
  bit, the combo row from the MULTI mask, the level-swap ladder (incl. the `oldIdx === 1` = the
  `IsDualSwap` branch), `THAC0[NewClassId-1][0]` and the new class's save row at column 0.
  **Note (not a finding):** `LearnPriestSpells` + `SetMemorizableSpellsCount(1, PRIEST, 0)`
  (`DualClass.py:180–182`) is not in the core fold — it lives in the GUI flow
  (`GUIScripts/DualClass.js:827–830`) with a comment explaining why it must follow the switch.
  One home, so rule 25 is satisfied; a core-only caller of `core/DualClass.dualClass` would not get
  the new priest book. Recorded here so wave 18 does not re-file it.
- `LevelUp.canLevelUp` vs `LUCommon.py:80–142`: demo gate, level-drain gate, the IWD2
  `GetNextLevelExp(levelsum, ECL) <= xp` return, the three TNO pools with `tmpNext != 0 or level == 0`,
  the multiclass `xp // Multi[0]` division and the dual branch's `Levels[0]`/`IsDualSwap` swap — and,
  critically, that `IsMultiClassed` returns `(0,…)` for a dual (`GUICommon.py:487–488`), so the port's
  dual-before-multi ordering is upstream's effective order. `prepareLevelUpActor:253`'s
  `hpClasses = … ? [] : classes` is upstream's `if (Levels[0] <= Levels[1]): return` gate at
  `LUCommon.py:353–355`, moved one frame up.
- The `isAnyEE` kit-HP arm (`CharGen.js:912` vs `LUCommon.py:400`) and the kit-row substitution
  (`:915` vs `:372–374`).
- Registry/table equality in scope: `DLG_TR_*` (all 11 values) vs `Dialog.h`; `PCF_NAMES` 51 slots vs
  `post_change_functions` (wave-16 exact match, re-read unchanged); `ISCLASS_NAMES` 13 entries vs
  `Actor.h:181–195`.
- **Doc-claim spot check.** Every `unit-tested (X.test.js)` claim added in the r1856–r1866 sweep was
  resolved: every distinct test-file name the sweep cites (~105, `Actor.js` + the other 21 files)
  exists under `packages/engine/test`, and the four I
  opened (`actor-verify`, `actor-saves`, `actor-constants`, `r1547-actor-gethit-cluster`) do assert
  the named law with the oracle cite in the test title (e.g. "IncrementDeathVariable caps ieVariable
  at 32 chars and logs (Actor.cpp:5924–5934)"). The doc pass is not hollow.

---

## §6 Blind spots and residual risk (ordered for wave 18)

1. **`Actor::PerformAttack` (oracle `:7353–7668`, port `:8010–…`)** — the single biggest unread law
   in the engine. It decides hit/miss, the per-hand to-hit, `ModifyWeaponDamage`'s out-params,
   crit/backstab/sneak gating and the `attackcount`/`attacksperround` bookkeeping whose _setup_
   (`InitRound`) I verified clean. A defect here is P1 by definition.
2. **`GetToHit` / `GetDefense` / `GetCombatDetails` / `GetProficiencyBonus` / `MeleePenalty`
   (`:2353`, `:4699`, `:6562`, `:6939`, `:2425`)** — read only around the `ChurnWindow` of the last
   rounds (`IE_INV_ITEM.MAGICAL` constant swap, `IE_INV_ITEM` import). Their interaction with the
   IWD2 `third` gates is unproven.
3. **`UseItem` / `ChargeItem` / `UseItemPoint` / `TryUsingMagicDevice` / `IsReverseToHit`
   (`:10633`, `:5416`, `:…`) and `LearnSpell` / `Rest` / `RestoreSpellLevel` (`:3444`, `:1546`,
   `:9153`)** — spell memorisation, charge consumption and rest recovery are core gameplay laws with
   zero deep coverage in any wave I can find. `setupSpellSlots` (`CharGen.js:1010–1032`) was verified,
   the consumption side was not.
4. **The ~60 `pcf_*` bodies** — only `pcf_hitpoint`/`pcf_maxhitpoint`/`pcf_minhitpoint` are implied by
   the `Damage`/`CheckOnDeath` reads. `pcf_stat_*`'s rate limits, `pcf_death`, `pcf_level`, the
   `bounce/spell_turning` families and the `pcf_*` re-entrancy rules are unread.
5. **`Movable::DoStep` (oracle 226 lines)** — still landmark-only across three waves. The sub-pixel
   `stepFraction` fold, the `collisionLookaheadRadius` clamp and the `PathFinderScheduler`
   take/abandon ladder need a limb-for-limb read.
6. **`OverHeadMsg::Draw` (`OverHeadText.cpp:131–197`)** — I verified `setText`/`display`/`draw`'s queue
   discipline and the `(delay-time)/10` fade formula's inputs, but not the 4-line `region`/viewport
   math or the `RULES_3ED || HAS_EE_EFFECTS` background block against the port's `OverHeadMsg.draw`.
7. **CREImporter beyond V1.0** — the write path (`exportCreature`/`putActor`/`putCharacter`,
   `serializeCre`), the `GetStoredFileSize`/`WriteChrHeader` twins and the V1.2/V2.2/V9.0 record
   layouts. The V1.0-only decoder is the recorded S4-03 narrowing (accepted, not a finding), but the
   _writer_ claims to emit what it reads and was not audited.
8. **`LevelUp.reactivateBaseClass` / `levelUpActor` bodies (`:341–478`)** — the `learnPriestSpells`
   seam is optional-with-a-log (`:447–456`), which is the lesson-46 shape; I did not establish
   whether `boot.js`/`GUIScripts` actually supplies it on the reactivation path.
9. **`CFGCache.difficultyDamageMod`/`difficultySaveMod`/`difficultyLuckMod` are snapshots** in the
   `svc()` literal (`Actor.js:3035–3037`) while `gameDifficulty` and the five audio options are live
   getters. Correct **iff** every actor's `svc()` is built after `updateActorConfig`
   (`boot.js:7644`). That ordering is unproven here; if an actor is constructed earlier, its damage
   and save difficulty mods are permanently 0. Cheap to prove with one boot-order test, cheap to make
   moot with three getters.
10. **`InfoPoint`/`Door`/`Container`/`Highlightable`/`Movable`** were reviewed as diffs, not re-derived
    from the oracle (wave 13/16 deep). Their churn since r1764 is small and looked benign, but "looked
    benign" is not a read.
