# S3 — Scriptable entities, dialog/journal/display, chargen & progression (wave 16)

Date: 2026-12-06 · Branch `truthfulness-sweep` · Tree `6c98bad5` (r1763) · Auditor: slice S3
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only). All oracle cites below are relative to
that `gemrb/` directory; all port cites are relative to `packages/engine/src/`.

**Scope owned by this slice** (nothing else was audited):

| #   | Engine file                          | Oracle twin(s)                                                                       |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------ |
| 1   | `core/Scriptable/Actor.js`           | `core/Scriptable/Actor.cpp`, `core/Scriptable/Actor.h`                               |
| 2   | `core/Scriptable/Scriptable.js`      | `core/Scriptable/Scriptable.cpp`, `.h`                                               |
| 3   | `core/Scriptable/Movable.js`         | `core/Scriptable/Movable.cpp`, `.h`                                                  |
| 4   | `core/Scriptable/Door.js`            | `core/Scriptable/Door.cpp`, `.h`                                                     |
| 5   | `core/Scriptable/Container.js`       | `core/Scriptable/Container.cpp`, `.h`                                                |
| 6   | `core/Scriptable/InfoPoint.js`       | `core/Scriptable/InfoPoint.cpp`, `.h`                                                |
| 7   | `core/Scriptable/Highlightable.js`   | `core/Scriptable/Highlightable.cpp`, `.h`                                            |
| 8   | `core/Scriptable/Selectable.js`      | `core/Scriptable/Selectable.cpp`, `.h`                                               |
| 9   | `core/Scriptable/OverHeadText.js`    | `core/Scriptable/OverHeadText.cpp`, `.h`                                             |
| 10  | `core/Scriptable/CombatInfo.js`      | `core/Scriptable/CombatInfo.cpp`, `.h`                                               |
| 11  | `core/Scriptable/PCStatStruct.js`    | `core/Scriptable/PCStatStruct.cpp`, `.h`                                             |
| 12  | `core/Scriptable/TileObject.js`      | `core/Scriptable/TileObject.cpp`, `.h`                                               |
| 13  | `core/Dialog.js`                     | `core/Dialog.cpp`, `core/Dialog.h`                                                   |
| 14  | `core/DialogHandler.js`              | `core/DialogHandler.cpp`, `.h`                                                       |
| 15  | `core/DialogMgr.js`                  | `core/DialogMgr.h`                                                                   |
| 16  | `core/DisplayMessage.js`             | `core/DisplayMessage.cpp`, `.h`                                                      |
| 17  | `core/Journal.js`                    | **no `Journal.cpp`** — fold of `core/Game.cpp:1009–1127`                             |
| 18  | `core/CharGen.js`                    | **no `CharGen.cpp`** — fold of `GUIScripts/{bg2/CharGen*,CharGenCommon,LUCommon}.py` |
| 19  | `core/LevelUp.js`                    | **no `LevelUp.cpp`** — fold of `GUIScripts/{LevelUp,LUCommon}.py`                    |
| 20  | `core/DualClass.js`                  | **no `DualClass.cpp`** — fold of `GUIScripts/DualClass.py`                           |
| 21  | `plugins/DLGImporter/DLGImporter.js` | `plugins/DLGImporter/DLGImporter.cpp`, `.h`                                          |
| 22  | `plugins/CREImporter/CREImporter.js` | `plugins/CREImporter/CREImporter.cpp`, `.h`                                          |

Verification-only. The only file written is this report. No engine/test/docs/host file was edited, no
patch was written, no test/soak/serial-gate script was run. _Note for the coordinator:_ the working
tree was clean when this session started and five files **outside this slice**
(`docs/engine/found-issues-archive.md`, `GUIScripts/GUIOPTControls.js`, `GUIScripts/GUIOPTExtra.js`,
`plugins/GUIScript/GUIScript.js`, `test/r1460-guioptextra.test.js`) show uncommitted modifications
by the end of it; this auditor did not touch them (slice S3 owns none of those files) and they were
not read for this report.
Cheap read-only commands used:
`scripts/port-methods.mjs --audit`, `scripts/check-oracle-cites.mjs` (17 555 cites, no stale ranges),
`grep`/`wc`/`git diff`, and four throw-away analysis scripts kept **outside** the repo (`/tmp/w16s3/`):
method/body census, `Class::method` ↔ JS-member ratio census, branch-deficit census, and a
`this.X(` dead-call sweep.

---

## §1 Verdict

The slice is a **faithful port with no missed file and no missed method**, and the two prior waves'
fixes in it hold up. All 22 files have same-named oracle twins except the three progression modules,
which are documented folds of `GUIScripts/*.py` (there is no `core/CharGen.cpp`, `core/LevelUp.cpp`
or `core/DualClass.cpp` in the snapshot — verified with `find`), and `Journal.js`, a documented fold
of `Game.cpp:1009–1127`. Method coverage is exact: **290/290** `Actor::` definitions map, as do
`Scriptable` 65, `Movable` 28, `Door` 23, `Container` 13, `InfoPoint` 12, `Highlightable` 12,
`Selectable` 9, `OverHeadText` 6, `TileObject` 3, `CombatInfo` 23, `PCStatStruct` 10, `DialogHandler`
14, `DisplayMessage` 21, `Dialog` 3, `DLGImporter` 9 and `CREImporter` 45 — the only "missing" names
are C++ constructors/destructors (JS `constructor`) and `ArmorClass::SetBonus`/`ToHitStats::SetBonus`,
which live as the shared `#setBonusInternal` helper (verified below).

The dominant failure class here is **not** a missing method but the **services-bag seam**: five
`CFGCache` option values and two actor-services functions are _read_ through `svc()` /
`services` and _supplied by nothing_, so the sound/feedback laws they gate are dead or wrong
(`W16-S3-01`, `W16-S3-02`). This is the wave-15/lesson-46 family and it is invisible to the gates:
optional calls and `?? 0` defaults make the branch unreachable without a log.

The one remaining progression defect is in the _second_ HP implementation (`core/CharGen.js`), which
disagrees with both its cited oracle and the other copy in `GUIScripts/LUCommon.js`
(`W16-S3-03`/`-04`). Residual risk is concentrated where prior waves left it: ~250 `Actor.js`
methods are still only census-checked (this wave added ~30) and `Movable::DoStep`'s 226 lines were
landmark-checked, not limb-for-limb (§6). Nothing here is a boot or save blocker: **0 P0, 0 P1.**

---

## §2 Coverage

Depth vocabulary: `deep` = read against the oracle branch by branch this wave; `medium` = key
limbs compared, rest triaged; `mechanical` = census only (method names, cites, ratios, branch
counts) — **not** declared clean. Prior-wave depth is quoted where it carries the file.

| #   | Engine file (LOC)         | Oracle (LOC)                                                              | Method census                                                                                                               | Depth this wave                                                                                                                                              | Result                                                                                                                              |
| --- | ------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `Actor.js` (11 303)       | `Actor.cpp` 11 904 + `.h` 1 115                                           | 290 defs / 351 class members, **0 missing**; ratio + branch-deficit census over all 290; `this.X(…)` dead-call sweep 0 hits | **medium**: 30 methods deep-read this wave (§5), rest triaged                                                                                                | 2 findings (`-01`, `-02`), 1 stale-claim (`-05`), 1 dropped log (`-06`)                                                             |
| 2   | `Scriptable.js` (1 897)   | `Scriptable.cpp` 1 687 + `.h` 420                                         | 65 defs, **0 missing** (`~Scriptable` → JS GC)                                                                              | **deep** on `tickScripting` + `#isScriptRegionExplored`; branch triage of all 65                                                                             | clean (§5)                                                                                                                          |
| 3   | `Movable.js` (832)        | `Movable.cpp` 993 + `.h` 202                                              | 28 defs, **0 missing**                                                                                                      | **medium**: `doStep` landmark-verified (bump, advance-past, step fraction, modal check, blocker, searchmap paint)                                            | no finding; limb-for-limb read is a blind spot (§6)                                                                                 |
| 4   | `Door.js` (469)           | `Door.cpp` 388 + `.h` 120                                                 | 23 defs, **0 missing**                                                                                                      | **medium**: `setDoorOpen` triaged (if-2 gap = folding), rest census                                                                                          | clean (wave 13 deep)                                                                                                                |
| 5   | `Container.js` (211)      | `Container.cpp` 180 + `.h` 65                                             | 13 defs, **0 missing**                                                                                                      | **medium**: `dump`/`tryUnlock` triaged                                                                                                                       | clean                                                                                                                               |
| 6   | `InfoPoint.js` (266)      | `InfoPoint.cpp` 260 + `.h` 49                                             | 12 defs, **0 missing**                                                                                                      | **deep**: `entered` (9-branch), `getUsePoint`, `MAX_OPERATING_DISTANCE` provenance                                                                           | clean (§5)                                                                                                                          |
| 7   | `Highlightable.js` (442)  | `Highlightable.cpp` 319 + `.h` 63                                         | 12 defs, **0 missing**                                                                                                      | **deep**: `visibleTrap`, `triggerTrap`, `isOver`                                                                                                             | clean (§5)                                                                                                                          |
| 8   | `Selectable.js` (125)     | `Selectable.cpp` 118 + `.h` 44                                            | 9 defs, **0 missing**                                                                                                       | **mechanical**                                                                                                                                               | no finding (wave 13 deep)                                                                                                           |
| 9   | `OverHeadText.js` (269)   | `OverHeadText.cpp` 199 + `.h` 49                                          | 6 defs, **0 missing**                                                                                                       | **mechanical** + cite re-check of the r1750s fixes                                                                                                           | clean (§5)                                                                                                                          |
| 10  | `CombatInfo.js` (379)     | `CombatInfo.cpp` 325 + `.h` 120                                           | 23 defs, **0 missing** (`SetBonus` = `#setBonusInternal`; both `dump`s ported)                                              | **mechanical**                                                                                                                                               | no finding (wave 13 deep; S3-11 fixed)                                                                                              |
| 11  | `PCStatStruct.js` (391)   | `PCStatStruct.cpp` 274 + `.h` 167                                         | 10 defs, **0 missing**                                                                                                      | **mechanical** + all 10 re-anchored cites re-derived against the oracle                                                                                      | clean (§5)                                                                                                                          |
| 12  | `TileObject.js` (42)      | `TileObject.cpp` 37 + `.h` 37                                             | 3 defs, **0 missing**                                                                                                       | **mechanical**                                                                                                                                               | clean (wave 13 deep)                                                                                                                |
| 13  | `Dialog.js` (51)          | `Dialog.cpp` 55 + `.h` 70                                                 | 3 defs, **0 missing**                                                                                                       | **deep** (whole file)                                                                                                                                        | clean (§5)                                                                                                                          |
| 14  | `DialogHandler.js` (516)  | `DialogHandler.cpp` 519 + `.h` 61                                         | 14 defs, **0 missing** (4 renamed `#private`)                                                                               | **deep**: `initDialog`, `dialogChoose`, `#chooseTransition`, `#presentOptions`, `endDialog`, `#updateJournal`, `#redirectTarget`, `setSpeaker`/`setTarget`   | clean (§5)                                                                                                                          |
| 15  | `DialogMgr.js` (31)       | `DialogMgr.h` 22                                                          | 2 defs, **0 missing**                                                                                                       | **deep** (whole file)                                                                                                                                        | clean                                                                                                                               |
| 16  | `DisplayMessage.js` (434) | `DisplayMessage.cpp` 402 + `.h` 141                                       | 21 defs, **0 missing**                                                                                                      | **deep** for the `getColor`/`displayString*`/`displayStringName`/`displayConstantString*` chain; `getSpeakerColor` 143–184 still unread (wave-13 blind spot) | S3-01 fix holds (§5); no new finding                                                                                                |
| 17  | `Journal.js` (146)        | fold `Game.cpp:1009–1127`                                                 | 7 methods vs 6 upstream functions                                                                                           | **deep** (whole file)                                                                                                                                        | clean (§5); S3-10/S3-16 fixed                                                                                                       |
| 18  | `CharGen.js` (1 022)      | fold of `GUIScripts/bg2/CharGen*.py` + `CharGenCommon.py` + `LUCommon.py` | fold, `initActorTables` = `Actor::InitActorTables`                                                                          | **medium**: `setupHP` deep vs `LUCommon.py:366–455`; `initActorTables`/`getLevelFromExp`/`setupThaco`/`setupLore` mechanical                                 | 2 findings (`-03`, `-04`)                                                                                                           |
| 19  | `LevelUp.js` (477)        | fold `GUIScripts/LevelUp.py` + `LUCommon.py`                              | fold                                                                                                                        | **mechanical** (cites + call graph: reaches `core/CharGen.setupHP` at `:256`)                                                                                | no finding; law unread (§6)                                                                                                         |
| 20  | `DualClass.js` (215)      | fold `GUIScripts/DualClass.py`                                            | fold                                                                                                                        | **mechanical**                                                                                                                                               | no finding (wave 14 S4 verified the cites)                                                                                          |
| 21  | `DLGImporter.js` (416)    | `DLGImporter.cpp` 362 + `.h` 46                                           | 9 upstream defs → 6 JS functions + 2 inline (`GetTransition`/`GetAction` folded)                                            | **deep**: `parseDlg` (all four tables + `Order`), `importDialog`, flag constants, `readTriggerText`/`readTextTable`                                          | clean (§5)                                                                                                                          |
| 22  | `CREImporter.js` (1 374)  | `CREImporter.cpp` 2 793 + `.h` 103                                        | 45 upstream methods → 8 JS functions (`parseCre`, `importCreature`, `exportCreature`, `putActor`, …)                        | **medium**: version gate + the 0x00–0x2C8 header block + `sectionCount`/`sectionSize`                                                                        | no new finding: the V1.0-only decoder is the recorded S4-03 narrowing (§5); write path and per-version layouts are blind spots (§6) |

**Census totals for the slice:** 18 same-named oracle module pairs (`.cpp`+`.h` → one JS module);
1 fold with a documented non-`.cpp` oracle (`Journal` → `Game.cpp`); 3 folds with **no oracle module
in the snapshot** (`CharGen`, `LevelUp`, `DualClass` → `GUIScripts/*.py`, verified with
`find _blobs_/gemrb-master/gemrb -iname "*chargen*" -o -iname "*levelup*" -o -iname "*dualclass*"`,
which returns only `GUIScripts/` hits); 0 engine-only invented modules; **0 missing method names**;
0 invented method names beyond documented helpers and `#private` renames.

---

## §3 Findings

| #         | Sev | Kind                   | Port (file:line)                                                                                                                                                | Oracle cite                                                                                                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                         | Conf.    |
| --------- | --- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| W16-S3-01 | P2  | DEAD                   | `core/Scriptable/Actor.js:5700`, `:8262`, `:8500`, `:8630`, `:10192`, `:10608` (readers) vs `:153–158` (`CFGCache` fields) and the `svc()` literal `:2955–3132` | `Actor.cpp:1572,1577,1578,1584,1585` (writes) → `:3749`, `:3796`, `:3817`, `:7966`, `:9914`, `:11806` (reads) | Five `CFGCache` options are read through the actor's services bag, which never exposes any of them; every reader falls back to `undefined`. `PlayWarCry` returns immediately (no war cries at all), `CommandActor`/`PlaySelectionSound` lose their frequency gating (command sounds every order, selection sounds every click), `footstepSnds` kills both the off-party early-out and the walk-sound trigger, `critHitShake` never shakes | `grep -n "commandSndFreq\|footstepSnds\|critHitShake\|warCries\|selectionSndFreq" core/Scriptable/*.js` → only `Actor.js:153–158` (declarations), `:262–273` (writes), the six readers. Neither the `svc()` literal (`:2955–3132`, which does export `gameDifficulty`, `difficultyDamageMod`, …) nor `boot.js`'s `actorServices` (`:3039`, `Object.assign` at `:3773`) names them                                                | high     |
| W16-S3-02 | P2  | DEAD                   | `core/Scriptable/Actor.js:8362` (`getListenerPosition`), `:8369` (`withinAudibleRange`)                                                                         | `Actor.cpp:3901` (`audio->GetListenerPosition()`), `:3904` (`WithinAudibleRange(this, listener)`)             | Both actor-services functions are unsupplied, so the existence-sound arm is unreachable: non-party NPC ambience never plays, and the timer is simply re-armed every pass                                                                                                                                                                                                                                                                  | `grep -rn "withinAudibleRange" packages/engine/src` → only `core/Core.js:171` (+ `Map.js:3222` importing it directly) and the optional-call site; `grep -n "getListenerPosition" boot.js` → nothing. The `?.`and `?? {x:0,y:0}` default hide it (lesson 46)                                                                                                                                                                      | high     |
| W16-S3-03 | P3  | PARITY                 | `core/CharGen.js:868`                                                                                                                                           | `GUIScripts/LUCommon.py:378` (cited by the port at `CharGen.js:387`/`:410–425`)                               | The engine-side HP law reads `hpconbon` **row `String(CON)` by name**; its cited oracle reads **row `CON-1`, column 2**. The tree's other copy (`GUIScripts/LUCommon.js:250`) uses `CON-1`. So the two HP implementations disagree and this one diverges from the law it cites. Bites only when the roll branch is live (difficulty ≥ 3 with "Maximum HP" off)                                                                            | `queryField` resolves a string row via `getRowIndex` (`core/Table.js:54–57`); oracle `MinRoll = ConBonTable.GetValue(GemRB.GetPlayerStat(pc, IE_CON)-1, 2)`. Note the _other_ consumer of the same table upstream (`Interface.cpp:4010`, `conmod[column*26+value]`) indexes by `CON`, which is why the port's `getConHealAmount` (`Actor.js:1517–1528`) correctly uses `CON` — the divergence is specific to the min-roll lookup | med-high |
| W16-S3-04 | P3  | DEVIATION-UNDOCUMENTED | `core/CharGen.js:900–906`                                                                                                                                       | `GUIScripts/LUCommon.py:435–436`                                                                              | `setupHP` drops the `not (GameCheck.IsBG1() and LowLevel == 0)` gate from the roll condition. The file header lists its deviations and does not mention this one; `opts.isBG1` does not exist, so a future BG1 target silently rolls HP where upstream forces maximum. Latent today (BG1 is not a supported game type: no `bg1`/`bg1ee` in `boot.js`/`GameData.js`)                                                                       | port: `if (difficulty >= 3 && !maximumHP && minRoll < sides)`; the sibling `GUIScripts/LUCommon.js:298–303` does carry `!(isBG1(svc) && lowLevel === 0)`                                                                                                                                                                                                                                                                         | high     |
| W16-S3-05 | P3  | STALE                  | `core/Scriptable/Actor.js:10158–10167`                                                                                                                          | `Actor.cpp:11572–11578` (the `SetStance(IE_ANI_AWAKE)` fallback it replaces)                                  | The comment asserts "Deviation documented in decisions.md"; no such record exists — `grep -rn "fallbackStanceTicks\|stance" docs/engine/decisions.md` finds no entry. A documented deviation claim with no document is the wave-13 `STALE` family                                                                                                                                                                                         | `grep -rn "fallbackStanceTicks" docs/` → nothing (only the five code hits)                                                                                                                                                                                                                                                                                                                                                       | high     |
| W16-S3-06 | P3  | SILENT-FAILURE         | `core/Scriptable/Actor.js:3565–3572`                                                                                                                            | `Actor.cpp:5480–5486`, `:5494–5499`                                                                           | `resurrect` drops both `Log(ERROR, …)` arms for a script name too long for `_DEAD`/`GetDeathVarFormat()`. Upstream refuses to format (leaving an empty key) _and_ logs; the port always builds `name_DEAD`, so on a 30+ char script name it writes a different kaputz/locals key with no trace (rule 12)                                                                                                                                  | port has `const deathVar = \`${name}_DEAD\``with no length check; oracle guards with`if (!DeathVar.Format(...)) { Log(ERROR, …); }`                                                                                                                                                                                                                                                                                              | high     |

Counts: **0 P0 · 0 P1 · 2 P2 · 4 P3 = 6**. By kind: `DEAD` 2, `PARITY` 1,
`DEVIATION-UNDOCUMENTED` 1, `STALE` 1, `SILENT-FAILURE` 1.

---

## §4 Detail (P2; the P3 rows carry their evidence in §3)

### W16-S3-01 · Five `CFGCache` options are read through a bag that never carries them

`UpdateActorConfig` faithfully fills the static cache from the GUI dictionary — `Actor.cpp:1572`
(`Critical Hit Screen Shake`), `:1577` (`Selection Sounds Frequency`), `:1578`
(`Command Sounds Frequency`), `:1584` (`Footsteps`), `:1585` (`Attack Sounds`) — and the port does
the same (`Actor.js:262–273`, with the same `FT_SELECTION`/`FT_ACTIONS` zeroing at `:269–270`).
Upstream then reads the statics **directly**. The port instead reads them off the actor's services
bag:

```js
// Actor.js:5700 (CommandActor)
const freq = (this.svc().commandSndFreq ?? 0) + (this.svc().pstflags ? 1 : 0);
// :8500 (PlaySelectionSound)
let frequency = (this.svc().selectionSndFreq ?? 0) + (this.svc().pstflags ? 1 : 0);
// :8630 (PlayWarCry)
if (!this.svc().warCries) return;
// :8262 / :10192 (PlayWalkSound / UpdateActorState)
if (!this.svc().footstepSnds && !this.InParty) return; // :8262
if (this.svc().footstepSnds && this.getStance?.() === IE_ANI.WALK) this.playWalkSound(); // :10192
// :10608 (attack projectile)
if (flags & UI_CRITICAL && this.svc().critHitShake && pm) this.attackProjectile.Shake = 10;
```

The `svc()` literal (`Actor.js:2955–3132`) re-exports `gameDifficulty` and the three
`difficulty*` values from `CFGCache` precisely so this pattern works; these five are not there, and
`boot.js`'s `actorServices` (`:3039`) does not supply them either. Consequences, in order of
audibility:

- **War cries are dead.** `!undefined` is `true`, so `playWarCry` returns before its first statement
  (`:8630`), where upstream plays `Verbal::BattleCry` when `CFGCache.warCries` is set — the shipped
  default is `Attack Sounds=1` (`unhardcoded/shared/defaults.ini:35`).
- **Command sounds play on every order** instead of the first (`Actor.cpp:3817`'s
  `case 2:` → `playedCommandSound` gate is skipped because frequency is 0 → `default:`),
  contrasting the shipped `Command Sounds Frequency = 2`.
- **Selection sounds are ungated** — upstream's `case 2:` is a 20 % gate (`Actor.cpp:3749–3755`);
  the port's frequency 0 lands on `default:` and always plays. Shipped default is 2.
- **Footsteps**: `:8262` makes non-party actors skip `playWalkSound` where upstream plays them
  (`Actor.cpp:11806`), and `:10192` never plays the party's walk sound at all
  (`Actor.cpp:7966`).
- **Critical-hit screen shake** never sets `attackProjectile.Shake` (`Actor.cpp:9914`).

Fix shape: re-export the five from the `svc()` literal as live getters (like `gameDifficulty`) —
`get warCries() { return CFGCache.warCries; }` — or read `CFGCache.*` at the six sites as the rest
of the file already does for `boredTimeout`, `checkAbilities` and `qSlotTranslation`
(`Actor.js:2118`, `:10086`, `:6251`). Either way it needs a pin per option, since every one of them
is currently green in both behaviours.

### W16-S3-02 · `PlayExistenceSounds`' range gate is an unsupplied optional call

```js
// Actor.js:8362
const listener = this.services.getListenerPosition?.() ?? { x: 0, y: 0 };
...
// :8369
if (this.Timers.nextComment && !this.immobile() && this.services.withinAudibleRange?.(this, listener)) {
```

`core/Core.js:171` implements `withinAudibleRange(actor, dest, core)` and `Map.js:3222` imports it
directly, but the actor services object (`boot.js:3039`) carries neither it nor a listener
provider, so `this.services.withinAudibleRange?.(…)` is `undefined` and the whole arm — the verbal
constant, the `getStringBlock` sound check, the spatial `playSound` — is skipped. The `?? {x:0,y:0}`
default would also have pointed the range test at the area origin, so wiring only
`getListenerPosition` would not be enough.

Upstream has no fallback: `Actor.cpp:3901` reads the audio driver's listener and `:3904` gates on
`WithinAudibleRange(this, listener)`. This is the lesson-46 shape exactly (a misspelt or unsupplied
name behind `?.`), and nothing logs it.

Fix shape: pass both in `actorServices` (`withinAudibleRange` from `core/Core.js`, and a
`getListenerPosition` that returns the audio driver's, as `AmbientMgr` does at
`core/Audio/AmbientMgr.js:344`), and add the `typeof === "function"` miss log the effect queue uses
(`EffectQueue.js:728–733`) so the next dropped seam is visible.

### Ordering note for the coordinator (not a finding)

`W16-S3-03` and `W16-S3-04` are the same function but different laws, and fixing one without the
other leaves the two HP implementations divergent: `GUIScripts/LUCommon.js:209` and
`core/CharGen.js:846` both implement `SetupHP`, with different `minRoll` rows and a different roll
gate. Whichever copy is kept, the other should become a delegating wrapper — that also removes the
divergence risk the lesson-25 rule (one JS home per upstream helper) exists for.

---

## §5 Verified clean (wave 17 need not re-read these)

**Prior-wave fixes re-verified as holding in this tree**

- `S3-01` (P0) — `displayStringRef` now resolves a numeric `GUIColors` through `getColor` before
  delegating (`DisplayMessage.js:317–321`), matching `DisplayMessage.cpp:194–199`. No
  `color.packed()` on a number remains; `displayStringName`'s twin guard is at `:296–297`.
- `S3-02` — `setMap`'s first-area block: `applyFeats()`/`applyExtraSettings()` are present (see
  `Actor.js:3284–3320`) and the false `this.third` comment is gone.
- `S3-04` — the duplicated `forceScriptCheck` doc comment is gone; one cite remains
  (`Actor.js:1477`, `Actor.cpp:8390–8400`, correct).
- `S3-05`/`S3-06`/`S3-07` — `DisplayMessage.cpp` cites re-anchored (`getColorName` → `:248–255`,
  `getColor` → `:257–260`, `displayMarkupString` → `:139–144`), `OverHeadText.js:235`/`:240` now
  cite `:89–92`/`:94–101`, and `Scriptable.js:642` cites `LeftDialog` at `Scriptable.cpp:577–580`
  — all four oracle lines say what the comments claim.
- `S3-09`/`S3-10` — `Journal.js` has a header ("Upstream: core/Game.cpp", "Readiness: 81 %
  (partial)") and a ledger row, so the fold is recorded.
- `S3-11` — both `dump()`s are ported (`CombatInfo.js:210`, `:346`) against
  `CombatInfo.cpp:172–182`, `:312–322`.
- `S3-12` — `PCStatStruct.initQuickSlot`'s unknown arm logs
  (`PCStatStruct.js:248–249`, `PCStatStruct.cpp:125–126`). `S3-13` **confirmed correctly
  disproven**: the archived verdict holds because `error()` is a FATAL log _plus_ a throw
  (`core/Logging/Logging.js:206–209`), so `getSlotAndIndex`'s trailing
  `return { slot: QuickItemSlots[idx] }` is unreachable on the invalid-slot arm.
- `S3-16` — `addJournalEntry(strRef, section, group, feedback)` is four parameters again
  (`Journal.js:72–73`) and the doc comment says the chapter is always `CHAPTER`
  (`Game.cpp:1042–1045,1057–1060`).
- `S4-03` — the CRE V1.0-only decoder is a _stated_ narrowing: the module comment block
  (`CREImporter.js:12–21`) names all five upstream signatures (`CREImporter.cpp:452–471`) and
  `parseCre` logs the version it wants before throwing (`:1021–1044`). Recorded as a truthful
  narrowing; **not** re-reported.
- Wave-14/15 `Actor.js` fix hunks (`git diff 7abb769a..HEAD`): `applyAvatarTables`/`avBase`/
  `avStance`/`avPrefix` match `Actor.cpp:2247–2270` limb for limb (including `poi[0] != '*'` →
  `avStance = -1` and the `avpCount > 0 && avpCount < 8` guard); `getSkillStat` reads the module
  table; the six `getFeat` → `hasFeat` swaps match `Actor.cpp:2386`, `:4186`, `:4218`, `:7128`,
  `:7177`, `:10377`; `hasPlayerClass`'s default is the actor's own law (`Actor.cpp:2808–2810`);
  `pcf_stat` asks `fxqueue.hasEffectWithParam` (`EffectQueue.js:487`); the PST armour-pool limb
  (`Actor.js:4013–4030`) matches `Actor.cpp:7743–7751` **including** the fact that
  `DecreaseParam3OfEffect` takes its amount _by value_ upstream (`EffectQueue.cpp:1852–1853`) and
  therefore leaves `damage` untouched — the port's `return { damage, resisted }` is faithful, not a
  dropped write-back. `PCStatStruct`'s ten re-anchored cites all now bracket the real definitions
  (`PCStatStruct.cpp:33,41,131,172,192,225,238,250,264`).

**Files read whole or effectively whole (audited clean this wave)**

- `Dialog.js` (all 51 lines) vs `Dialog.cpp` — `getState`, `findFirstState` (iterates `Order`, not
  file order, `Dialog.cpp:24–33`), `findRandomState`'s wrap-around, and `TopLevelCount` all match.
- `DialogMgr.js` (all 31 lines) vs `DialogMgr.h` — both pure virtuals throw, as the loader pattern
  requires.
- `Journal.js` (all 146 lines) vs `Game.cpp:1009–1127` — the delete-all sentinel
  (`strRef == ieStrRef(-1)`), the "same section ⇒ no-op" early-out, the `Solved && group` delete
  path that _still appends_ in upstream, the chapter byte, `unknown09`, CRLF cut and the
  `[color=bcefbc] … [/color][p][color=ffd4a9] … [/color][/p]` markup all match; `#notify` mirrors
  `HasFeedback(FT_MISC)` → `ONSCREEN_TEXT ? SetDisplayText(120) : DisplayMarkupString` → sound.
- `DialogHandler.js` vs `DialogHandler.cpp` — `initDialog`'s three-way `initialState` ladder is
  structurally identical to `:85–99` (verified case by case for `initialState == -1`,
  `originalTargetID == targetID`, `originalTargetID != targetID`); the `DF_FREEZE_SCRIPTS` rule
  `!(dlg->Flags & 7)` matches `:118–124`; `#presentOptions` matches `GetDialogOptions`
  (`:195–228`) including the `DialogOption` dictionary set, the `FINAL`/`OPENENDWINDOW` break and
  the _re-check_ of a textless continue condition; `#chooseTransition` matches `:259–367`
  (`SetInterrupt(FALSE)`, the `AREA_OVERRIDE`/`RULES_3ED`/`IE_DLG_IMMEDIATE` gate on
  `BreakInstants()`, `ACF_REALLOW_SCRIPTS` on the last action, `DF_POSTPONE_SCRIPTS`, the
  `SetCutSceneMode(false)`, the same-ref early return, the original-target → area → `interdia`
  banter → PST item redirect order, and the ResRef comparison); `#updateJournal` matches
  `:35–49` (`1<<0` unsolved / `1<<1` solved into `sectionMap`, group byte from `Flags >> 16`);
  `SetVar`'s `DLG_SPEAKER`/`DLG_TARGET` = `InParty` matches `:488–517`.
- `DLGImporter.js` `parseDlg`+`importDialog` vs `DLGImporter.cpp` — 8-byte signature
  case-insensitive, `StatesOffset === 0x34` ⇒ v104 (`:22–33`), the `Flags` default
  `!HasFeature(FORCE_DIALOGPAUSE)` for v100 (`:42–46`), 16-byte state / 32-byte transition / 8-byte
  text-table records, the `IE_DLG_TR_TEXT`/`JOURNAL` strref invalidation (`:93–104`), the
  `condition`/`actions` presence gated on `TRIGGER`/`ACTION` (`:118–127`), `GetStateTrigger`'s
  `(signed)-1 → 0` plus the `Length == 0 ⇒ nullptr` quirk (`:146–169`), the `Order[TriggerIndex]`
  fill guarded by `TriggerIndex < StatesCount` (`:81–83`), and all eleven `IE_DLG_*` flag values
  (`Dialog.h:17–27`) including `UNSOLVED 0x40`, `ADDJOURNAL 0x80`, `SOLVED 0x100`,
  `IMMEDIATE 0x200`, `QUEST_GROUP 0x4000`.
- `InfoPoint.js:entered` vs `InfoPoint.cpp:151–211` — travel-BBox leniency, the three distance
  gates with `MAX_OPERATING_DISTANCE` (`GameScript.cpp:53` = 40, `:1744` = 120), `IF_INTRAP`, the
  disarming exemption, the `(Flags & TRAP_NPC) ^ IsInExtendedParty()` XOR, `LastMarked` and the
  `triggerTrap` order all match.
- `Highlightable.js` `visibleTrap`/`triggerTrap`/`isOver` vs `Highlightable.cpp:248–256`,
  `:53–79`, `:18–24` — including the `muck` and `RULES_3ED` exemptions and the two trailing trigger
  pushes.
- `Scriptable.js:tickScripting` + `#isScriptRegionExplored` vs `Scriptable.cpp:187–274` — the
  `Ticks % 16` stagger with the `ST_AREA && Ticks > 1` exemption, the four-corner explored probe
  (same corner order as `:224–236`), the `START_ACTIVE` off-screen neutral skip, the charmed
  `IdleTicks < 5` rule, `TriggerCountdown = 5`/decrement and `ExecuteScript(MAX_SCRIPTS)`.
- `Actor.js` head: the PCF registry is an **exact** 51-slot match — `PCF_NAMES`
  (`Actor.js:966–1018`) equals the non-`nullptr` entries of `post_change_functions`
  (`Actor.cpp:1525–1558`) index for index, and every slot resolves to a function
  (`registerDefaultPCFs` explicit 12 + `PCF_FUNCTIONS` 21 + `levelChangePCFs` 11 filtered by
  `<= IE_LEVELSORCERER` = 34/68/69/240…247).
- 30 `Actor.js` methods read against the oracle this wave and found faithful (with cites):
  `applyEffectCopy` (`:2079` / `:11622–11636`), `addEffects` (`:4980` / `:2702–2718`),
  `cureInvisibility` (`:2016` / `:10922–10948`), `cureSanctuary` (`:2045` / `:10951–10958`),
  `checkSilenced` (`:2129` / `:4215–4221`), `concentrationCheck` head (`:2142` / `:11582`),
  `validTarget` (`:4451` / `:6245–6327`, including the `anims->GetCircleSize()` bats/birds guard
  through the live `svc().circleSize` getter at `:3046`), `immobile` (`:1739` / `:6662–6679`),
  `persistent` (`:1600` / `:6332–6337`), `cannotPassEntrance` (`:1672` / `:10823–10838`),
  `useExit` (`:1680` / `:10840–10859`), `interact` (`:7606` / `:3514–3551`),
  `handleInteractV1` (`:7368` / `:3703–3708`), `getDialog` (`:4856` / `:6487–6504`; the busy
  callback is wired at `GameScript/GSUtils.js:2393`), `dialogInterrupt` (`:4867` / `:4100–4114`),
  `schedule` (`:1470` / `:8266–8274`), `idleActions` (`:7451` / `:3842–3879`),
  `checkPuppet` (`:5515` / `:2638–2667`), `unusable` (`:10069` / `:10265–10327`),
  `requiresUMD` (`:8993` / `:9405–9439`), `resurrect` (`:3546` / `:5455–5508`, incl. the kept
  `InternalFlags &= IF_FROMGAME` quirk), `getSoundFolder` (`:2580` / `:9217–9239`),
  `modalSpellSkillCheck` (`:7769` / `:11009–11034`), `updateVvcCells` (`:10293` /
  `:8568–8596`), `updateDrawingState` (`:10327` / `:8568–8604`), `advanceAnimations` (`:5051` /
  `:8402–8474`), `draw` (`:6089` / `:8670–8852`, VVC bands, reticle, mirrors behind/in front,
  blur bands, shadow, infravision tint incl. the IWD2 white arm), `updateActorState` (`:10101` /
  `:7877–7960`, the `CONJURE` fallback being the sole documented deviation),
  `getConHealAmount` (`:1517` / `:3158–3171` + `Interface.cpp:3996–4011`), `heal` (`:1531` /
  `:8161–8170`), `copyPortrait` (`:5728` / `:6478–6485`).
- `DisplayMessage.js`: the empty/`" "` early-out in `displayStringName` (`:298`) matches upstream
  exactly, including the inverted `!text.compare(u" ")` (`DisplayMessage.cpp:352`);
  `displayConstantStringName`'s `SOUND|SPEECH` and `…NameValue`'s `…|RESOLVE_TAGS` flag sets match
  `:307`/`:323`.
- Rule-21 sweep of `Actor.js` — **no unbounded cache is held on the actor**: `pcfRegistry` is
  fixed at construction, `vfxDict`/`vfxQueue` are erased exactly like upstream's multimap
  (`:10293–10315` vs `Actor.cpp:8578–8586`), `spellStates` is reallocated only where upstream
  re-`assign`s it (`:3335`, `:4985` vs `:2669–2684`, `:2702–2718`), `iwd2HitTable`/`avPrefix`/
  `featStats` are module-level, matching the upstream file statics. The only per-tick allocations
  are short-lived literals (`currentStance?.anim ?? []` at `:10122`, `new Region()` in the
  no-GameControl path at `:501`) — not leaks, and I did not file them.
- `scripts/port-methods.mjs --audit`: 1305/1305 over the 22 class-based partial files, and the
  slice's own share (Actor 290, Scriptable 64, Movable 27, Door 23, Container 13, InfoPoint 12,
  Highlightable 12) is reproduced exactly by my independent census.
- `scripts/check-oracle-cites.mjs`: 17 555 cites, no stale ranges (in-bounds only — it cannot see
  a shifted-but-in-bounds cite, which is why the hand re-derivations above matter).

---

## §6 Blind spots and residual risk (what a wave 17 should pick up)

1. **`Actor.js`'s ~250 unread methods.** This wave deep-read 30; waves 13–15 read the
   stat/damage/attack/round core. Still census-only, ordered by the body/branch deficits I measured
   (lowest ratio first): `getArmorSkillPenalty` (0.06 — split into two methods, wave 13 called it
   legitimate, I did not re-derive the 9 oracle branches), `drawActorSprite` (0.42),
   `dropItem` (0.42), `hibernateIfAble`, `cannotPassEntrance` (done), `calculateSpeedFromINI`
   (0.54), `getAbilityBonus`, `getArmorWeightClass`, `getArmorFailure`,
   `getTotalArmorFailure`, `checkOnDeath` (134 lines), `die` (140), `learnSpell`, `applyKit`,
   `applyClab`, `reinitQuickSlots` (the `switch` pair), `useItem`/`useItemPoint`,
   `tryUsingMagicDevice`, `getProficiencyBonus` (13 vs 14 `if`s), `getCombatDetails`,
   `displayCombatFeedback`, `playExistenceSounds` tail, `playSelectionSound` tail,
   `playArmorSound`, `playDamageAnimation`, `getWildMod`, `setPortrait`, `addAnimation`,
   `getScript`/`getVirtualScript` plumbing, and the 60-odd `pcf_*` bodies (`pcf_bounce`,
   `pcf_entangle`, `pcf_sanctuary`, `pcf_greaterglobe`, `pcf_minorglobe` are unread).
2. **`Movable::DoStep` (226 oracle lines / 109 port lines).** Landmark-verified only. The
   sub-pixel `stepFraction` fold, `collisionLookaheadRadius`'s final-leg clamp, the
   `requestedGoalDistance` rule and the `PathFinderScheduler` take/abandon ladder need a
   limb-for-limb read (the scheduler itself was wave-14 clean).
3. **`Door::SetDoorOpen`** (if-count 8 vs 6) and **`Container::TryUnlock`/`dump`** — triaged as
   boolean folding, not proven.
4. **`CREImporter` beyond the header block.** `GetActor`'s per-version arms
   (`CREImporter.cpp:425`, `:830`, `:850`, `:862`, `:879–910`, `:1110`, `:1216`), the write path
   (`PutActor*`, `GetStoredFileSize`, `WriteChrHeader`) and the v9.0/v2.2/v1.2 record layouts were
   not re-derived; the V1.0-only decoder is recorded as the S4-03 narrowing, so the _gap_ is
   accepted but the _V1.0 bytes the port does read_ deserve a field-offset pass (I read the
   `0x00–0x2C8` block but did not re-add the offsets).
5. **`core/LevelUp.js` and `core/DualClass.js` law.** Only their call graph (`LevelUp.js:256` →
   `core/CharGen.setupHP`) and their quotes were checked; `GetNextLevelFromExp`, the XPCAP/dual-swap
   arithmetic, `CanDual`/`CanLevelUp` and the Nameless One per-class pools were not read against
   `LevelUp.py`/`LUCommon.py`/`DualClass.py` this wave (wave 14 S4 verified the cites only).
6. **`DisplayMessage.getSpeakerColor` `:143–184`** — still unread (wave 13's own blind spot);
   I verified the `ST_ACTOR` arm's tail (`pal16[4]`, the `< 75` floor) and the default `name = u""`
   only.
7. **`Actor.h` field-block completeness** — I did not enumerate every `Actor.h` member to prove it
   has a JS home (wave 13's gap, unchanged).
8. **Rule-21 for other files in the slice** — the sweep was `Actor.js`-only as instructed;
   `DialogHandler`'s per-state `options` array and `dlg`/`ds` retention were eyeballed, not measured.
9. **Live behaviour** of `W16-S3-01`/`-02` was reasoned from the code, not from a boot (no engine
   boot was run in this verification wave); the _deadness_ is provable from the two greps, the
   _audibility_ is a claim about the audio host that a live boot would confirm.
