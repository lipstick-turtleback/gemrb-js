# S6 — the scripting layer: `GameScript` link tables + BCS compiler/engine, `ScriptEngine`, and all 147 GUIScripts

- Tree: branch `truthfulness-sweep`, `git rev-parse --short HEAD` = **`44c07ab9`** (r2175) **with the uncommitted
  WIP on top**: `core/GUI/GameControl.js`, `core/Scriptable/Scriptable.js` (the `AddAction` string-overload
  fix) + their four test files, the `decisions.md` archive trim and the regenerated `port-status.md` /
  `port-manifest.json`. Audited as-is; nothing in this slice touches those files (the `Scriptable.js`
  `getWait`/`setWait` pair I quote at `Scriptable.js:649,653` is _not_ part of the WIP hunks).
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only; cited
  relative to `gemrb/`).
- Wave 17, slice 6. **Verification only** — this file is the only thing written.
- Scope owned (168 files, ≈63 500 engine lines):
  - `packages/engine/src/core/GameScript/**` (20): `ActionLinks.js` 8 149, `StatTriggerLinks.js` 3 024,
    `GSUtils.js` 2 469, `GameScript.js` 766, `ScriptLinks.js` 544, `Matching.js` 540, `ScriptTables.js` 433,
    `ParseText.js` 387, `ParseBCS.js` 365, `VariableLinks.js` 286, `DialogLinks.js` 190, `Targets.js` 184,
    `ScriptFlags.js` 145, `TravelLinks.js` 129, `ActionParams.js` 35, `JournalLinks.js` 33,
    `ScriptDebugLog.js` 27, `Actions.js` 13, `Triggers.js` 13, `Objects.js` 13.
  - `packages/engine/src/core/ScriptEngine.js` 221.
  - `packages/engine/src/GUIScripts/**` — **147** files, 45 570 lines (84 root + 42 `iwd2/` + 21 `pst/`).
- Out of scope (other slices): `plugins/GUIScript/**` (S5), `core/Scriptable/**` (S3),
  `core/ScriptedAnimation.js` (S5).

---

## §1 Verdict

**The machinery holds; the layer's remaining defects are almost all at the seams where a correct body is
either not reached or reached by the wrong name — plus a fresh crop of truthfulness debt in the newest
`iwd2/`/`pst/` bodies.**

- **`Matching.js` — the file no wave had body-read — is clean.** I read all 540 lines against
  `Matching.cpp` (772) branch by branch: `DoObjectIDSCheck`, `DoObjectFiltering` (incl. the RULES_3ED
  `GA_NO_HIDDEN` strip), `DoObjectChecks` (invisibility → rect → visual range → LOS → protection loop),
  `EvaluateObject`, `GetAllObjects`/`GetAllActors`, `GetStoredActorFromObject`, `GetScriptableFromObject`,
  `MatchActor`, `GetObjectCount`/`GetObjectLevelCount`, `GetMyTarget`, `XthNearest*`,
  `XthNearestEnemyOfType`, `ClosestEnemySummoned`. Every arm, sentinel and loop direction matches; the two
  differences are marked port additions (`getAllActors`'s map-less guard,
  `evaluateObject`'s unloaded-area guard) and the case folding in `matchActor` is _faithful_
  (`ieVariable` is `FixedSizeString<32, strnicmp>`, `includes/ie_types.h:103`).
- **`GameScript.js` (runtime) and `Targets.js` are faithful limb-for-limb**: `Condition::Evaluate`
  (incl. `subresult`'s initial `true` and both "Unfinished OR block" limbs), `Trigger::Evaluate`,
  `ResponseSet::Execute` (the `weightsAsCases` early-out), `Response::Execute` (incl. the iwd2
  "continue only as the last action" rule), `Update` (`IF_NOINT || lastResponseBlock` is the same
  outcome as upstream's two returns), `EvaluateAllBlocks` (`SetInterrupt` splice), `ExecuteAction`
  and `HandleActionOverride` (the `!RULES_3ED || CurrentActionInterruptible` fold is boolean-equivalent
  to upstream's three-way split).
- **The link tables are still exact and the nine `nullptr` rows are now genuinely `null`** (W16-S6-05
  fixed). I did not re-derive the 629/426/139/14 census (wave 16's, unchanged); instead I built the
  census the wave-16 report asked for but nobody ran — a per-row **parameter-index diff** of all 550
  inline action handlers against the 515 `GameScript::` bodies in `Actions.cpp`. It produced exactly one
  real signal (`displaystringwait` reading `int1Parameter`), and the union aliases
  (`resRef0/variable0/string0Parameter`) account for the rest.
- **The dominant failure class has moved.** Wave 16's "dead wiring to an unsupplied facade member" is
  essentially **closed**: of 225 distinct `svc.*` members read across `GUIScripts/**`, every one resolves
  to `guiScriptSvc()`/`dialogGuiSvc()`/`guiGameFamilyFlags()` or the 278-entry `PY_BINDINGS` table, and
  all **64** string aliases in `PY_BINDINGS` resolve to a real facade member. The six that do not resolve
  from the facade are host-bag members supplied by `apps/game/gui-window.js` (`gc`, `vars`,
  `getSingleSelection`, `locateActor`, `dualClass`) plus one platform seam (`readTextFile`). What remains
  is (a) **two P2 defects in the newest bodies** — a `pst/Maze` limb calling the _Python_ table API on the
  port's `Table` (a guaranteed `TypeError`), and an `iwd2/GUIREC` level-up step that refuses to open the
  Enemy window although `iwd2/Enemy.js` is ported — and (b) **truthfulness debt in exactly the places
  the round-by-round writing left it**: two unresolvable oracle cites, one cite that regressed in this
  window, one dead `"*"` guard, one dropped upstream debug log.
- **Residual risk is depth, not breadth.** 10 of the 147 GUIScript bodies were read (5 of them only
  partially); 137 are import-proven, name-censused and pattern-swept only. `GUISTORE.js` (2 257) and
  `InventoryCommon.js` (1 667) — the two largest files in the slice — have ~180 lines of body read between
  them. `pst/GUIREC.js` (1 708), `iwd2/Feats.js`, `iwd2/GUISPL.js`, `pst/NewLife.js`,
  `pst/FloatMenuWindow.js` and `pst/GUIOPT.js` were read for structure only.

Counts: **0 P0 · 0 P1 · 2 P2 · 8 P3**; kinds `BUG` 2 · `DEAD` 2 · `PARITY` 3 · `STALE` 3.

_Round 2 (§7) closes part of that depth gap — `GUISTORE`, `InventoryCommon`, `iwd2/GUIREC`'s level-up core,
`pst/GUIREC`, `iwd2/Feats` and `iwd2/GUISPL` were body-read against their oracles and all 147 files were
swept mechanically for unsupplied facade members and unresolved imports; it adds **3 P2 · 6 P3**
(`W17-S6-11`…`-19`) and confirms four earlier rows._

---

## §2 Coverage

Depth vocabulary: **deep** = whole file (or the named limb plus every branch of it) opened against the
oracle line by line; **targeted** = named limbs/functions read against the oracle, the rest censused;
**mechanical** = symbol/name/import extraction only, no body read.

### 2.1 `core/GameScript/**` and `core/ScriptEngine.js`

| Engine file                                                  | Oracle                                                         | Method/name census                                                                                                                                                                            | Depth                                                                                                                                                                                                      | Result                                                                                                                                                                                    |
| ------------------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Matching.js` (540)                                          | `Matching.cpp` 772, `Matching.h` 58                            | oracle free functions 15 + `Matching` class 14 methods → port 15 exported helpers + 14 class methods, 1:1                                                                                     | **deep** — all 540 lines vs all 772                                                                                                                                                                        | 2 marked rule-12 guards (map-less sender, unloaded same-area map); everything else 1:1. **Clean.**                                                                                        |
| `Targets.js` (184)                                           | `Targets.cpp` 139, `Targets.h` 42                              | `Count`/`Pop`/`RemoveTargetAt`/`GetNextTarget`/`GetLastTarget`/`GetFirstTarget`/`GetTarget`/`AddTarget`/`Clear`/`FilterObjectRect`/`dump` — 11/11                                             | **deep** — whole file vs both oracle files                                                                                                                                                                 | faithful, incl. the cursor-box fold for `targetlist::iterator&` and `AddTarget`'s `ValidTarget` gate; 1 null-guard addition (`FilterObjectRect`)                                          |
| `GameScript.js` (766)                                        | `GameScript.cpp` 1804–2404, `.h` 121–190/353–367               | `ScriptRuntime` 13 methods + `GameScript` 5 + `makeObject`/`makeTrigger`/`makeAction`/`dumpObject`/`objectIsNull`/`dumpTrigger`/`dumpAction`; upstream statics 9 → all present as named limbs | **deep** — whole file + oracle 1859–2404 read line by line                                                                                                                                                 | faithful; 4 marked additions (`fillCoreSeams`, the debug-event tap, the target-not-found warning, the `ACTION_DEFERRED` early return) and one recorded deviation (`startActive` per-call) |
| `ScriptTables.js` (433)                                      | `GameScript.cpp` 1284–1801                                     | `findLink`, `printFunction`, `actionAliases`, `canonicalActionLinks`, `createOpcodeTable`, `applyOverrides`, `applyFlags`, `readObjectLayouts`, `initializeIEScript` ↔ 11 upstream statics    | **targeted** — lines 1–300 read against oracle 1284–1734; `initializeIEScript` (300–433) censused                                                                                                          | `findLink`/metadata/override/saved-trigger laws faithful; **1 P3 row** (W17-S6-09): `printFunction` truncation + one dropped DEBUG line                                                   |
| `ActionLinks.js` (8 149)                                     | `Actions.cpp` 7 961, `GameScript.cpp` 487–1120 flags           | `actionLinksBatch` 550 inline entries + 31 named helpers; 629 oracle names reachable (uneven census; not re-derived)                                                                          | **targeted + instrumented** — the per-entry parameter-index diff against all 515 `GameScript::` bodies, plus ~420 lines read (`rest*`, `displaystring*`, `face`, `reserved`/`deathmatch*`, the stat table) | 1 cite regressed (W17-S6-05), 1 wrong operand (W17-S6-04); the moved `setfaction`/`setteam`/`sethp` rows verified against `Actions.cpp:438–464,501`                                       |
| `StatTriggerLinks.js` (3 024)                                | `Triggers.cpp` 4 907                                           | `statTriggerLinks`; **426** oracle names (wave-16 census, not re-derived)                                                                                                                     | **mechanical + diff** — the 284 changed lines reviewed hunk by hunk; ~40 body lines read                                                                                                                   | the `reserved*` null binding verified against `GameScript.cpp:413–417`; comment-only churn otherwise                                                                                      |
| `GSUtils.js` (2 469)                                         | `GSUtils.cpp` 2 725                                            | ~60 exported `*Core` functions; census only                                                                                                                                                   | **targeted** — `isInObjectRect` (265–270), `displayStringCore`'s `setWait` site (972), `getGroup`/`getReaction` (272–300)                                                                                  | `isInObjectRect` matches `GSUtils.cpp:1690–1708` incl. the `Math.imul` unsigned wrap; ~2 380 body lines **not read**                                                                      |
| `ScriptLinks.js` (544)                                       | `Actions.cpp`/`Triggers.cpp`/`Objects.cpp` registration slices | `actionLinks` 8, `triggerLinks` 13, `objectLinks` 139, `idsLinks` 14                                                                                                                          | **mechanical + diff** (20 changed lines)                                                                                                                                                                   | no finding                                                                                                                                                                                |
| `VariableLinks.js` (286)                                     | `Actions.cpp` 3403–3433, 5714–5718                             | 22 action + trigger entries                                                                                                                                                                   | **targeted** (`incrementglobal` dedupe, `setglobalrandom`)                                                                                                                                                 | W16-S6-04 fix verified: one home, `(value ?? 0) + int` (`ActionLinks.js:745–751`)                                                                                                         |
| `DialogLinks.js` (190)                                       | `Actions.cpp`/`Triggers.cpp` dialog family                     | 12 action + 8 trigger entries                                                                                                                                                                 | **mechanical + diff** (24 comment-only lines)                                                                                                                                                              | no finding                                                                                                                                                                                |
| `JournalLinks.js` (33)                                       | `Actions.cpp:3853–3869,3866–3885`                              | 6 names / 3 handlers                                                                                                                                                                          | **deep** (whole file, first read by any wave)                                                                                                                                                              | exact: `AddJournalEntry`, `SetQuestDone` (delete+add Solved), `RemoveJournalEntry` ×3                                                                                                     |
| `TravelLinks.js` (129)                                       | `Actions.cpp` travel family                                    | 10 entries                                                                                                                                                                                    | **mechanical + diff** (2 lines)                                                                                                                                                                            | no finding                                                                                                                                                                                |
| `ScriptFlags.js` (145)                                       | `GameScript.h` 22–348                                          | 34 constants                                                                                                                                                                                  | **mechanical + diff** (10 comment lines)                                                                                                                                                                   | no finding                                                                                                                                                                                |
| `ParseBCS.js` (365)                                          | `ParseBCS.cpp` 274                                             | 9 limbs                                                                                                                                                                                       | **mechanical** (1-line diff; wave-16 deep read carried)                                                                                                                                                    | not re-read (§6)                                                                                                                                                                          |
| `ParseText.js` (387)                                         | `ParseText.cpp` 546                                            | `ParseText` class + `generateAction`/`generateTrigger`                                                                                                                                        | **mechanical** (unchanged since wave 16)                                                                                                                                                                   | not re-read (§6)                                                                                                                                                                          |
| `ActionParams.js` (35)                                       | `GameScript.h` 89–131                                          | `defineStringUnion`, `RESREF_SIZE`, `IE_VARIABLE_SIZE`                                                                                                                                        | **mechanical** (unchanged)                                                                                                                                                                                 | not re-read                                                                                                                                                                               |
| `ScriptDebugLog.js` (27)                                     | `GameScript.h:342–348`                                         | `ScriptDebugLog` moved to a leaf module in this window                                                                                                                                        | **deep** (27 lines)                                                                                                                                                                                        | exact; the cycle-breaking move is commented and behaviourally neutral                                                                                                                     |
| `Targets`… `Actions.js`/`Triggers.js`/`Objects.js` (13 each) | `Actions.cpp`/`Triggers.cpp`/`Objects.cpp`                     | redirect stubs                                                                                                                                                                                | **deep** (13 lines each)                                                                                                                                                                                   | W15-29 (stub header names `ScriptLinks.js` while the tables live in `ActionLinks.js`/`StatTriggerLinks.js`) **still open** — confirmed, not re-filed                                      |
| `core/ScriptEngine.js` (221)                                 | `ScriptEngine.cpp` 42, `.h` 220                                | `RegisterScriptingRef`/`UnregisterScriptingRef`/`GetScriptingGroup`/`GetScriptingRef` + `Init`/`LoadScript`/`RunFunction`/`ExecString` + `Parameter` — 16/16 except `ScriptingClass()`        | **targeted + diff** (8 lines: 4 cite corrections)                                                                                                                                                          | faithful; `ScriptingClass()`/`InvalidId` absence unchanged (recorded)                                                                                                                     |

### 2.2 `GUIScripts/**` — 147 files

**Mechanical instruments run over all 147** (each named file below was subject to all four):
(i) function-name census against the same-named `.py` (`def` list ↔ JS function list, case-folded);
(ii) `svc.*` member census — 225 distinct members, each resolved against the facade suppliers
(`guiScriptSvc` 140 keys + `dialogGuiSvc` + `guiGameFamilyFlags` 17 + `PY_BINDINGS` 278) and against the
host bag (`apps/game/gui-window.js`), with comment lines stripped so previously-fixed names do not
re-appear as false positives;
(iii) `PY_BINDINGS` alias resolution — 64/64 string aliases resolve to a facade member;
(iv) `LoadWindow(id, pack)` literal-pair diff per file, plus a Python-shaped-API sweep
(`.GetValue(`, `.GetRowCount(`, `.GetRowName(`, `.GetColumnCount(`, `.GetRowIndex(`, `.FindValue(`).

| Engine file(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Oracle                                                         | Depth                                                                                                                                                                                                                                                                                                                                                                                                                            | Result                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pst/Maze.js` (584)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pst/Maze.py` (445) + `maze_defs.py`                           | **deep** — whole file vs the whole generator (`Maze.py:60–330`) and the area-rewrite half                                                                                                                                                                                                                                                                                                                                        | **1 P2** (W17-S6-01: Python table API on a `Table`); rule-21 bounds on all three upstream spin loops are real and logged                  |
| `iwd2/GUIREC.js` (1 906)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `iwd2/GUIREC.py` (1 495)                                       | **deep** on ~1 100 lines: `Exportable`, `GetBonusSpells`, `HasClassFeatures`, `DisplayFavouredEnemy`, `GetFavoredClass`, `GetECL`, `GetNextLevelExp`, the help window family, `OpenLUKitWindow`/`LUKitPress`/`FinishLevelUp`/`HandleSpecFlagExclusion`/`LUNextPress`/`OpenLevelUpWindow`/`LUClassPress`, `CascadeToHit`, `ToHitOfHand`, `DisplayWeapons`; `DisplayGeneral`/`WeaponOfHand`/`DisplaySkills`/`DisplayMisc` censused | **1 P2 + 1 P3** (W17-S6-02 Enemy window; W17-S6-03 dead `"*"` guard)                                                                      |
| `GUISTORE.js` (2 257)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `GUISTORE.py` (2 011)                                          | **targeted** — ~180 lines: `openItemAmountWindow`, `showItemInfo`/`showCureInfo`, the error modal, `openStoreWindow`, the rent-confirm path                                                                                                                                                                                                                                                                                      | **1 P3** (W17-S6-08: window 16 hardcoded, IWD1/IWD2 arm dropped)                                                                          |
| `GUIOPTControls.js` (228), `GUIOPTExtra.js` (712), `GUIOPT.js` (619)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `GUIOPTControls.py` 164, `GUIOPTExtra.py` 293, `GUIOPT.py` 569 | **targeted** — `showOptionsDialog`, `optHelpText`, `prepareBlankWindow`'s control sweep, the GUIOPT alias registration                                                                                                                                                                                                                                                                                                           | W16-S6-01/‑02 **confirmed fixed** (`LB-01`); `helpControl` is now an unread bag member in two spreads (noted, not filed)                  |
| `ActionsWindow.js` (1 585)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `ActionsWindow.py`                                             | **targeted** — the bind entry and its documented service contract, `gc`/`vars` usage, `updateActionsWindow`                                                                                                                                                                                                                                                                                                                      | `bindActionsWindow` has **no engine caller** — the host binds it (`apps/game/gui-window.js:697`) with `gc`; not a finding, recorded in §5 |
| `GameCheck.js` (…), `GUICommon.js` (781)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `GameCheck.py` 1–120, `GUICommon.py` 21–97                     | **targeted** — `hasMod`/`readTextFile`, `getWindowPack`, `getAbilityBonus`                                                                                                                                                                                                                                                                                                                                                       | **1 P3** (W17-S6-10: `readTextFile` never supplied)                                                                                       |
| `LUSkillsSelection.js` (538)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `LUSkillsSelection.py` (445)                                   | **targeted** — `hideSkill`/`SkillsHide`, the click-repeat loop                                                                                                                                                                                                                                                                                                                                                                   | **1 P3** (W17-S6-07: cite runs 2 lines past EOF)                                                                                          |
| `GUILOAD.js` (393)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `GUILOAD.py` (217)                                             | **targeted** — `onLoad`'s load-then-enter path                                                                                                                                                                                                                                                                                                                                                                                   | **1 P3** (W17-S6-06: unresolvable bare cite)                                                                                              |
| `DualClass.js` (853)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `DualClass.py` (625)                                           | **targeted** — `dcMainDonePressIn`'s default-parameter seam table only                                                                                                                                                                                                                                                                                                                                                           | no finding; **residual risk high** (§6)                                                                                                   |
| `pst/FloatMenuWindow.js` (746), `pst/GUIOPT.js` (695), `pst/NewLife.js` (661), `pst/GUIREC.js` (1 708), `pst/GUIJRNL.js` (551), `pst/GUISAVE.js` (507), `pst/GUIINV.js` (418), `pst/GUIMG.js` (400), `pst/GUIPR.js` (391), `pst/PortraitWindow.js` (323), `pst/GUILOAD.js` (312), `pst/GUIMA.js` (263), `pst/MessageWindow.js` (251), `pst/GUIWORLD.js` (246), `pst/Start.js` (177), `pst/LoadScreen.js` (105), `pst/QuitGame.js` (101), `pst/Game.js` (98), `pst/Clock.js` (85), `pst/Autodetect.js` (35)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | the same-named `.py` each                                      | **mechanical** (structure + exports + the four sweeps); `GUIINV`'s `avslots` parse and `GUIREC`'s bounded XP walk read                                                                                                                                                                                                                                                                                                           | no finding                                                                                                                                |
| `iwd2/Feats.js` (684), `iwd2/GUISPL.js` (662), `iwd2/Skills.js` (465), `iwd2/CharOverview.js` (440), `iwd2/IDLUCommon.js` (424), `iwd2/Abilities.js` (377), `iwd2/GUIINV.js` (375), `iwd2/Start.js` (312), `iwd2/CharGen9.js` (308), `iwd2/Class.js` (302), `iwd2/GUILOAD.js` (299), `iwd2/MessageWindow.js` (290), `iwd2/Enemy.js` (289), `iwd2/SPPartyFormation.js` (253), `iwd2/GUIWORLD.js` (253), `iwd2/SubRaces.js` (214), `iwd2/Gender.js` (191), `iwd2/SPParty.js` (187), `iwd2/CSound.js` (185), `iwd2/ImportFile.js` (177), `iwd2/Race.js` (173), `iwd2/GUIJRNL.js` (168), `iwd2/Alignment.js` (166), `iwd2/Spells.js` (141), `iwd2/Options.js` (132), `iwd2/LoadScreen.js` (126), `iwd2/Appearance.js` (126), `iwd2/Songs.js` (121), `iwd2/Name.js` (95), `iwd2/SPParty2.js` (61), `iwd2/Game.js` (41), `iwd2/Autodetect.js` (37), `iwd2/CharGen4/6/…` (≤36)                                                                                                                                                                                                            | the same-named `.py` each                                      | **mechanical**; `Enemy.js`'s `openEnemyWindow`/`onLoad`, `Spells.js`'s `spellTableName === "*"` and `CharOverview`'s class-name path read                                                                                                                                                                                                                                                                                        | 1 P2 (W17-S6-02) **because** `iwd2/Enemy.js` exists and `iwd2/GUIREC.js` does not call it                                                 |
| `InventoryCommon.js` (1 667), `GUIMG.js` (1 049), `GUICommonWindows.js` (654), `GUICommon.js` (781), `GUIRECCommon.js` (582), `LUSpellSelection.js` (537), `Container.js` (496), `GUIPortraitCommon.js` (488), `LevelUp.js` (478), `PaperDoll.js` (448), `MenuWindow.js` (443), `LUProfsSelection.js` (442), `GUIPR.js` (438), `CharGenCommon.js` (434), `GUIJRNL.js` (431), `GUIMA.js` (397), `LUCommon.js` (396), `MessageWindow.js` (390), `GUICG4.js` (344), `TextScreen.js` (337), `GUISAVE.js` (336), `GUIClasses.js` (314), `GUICG22.js` (285), `Console.js` (277), `CharGenEnd.js` (270), `LUHLASelection.js` (266), `GUIINV.js` (264), `GUICG2.js` (233), `GUIREC.js` (783), `Spellbook.js` (755), `PortraitWindow.js` (703), `GUIOPT*` (above), and the remaining 46 root modules (`Autodetect`, `AutodetectCommon`, `BGCommon`, `CharGen`…`CharGen9`, `Clock`, `CommonTables`, `CommonWindow`, `DemoEnd`, `ExportFile`, `GUICG1/3/5–19/23/24`, `Game`, `ImportFile`, `ImportGame`, `LoadScreen`, `PartyReform`, `QuitGame`, `Start`, `Start2`, `StartOpt`, `ieRestype`) | the same-named `.py` each                                      | **mechanical** (the four sweeps only)                                                                                                                                                                                                                                                                                                                                                                                            | **unknown, not clean.** 78-of-82 stands from wave 16. Named in §6.                                                                        |

**Not read at all beyond the sweeps:** 137 of the 147 GUIScript bodies. **Not read at all:** `ParseBCS.js`
bodies, `ParseText.js` bodies, ~2 380 lines of `GSUtils.js`, ~7 700 lines of `ActionLinks.js`, ~2 980 of
`StatTriggerLinks.js`, ~1 900 of `GUISTORE.js`, ~1 640 of `InventoryCommon.js`, all of `pst/GUIREC.js`,
`GUIRECCommon.js`, `Spellbook.js`, `DualClass.js` past one function.

---

## §3 Findings

| #         | Sev    | Kind   | Port (file:line)                                                      | Oracle cite                                                                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Conf. |
| --------- | ------ | ------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W17-S6-01 | **P2** | BUG    | `GUIScripts/pst/Maze.js:135`, `:138`, `:139`, `:140–143`              | `GUIScripts/pst/Maze.py:64–80`                                                                                          | `loadMazeFrom2da` calls `mazeTable.GetValue(-1,-1)`, `.GetRowCount()`, `.GetRowName(i)` and `.GetValue(area, "OVERRIDE"\|"TRAPTYPE"\|"WALLS"\|"VISITED")` on the object `svc.LoadTable()` returns. That object is the port's `core/Table.js` `Table`, which has `queryField`/`getRowCount`/`getRowName` and **no** `GetValue`/`GetRowCount`/`GetRowName` → the first call throws `TypeError: mazeTable.GetValue is not a function`. `createMaze` takes this path whenever the `EnginInMaze` game variable is > 0 (`:265–267`), which is the on-disk maze the engine builds at `EF_CREATEMAZE` (`Interface.cpp:786–789` → `RunFunction("Maze","CreateMaze")`)                                                                                                                                                                     | `core/GameData.js:464–473` (`loadTable` returns `raw instanceof Table ? raw : new Table(raw, …)`); `core/Table.js:36–103` (the API is `getRowCount` (`:36`)/`getRowName` (`:87`)/`queryField` (`:54`)/`queryFieldSigned` (`:102`)); `boot.js:6001` (`loadTable: (name) => gameData.loadTable(name, true)`); `boot.js:774`/`Interface.js:4391` (the module and the caller exist). A whole-`GUIScripts` sweep of `.GetValue(`/`.GetRowCount(`/`.GetRowName(` finds this file only | high  |
| W17-S6-02 | **P2** | DEAD   | `GUIScripts/iwd2/GUIREC.js:799` (and the stale doc block at `:769`)   | `GUIScripts/iwd2/GUIREC.py:1424–1429`                                                                                   | `LUNextPress` ends with a WARNING "the Enemy window is not ported yet" and returns when `rankDiff == 0`. Upstream imports `Enemy` and calls `Enemy.OpenEnemyWindow()`, which "fire[s] up the rest of the chain". **`iwd2/Enemy.js` _is_ ported** (289 lines, `openEnemyWindow(svc, chargen = 0)` at `:111`) and is already imported and called by the sibling page (`iwd2/Abilities.js:20,375`, matching `Abilities.py:247–248`) for the `rankDiff > 0` branch. Only this link is missing, so the IWD2 level-up chain dead-ends on every level that grants no ability point (3 of every 4) and the port's own logged justification is false. (`iwd2/Enemy.js` is also absent from the `iwd2` module table at `boot.js:624–712`, so nothing can reach it by `RunFunction` either — that is a second, smaller gap in the same row) | `iwd2/Enemy.js:99–101,111`; `iwd2/Abilities.js:20,375` (the same hand-off, wired); `iwd2/GUIREC.py:1424–1429` quote in §4; `boot.js:624–712` (no `Enemy` key)                                                                                                                                                                                                                                                                                                                   | high  |
| W17-S6-03 | P3     | PARITY | `GUIScripts/iwd2/GUIREC.js:216`                                       | `GUIScripts/iwd2/GUIREC.py:146–151`                                                                                     | `let stat = Number(tableGetValue(classSkills, className, "CASTING")) \|\| 0; if (stat === "*") continue;` — the sentinel test runs **after** the numeric coercion, so it can never be true. A non-casting class (`CASTING = "*"`, e.g. FIGHTER/MONK/ROGUE in `unhardcoded/iwd2/clskills.2da:7,10,11,14`) falls through, reads stat `0` = `IE_HITPOINTS`, and — for any character with ≥ 12 current HP — reaches `svc.LoadTable("*")`, which fails and logs `GetBonusSpells: * is missing` at ERROR on **every** record-window redraw. Upstream `continue`s before reading any stat                                                                                                                                                                                                                                               | `unhardcoded/iwd2/clskills.2da` header + rows (`CASTING` holds 38/39/42 for casters and `*` otherwise); `includes/ie_stats.h:217` (`#define IE_HITPOINTS 0`); port `:355–361` (the ERROR limb)                                                                                                                                                                                                                                                                                  | high  |
| W17-S6-04 | P3     | BUG    | `core/GameScript/ActionLinks.js:670`                                  | `core/GameScript/Actions.cpp:1767–1786`                                                                                 | `displaystringwait`'s second-tick deadline is `wait > 0 ? (int1Parameter + wait) : int2Parameter` where `wait = sender.getWait()`. Upstream never reads a wait counter on the second tick — it compares only against `int2Parameter`, which the first tick already set from the **target's** wait (`target->GetWait()`, `:1784`). The port writes the same `int2` (`:687`) but then re-derives the deadline from a _different object_ and from a field upstream never writes (`int1Parameter`, `:685`). Where the action's target is not the sender the blocking release is early or late relative to both upstream and the port's own first tick                                                                                                                                                                                | `ActionLinks.js:670–672` vs `:685`,`:687`; `Actions.cpp:1770–1774,1784–1785`; `core/Scriptable/Scriptable.js:649,653` (`setWait`/`getWait`)                                                                                                                                                                                                                                                                                                                                     | high  |
| W17-S6-05 | P3     | STALE  | `core/GameScript/ActionLinks.js:296`                                  | `core/GameScript/Actions.cpp:5520–5527` (RestParty), `:5529–5537` (RestPartyEx), `:5566–5570` (RestUntilHealed)         | The comment was **changed in this window** from `Actions.cpp:5520–5537,5565–5570` to `Actions.cpp:5566–5570,5565–5570` — a self-overlapping range that no longer contains either `RestParty` or `RestPartyEx`, the two functions the helper actually folds. All three bodies are correct; only the record is wrong (rule 12/1 truthfulness)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `Actions.cpp:5520,5529,5566` (the `void GameScript::…` definitions); port `ActionLinks.js:296–301` and the three registrations at `:496–516`                                                                                                                                                                                                                                                                                                                                    | high  |
| W17-S6-06 | P3     | STALE  | `GUIScripts/GUILOAD.js:368–369`                                       | `GUIScripts/GUILOAD.py` — 217 lines total                                                                               | `// … (HandleFlags closes the windows the load screen opened, :355–359) …` is a bare cite that `check-bare-cites` attributes to `GUILOAD.py`, which ends at line 217: nothing in the file says that, and the enclosing sentence already names `GUILOAD.py:135–151`. The referenced behaviour is not citable at any `GUILOAD.py` line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `node scripts/check-bare-cites.mjs --check` → `GUIScripts/GUILOAD.js:366 overrun GUILOAD.py:355–359 (max 218)`; `wc -l GUILOAD.py` = 217                                                                                                                                                                                                                                                                                                                                        | high  |
| W17-S6-07 | P3     | STALE  | `GUIScripts/LUSkillsSelection.js:459`                                 | `GUIScripts/LUSkillsSelection.py:435–445`                                                                               | The `hideSkill` doc block cites `SkillsHide (:435–447)`; `SkillsHide` spans `:435–445` and the file ends at `:445`, so the range runs two lines past EOF                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `check-bare-cites --check` → `LUSkillsSelection.js:459 overrun LUSkillsSelection.py:435–447 (max 446)`; `grep -n "def SkillsHide" -A 14`                                                                                                                                                                                                                                                                                                                                        | high  |
| W17-S6-08 | P3     | PARITY | `GUIScripts/GUISTORE.js:245`                                          | `GUIScripts/GUISTORE.py:1302–1310`                                                                                      | `openItemAmountWindow` hardcodes `svc.loadWindow?.(16, "GUISTORE", …)`. Upstream computes `wid = 16`, then `20` for IWD1/IWD2, and **returns without a window** for any game that is neither IWD1/IWD2 nor BG2/EE. The root `GUISTORE.js` is what the module resolver hands IWD2 (no `GUIScripts/iwd2/GUISTORE.js` exists, and `resolveGuiScriptModule` falls back to the root table), so on IWD2 the amount prompt loads the BG2 window instead of `GUISTORE:20`                                                                                                                                                                                                                                                                                                                                                                | `boot.js:853–856` (`resolveGuiScriptModule` fallback); `GUISTORE.py:1302–1310`; the sibling arms in the same file do branch per game (`GUISTORE.js:237` `isBG2OrEE(svc) \|\| isIWD2(svc)`)                                                                                                                                                                                                                                                                                      | med   |
| W17-S6-09 | P3     | PARITY | `core/GameScript/ScriptTables.js:57–63`; `:149–155`                   | `core/GameScript/GameScript.cpp:1323–1331` (printFunction), `:1402–1410`/`:1461–1469` (actions), `:1519–1527` (objects) | Two diagnostic divergences in the setup pass: (a) `printFunction` prints `value + " " + symbol.slice(0, paren)`, but upstream's `fmt::format("{} {:*^{}}", value, str, len)` centres a field whose width _equals_ the paren index, so a longer string is printed **whole** — upstream emits `Left space(foo)`, the port `Left space`; (b) upstream's collision `else if (InDebugMode(DebugMode::ACTIONS))` branch logs `"{} is a synonym of {}"`; the port's `createOpcodeTable` has no synonym limb at all, so a symbol that resolves to an already-registered id is silent                                                                                                                                                                                                                                                     | `GameScript.cpp:1323–1331` and the three `else if (InDebugMode(…))` blocks; port `ScriptTables.js:149–155` (the collision arm has only `if`/`else` and no synonym log); `ScriptTables.js:166` **does** log the synonym in the _missing_ retry pass, which is the other upstream call site, so the instrument is half-wired                                                                                                                                                      | high  |
| W17-S6-10 | P3     | DEAD   | `GUIScripts/GameCheck.js:181–190`; `GUIScripts/GUICommon.js:82,87–90` | `GUIScripts/GameCheck.py:92–116`; `GUIScripts/GUICommon.py:39–46`                                                       | `hasMod` needs `svc.readTextFile`, a platform seam **no production supplier provides** (only the two `gui-gamecheck.test.js` fixtures and a `delete` in the same test define it), so `hasMod`/`hasWideScreenMod`/`hasTobEx` always answer `false` with a WARNING. The one production caller of `getWindowPack` (`apps/game/main.js:893`) also omits `hasWideScreenMod`, `isPST` and `isBG1`, so `GUICommon.py:42–46`'s widescreen-mod arm is unreachable: a widescreen-modded BG2 below 768 px gets `GUIW08`/`GUIW` where upstream forces `GUIW10`                                                                                                                                                                                                                                                                               | `grep -rn readTextFile packages apps` → engine + tests only; `apps/game/main.js:893–898` (the call site's four keys); `GUICommon.js:80–95` (`hasWideScreenMod` defaults `false`); `GUICommon.py:39–46`                                                                                                                                                                                                                                                                          | med   |

Counts: **0 P0 · 0 P1 · 2 P2 · 8 P3**; kinds `BUG` 2 · `DEAD` 2 · `PARITY` 3 · `STALE` 3.

---

## §4 Detail (P0/P1/P2)

### W17-S6-01 — `pst/Maze.loadMazeFrom2da` calls the Python table API on the port's `Table`

**Oracle** (`GUIScripts/pst/Maze.py:64–80`):

```python
	MazeTable = GemRB.LoadTable(tablename)
	if MazeTable == None:
		return
	size = MazeTable.GetValue(-1,-1)
	GemRB.SetupMaze(size, size)
	traps = 0
	for i in range(MazeTable.GetRowCount()):
		Area = MazeTable.GetRowName(i)
		OVERRIDE = MazeTable.GetValue(Area,"OVERRIDE")
		…
```

**Port** (`GUIScripts/pst/Maze.js:128–143`):

```js
export function loadMazeFrom2da(svc, tablename) {
	const mazeTable = svc.LoadTable?.(tablename) ?? null; // :64
	if (!mazeTable) { … return; }
	const size = mazeTable.GetValue(-1, -1); // :67
	svc.SetupMaze?.(size, size); // :68
	let traps = 0;
	for (let i = 0; i < mazeTable.GetRowCount(); i++) {
		const area = mazeTable.GetRowName(i); // :71
		const override = mazeTable.GetValue(area, "OVERRIDE"); // :72
		…
```

`svc.LoadTable` is `(name) => gameData.loadTable(name, true)` (`boot.js:6001`), and
`GameData.loadTable` (`core/GameData.js:464–473`) wraps the raw importer output in
`core/Table.js`'s `Table`. That class exposes `getRowCount()` (`:36`), `getRowName()`
(`:87`), `queryField()`/`queryFieldSigned()` (`:54`,`:102`) — **not** `GetRowCount`,
`GetRowName` or `GetValue`. The very first call is therefore
`TypeError: mazeTable.GetValue is not a function`.

**Reachability.** `createMaze` (`:264`) takes this path when the `EnginInMaze` game
variable is positive (`:265–267`, `Maze.py:193–195`). `createMaze` is the ported
`Maze.CreateMaze`, which the engine itself calls on `EF_CREATEMAZE`
(`Interface.cpp:786–789` → `core/Interface.js:4391 runGUI("Maze","CreateMaze", false)`),
and the module is registered for the PST pack (`boot.js:774`). The generated-maze path
(`:268–380`) is unaffected; the authored `easymaze` path throws.

**Note on the sweep.** A whole-`GUIScripts` grep for the Python-shaped table API finds
this file only (`pst/GUIINV.js:244` and `InventoryCommon.js:767` mention `GetValue` in
comments but call `queryField`), so this is one limb, not a family.

### W17-S6-02 — `iwd2/GUIREC.LUNextPress` refuses a window the port already has

**Oracle** (`GUIScripts/iwd2/GUIREC.py:1424–1429`):

```python
	levelSum = GemRB.GetPlayerStat (pc, IE_CLASSLEVELSUM)
	rankDiff = (levelSum+LevelDiff)//4 - levelSum//4
	if rankDiff > 0:
		import Abilities
		Abilities.OpenAbilitiesWindow (0, rankDiff)
	else:
		import Enemy
		Enemy.OpenEnemyWindow ()
	# both fire up the rest of the chain
```

**Port** (`GUIScripts/iwd2/GUIREC.js:791–801`):

```js
const levelSum = svc.getPlayerStat(pc, IE.IE_CLASSLEVELSUM);
const rankDiff = Math.trunc((levelSum + levelDiff) / 4) - Math.trunc(levelSum / 4);
if (rankDiff > 0) {
  openAbilitiesWindow(svc, 0, rankDiff); // :1427 — iwd2/Abilities.py
} else {
  // :1429 — iwd2/Enemy.py, a later slice; the step names the gap (rule 12)
  Log(LogLevel.WARNING, "iwd2/GUIREC", "LUNextPress: the Enemy window is not ported yet");
}
```

`iwd2/Enemy.js` exists in the tree (289 lines) and exports `openEnemyWindow(svc, chargen = 0)`
(`:111`) and `onLoad(svc)` (`:100`). It is not merely on disk: `iwd2/Abilities.js` already
imports it (`:20`) and calls `openEnemyWindow(svc, 0)` (`:375`) — the exact hand-off upstream
makes at `Abilities.py:247–248` — so the module is wired and exercised on the `rankDiff > 0`
branch. Only `GUIREC`'s own `else` is missing its call. (`iwd2/Enemy.js` has no key in the
`iwd2` module table, `boot.js:624–712`, so `RunFunction("Enemy", …)` cannot reach it either;
that is a second, smaller gap in the same area.) The "later slice" justification is stale,
and the level-up chain stops. Because `rankDiff > 0`
only on every fourth level, **three of every four IWD2 level-ups** end here with a warning
and never open the racial-enemy picker; upstream continues the chain (`FinishLevelUp` →
the next window) from that window's Next press. The behaviour that is missing is not the
picker's own body (ported) but the _link to it_.

---

## §5 Verified clean (wave 18 need not re-read these)

**The file no wave had body-read — `Matching.js` — is faithful.** Read all 540 port lines
against all 772 oracle lines:

- `DoObjectIDSCheck` (`Matching.cpp:34–51` ↔ `Matching.js:160–175`): per-field skip on 0,
  `filtered = true` before the lookup, the "Unimplemented IDS targeting opcode" continue,
  and the `false` short-circuit — the port encodes the `bool* filtered` out-param as
  `boolean | null`, which distinguishes "no filter" from "failed" exactly as upstream's
  `return false` + untouched `*filtered` does.
- `DoObjectFiltering` (`:54–93` ↔ `:177–210`): the RULES_3ED `ga_flags &= ~GA_NO_HIDDEN`
  strip before the filter loop; the `objectName || ValidTarget(GA_NO_DEAD)` removal arm
  (the port's extra `entry.actor.Type === ST_ACTOR` test is a JS heterogeneous-list
  artifact — upstream's cursor only ever visits `ST_ACTOR` entries at `:66`); `filterid < 0
→ continue`; the "Unknown object filter" continue; `if (!Count()) return nullptr`.
- `DoObjectChecks` (`:96–140` ↔ `:212–238`): `SquaredDistance` first (so a non-actor sender
  still answers a distance), `IsInvisibleTo(source)` with the default `flags = 5`
  (`Actor.h:1081`), the `HasAdditionalRect && objectRect.size.Area() > 0` gate before
  `IsInObjectRect`, `WithinRange(..., GetVisualRange())`, `IsVisibleLOS`, then the
  protection loop: `HasEffect({"Protection:Creature", -1})`, the seven stats in upstream
  order (`Matching.cpp:128`), the `IE_CLASS` slot asking `source->GetActiveClass()`, and
  `HasEffectWithParamPair(ref, value, i + 2)`. The port reuses the _resolved_ opcode off
  the found effect (`:233`), which is what upstream's `ResolveEffectRef` leaves behind
  (`EffectQueue.cpp:1813–1820`).
- `EvaluateObject` (`:143–215` ↔ `:245–290`): name branch (`GetActor` then
  `GetActorObject`), the `objectFields[0] == -1` global-id hack incl. the
  `target != map2` filter, the descending actor walk, the `ac == Sender` skip only when
  `!AREA_OVERRIDE`, and the `!filtered → return nullptr` assert-equivalent.
- `GetAllObjects`/`GetAllActors` (`:217–278` ↔ `:292–332`): the `[ANYONE]` `Pop()` after
  `GetAllActors` (i.e. dropping the _sorted_ first entry, which is Sender by construction),
  the `!tgts && oC->objectName[0] → nullptr` early return, `FilterObjectRect` last.
- `GetStoredActorFromObject` (`:305–331` ↔ `:334–346`), `GetScriptableFromObject` +
  `GetScriptableFromObject2` (`:333–391` ↔ `:348–366`) incl. the
  `objectFilters[0]`-gated `CurrentActionTarget` store and the `FindPC`→`FindNPC` fallback.
- `MatchActor` (`:393–462` ↔ `:370–411`): the `assert(oC->objectFilters[0] != -1)` release
  behaviour is what the port implements (log + fall through), and the
  `GetScriptName() != objectNameVar` comparison is **case-insensitive upstream** too —
  `ieVariable` is `FixedSizeString<32, strnicmp>` (`includes/ie_types.h:103`), so the
  port's `toLowerCase()` on both sides is faithful, not a lenient rewrite.
- `GetObjectCount`/`GetObjectLevelCount` (`:464–516` ↔ `:413–438`), `GetMyTarget`
  (`:518–534` ↔ `:64–75`), `XthNearestDoor` (`:536–563` ↔ `:78–92`), `XthNearestOf`
  (`:565–585` ↔ `:95–101`), `XthNearestMyGroupOfType` (`:588–617` ↔ `:104–121`),
  `ClosestEnemySummoned` (`:619–669` ↔ `:440–471`) — including the "last eligible summon
  wins" quirk, `XthNearestEnemyOfType` (`:672–719` ↔ `:474–505`) with the _strict_
  cutoffs, and `XthNearestEnemyOf` (`:721–770` ↔ `:507–539`) with the RULES_3ED
  `MC_SEENPARTY` NAND on `BaseStats`, `GA_NO_UNSCHEDULED|GA_NO_DEAD`, and the
  `distance = -distance` unsigned underflow reproduced as `(farthest ? -dist : dist) >>> 0`.
- `Targets.js` is line-equivalent to `Targets.cpp`/`.h`, including `GetLastTarget`'s
  `while (m-- != begin())` walk and `AddTarget`'s sorted insert (`>` not `>=`, so equal
  distances keep insertion order) and its `ValidTarget(flags)` gate.

**`GameScript.js` runtime** — re-verified this wave against `GameScript.cpp:1859–2404`
(wave 16 also read it; the tree changed only by the `ScriptDebugLog` move and the
`resolveSpeech` deletion):

- `Condition::Evaluate` (`:2020–2064`): `subresult = true` initial value, the EFFICIENT_OR
  short-circuit formula, both "Unfinished OR block" limbs and the `return subresult`.
- `Trigger::Evaluate` (`:2067–2093`): the `triggersTable->GetValue(id)` /
  `GetValue(id | 0x4000)` fallback evaluated for every trigger (wave-15 W15-24), the
  `False` swap-in, the `TF_NEGATE` inversion.
- `ResponseSet::Execute` (`:2095–2135`): the `weightsAsCases` scan-and-clear and the
  `RAND(0, maxWeight - 1)` weighted walk (`RNG.js:208` is `RAND(min, max)`, so the call
  shape is right).
- `Response::Execute` (`:2142–2173`): `hasContinue` from the **last** action's `AF_CONTINUE`
  gated on EFFICIENT_OR, the `iwd2Instant` limb, and `ret = 1` only for
  `(flags & AF_MASK) === AF_MASK`.
- `Update` (`:1859–1927`): `RandomNumValue = RAND<int>()` ↔ `rand()` with the same
  `0 … 0x7ffffffe` defaults; the two `done + return false` limbs folded into one
  `IF_NOINT || lastResponseBlock === index` test; `Stop()` before the block runs;
  `running` wrapped in try/finally.
- `EvaluateAllBlocks` (`:1936–1992`): both modes, the `!rB->condition || !rB->responseSet`
  skip, the `SetInterrupt(FALSE/TRUE)` `unshift`/`push` on the shared response, and
  `ReleaseCurrentAction` after `Execute`.
- `ExecuteAction` (`:2234–2316`): the exact order reallow → override (with
  `CheckDeadException` re-lookup under `GA_NO_DEAD`) → sleep → trace → null-function →
  `ALIVE`/`STOPATTACK` → body → flow control; `!(flags & (AF_IMMEDIATE | AF_BLOCKING))`
  is the same release matrix as upstream's two separate returns.
- `HandleActionOverride` (`:2180–2207`): `!CLEARING_ACTIONOVERRIDE && (!RULES_3ED ||
CurrentActionInterruptible)` is boolean-equivalent to upstream's three-way split
  (truth table checked for all four combinations).

**`displaystring` (the r2175 WIP's sibling action)** — the doubled speech limb is gone:
`ActionLinks.js:681` now makes exactly one `runtime.displayString(target, int0, flags)`
call (`Actions.cpp:1780`), and `resolveSpeech` no longer exists anywhere in `packages/` or
`apps/` (only `test/r1766-wave16-b1.test.js:86,92` asserts its absence). W16-S1-02's fix
holds.

**`JournalLinks.js`** (33 lines, never read by a prior wave) is exact against
`Actions.cpp:3853–3885`: `AddJournalEntry` → `addJournalEntry(int0, int1, int2)`;
`SetQuestDone`/`journalentrydone` → delete + add with `JournalSection.Solved` and `int2`;
`RemoveJournalEntry`/`deletejournalentry`/`erasejournalentry`/`removejournalentry` → delete.
The six name→handler bindings match `GameScript.cpp:500,609,660,770,888,992`.

**The link-table flags I re-checked are right**: `setfaction`/`sethp`/`setteam` are `0`
(`GameScript.cpp:957,968,1003`) and the port registers them through the stat table with
`flags = 0`; `reserved` (action `:898`), `deathmatchposition{area,global,local}`
(`:604–606`) and `resetjoinrequests` (`:900`) are `nullptr` with flags `0` and the port now
binds them to `null` (`ActionLinks.js:7051,7625–7627,7679`), as are the four trigger
`reserved*` (`GameScript.cpp:413–417` ↔ `StatTriggerLinks.js:2966`) — **all nine**.

**The per-handler parameter plumbing is clean.** I generated the instrument wave 16 asked
for: for each of the 550 inline entries in `ActionLinks.js`, the set of
`action.<param>` reads, diffed against the `parameters-><param>` reads of the
`GameScript::` body the oracle's `actionnames[]` row names (629 rows parsed, 515 bodies
resolved). After normalising the C-union aliases (`resRef0`/`variable0`/`string0Parameter`)
and entries that delegate to a named helper, **one** row differed: `displaystringwait`
(W17-S6-04). No `int0`/`int1` swap, no dropped `string1`, no invented `int2` anywhere else.

**Facade dead-wiring — the r2093–r2111 family — is closed at member level.** 225 distinct
`svc.*` member reads across the 147 files, comments stripped; every one resolves to a
`guiScriptSvc()` key (140), a `dialogGuiSvc()` key, one of the 17 `guiGameFamilyFlags()`
booleans, or one of the 278 `PY_BINDINGS` names; and all 64 string aliases in
`PY_BINDINGS` resolve to a real facade member (0 dangling). The six names that are _not_
facade members are supplied by the host bag `apps/game/gui-window.js` (`gc` `:697`,
`getSingleSelection` `:583,681`, `locateActor` `:609`, `dualClass` `:539`, `vars` via
`hudServices`) or are the platform seam of W17-S6-10. The r2093–r2111 fixes are also still
in place at the sites the comments name: `GUIREC.js:279`, `MenuWindow.js:286,306`,
`InventoryCommon.js:456,1268,1280`, `GUICommonWindows.js:197,503,541`, `GUIOPT.js:95`,
`GUIWORLD.js:215`, `GameCheck.js:175`, `GUICommonWindows.js:287`, `GUICommon.js:587`,
`GUISTORE.js:646` all now call the real binding.

**`GUIOPT` fixes (wave-16 S6-01/‑02, closed as `LB-01`) — confirmed fixed.**
`GUIOPTControls.js:117–137` (guard at `:124`) guards the help write on `help != null`, resolves the textarea
through `svc.GetView?.("OPTHELP")` and logs a rule-12 ERROR when it is absent;
`GUIOPTExtra.js:298–312,665–680` call `viewAddAlias(help, "OPTHELP", 0, true)` _before_
`showOptionsDialog` and pass `help: null`; the flat fill goes through
`viewSetBackground(window, new Color(0,0,0,180))` (`:287`), and `GUIScript.js:1847–1860`
turns a `{r,g,b,a}` into `setBackground(null, color)` — the exact shape W16-S6-02 needed.
The r1460 fixture no longer supplies `helpControl: 15`. Residual nit (not filed):
`GUIOPTExtra.js:312,674` still spread `helpControl: ids.help` into the bag, which nothing
reads any more.

**Wave-16 S6 rows re-checked (3 of 7, per the brief's 2–4):**

| Row       | Verdict             | Evidence                                                                                                                                                                                                             |
| --------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W16-S6-03 | **confirmed fixed** | `ActionLinks.js:808–813` now points at `docs/engine/archive/decisions/2026-12-03-to-2026-12-06.md`; that file holds the r1744 S6-02 entry at `:964–976` (the five EE names + `followpath`'s removal)                 |
| W16-S6-04 | **confirmed fixed** | the `VariableLinks.js` `incrementglobal` copy is gone (`:89–91` carries the "lives in ActionLinks.js only" note); the single home is the stat-table row `ActionLinks.js:745–751` with the `(value ?? 0) + int` guard |
| W16-S6-05 | **confirmed fixed** | all nine `nullptr` rows are `null` (`ActionLinks.js:7051,7625–7627,7679`; `StatTriggerLinks.js:2966`) and `executeAction` still logs `Unknown Action:` + swaps in `noAction` (`GameScript.js:638–643`)               |

**Two changes in this window that are correct and should not be "fixed" back**:
`Matching.js:256–268` (a WARNING + `null` where upstream dereferences an unloaded `map2`
unguarded, `Matching.cpp:180`) and `Matching.js:517–519` (the `BitOp::NAND` comment). Both
are marked rule-12 additions.

**Instrument results (whole slice):** `check-oracle-cites` → 21 137 cites, no stale;
`engine-purity` → 0 errors, 0 host-vocabulary warnings in 505 files; `port-depth --check` →
0 drifted, 0 unmeasured; `port-methods --audit` → 1 259/1 259; `check-bare-cites --check` →
32 suspects, of which this slice owns exactly the two overruns filed as W17-S6-06/‑07 (the
rest are `core/GUI/*`, `AreaAnimation`, `Avatars`, `EffectQueue`).

**Confirmed still open, not re-filed:** W15-29 — `Actions.js`/`Triggers.js`/`Objects.js`
(13 lines each) still name `ScriptLinks.js` as the redirect target while the action table
lives in `ActionLinks.js` and the trigger table in `StatTriggerLinks.js` (their own
manifests agree with the stubs, not the tables).

---

## §6 Blind spots

Not claims — these are the places this slice has **not** earned an opinion about.

1. **137 of the 147 GUIScript bodies.** They are import-proven (every named export they
   reference exists), facade-censused (225 `svc.*` members, all supplied), window-pair
   diffed and function-name censused — but a body that reads the wrong _property_ of a
   supplied seam, or the right property in the wrong order, is invisible to all four
   instruments. Wave 16's "78 of 82 unread" stands, re-based on 147.
2. **`GUISTORE.js` (2 257) — ~180 lines read.** The price/steal/donate/rent/identify chains
   (`GetRealPrice`, `DonateGold`, `GetRealCurePrice`, the `SetupItems` slot walk) are the
   densest arithmetic in the slice and were not opened. `W17-S6-08` came from one
   `loadWindow` literal, so more of that file's per-game branches are likely unported.
3. **`InventoryCommon.js` (1 667) — ~30 lines read.** Shares `DisplayItem`/
   `UpdateItemDisplay`/`ConsumeItem`/`ReleaseFamiliar` with `GUIREC`/`GUIMA`; wave 14's
   list called it one of the worst spots and it grew again this window.
4. **`pst/GUIREC.js` (1 708), `iwd2/Feats.js` (684), `iwd2/GUISPL.js` (662),
   `pst/NewLife.js` (661), `pst/FloatMenuWindow.js` (746), `pst/GUIOPT.js` (695),
   `pst/GUIJRNL.js` (551), `pst/GUISAVE.js` (507), `iwd2/Skills.js` (465),
   `iwd2/CharOverview.js` (440), `iwd2/IDLUCommon.js` (424)** — structure and sweeps only.
   The task named these as the priority bodies; I read one of the two `GUIREC`s and none of
   the rest. That is the largest single gap in this slice.
5. **`DualClass.js` (853) and `Spellbook.js` (755)** — one function each. Both changed in
   this window and both are named "hot" in the brief.
6. **~7 700 unread lines of `ActionLinks.js` and ~2 980 of `StatTriggerLinks.js`.** The
   parameter-index instrument grades _which_ parameter a handler reads, not what it does
   with it: a handler that reads `int0` correctly and then applies the wrong opcode, the
   wrong IDS, or the wrong guard is still invisible. Wave 16's blind spot 5 stands, reduced
   by one row.
7. **`ParseBCS.js` (365) and `ParseText.js` (387) bodies** — not re-read this wave (1-line
   and 0-line diffs; wave 16's deep read carried). The text compiler's merged-string cap
   (wave-13 S6-07) and the IDS lookup order were not re-verified.
8. **~2 380 lines of `GSUtils.js`** — the `*Core` bodies (`MoveBetweenAreasCore`,
   `SpellCore`, `AttackCore`, `CreateCreatureCore`, `SetupWishCore`, `TransformItemCore`,
   `PolymorphCopyCore`, `OverrideStatsIDS`) were not opened; only `isInObjectRect`, the
   display/wait site and `getGroup`/`getReaction` were read.
9. **Data-dependent divergences I could not settle without game data.** (a)
   `iwd2/GUIREC.js:239` passes an explicit `GTV.INT` to `tableGetValue` for the `mxspl*`
   cell where upstream uses `GetValue`'s default type; with the default, a `*` cell comes
   back as a truthy string and upstream keeps scanning, while the port's `GTV.INT` yields
   `0` and `:240` breaks. Whether any shipped `mxsplclr`/`mxsplwiz`/`mxsplbrd` has a `*`
   before the last spell level decides if this is observable — I have no fixture. (b) The
   same file's `getECL`/`getFavoredClass` read `races.2da`/`clastext.2da` columns I cannot
   open.
10. **Live behaviour of W17-S6-01/‑02.** Both are argued from code paths, not from a booted
    PST/IWD2 client: I did not confirm that a shipped PST campaign ever sets `EnginInMaze > 0`
    (only that the engine's `EF_CREATEMAZE` path reaches the throwing limb), nor that an
    IWD2 level-up that grants no ability point is reachable before the Enemy window's own
    script runs. A two-line harness each would settle them.
11. **`ScriptedAnimation.js`** is outside this slice (S5/S6 boundary) and remains unread by
    any wave.

---

## §7 Deep-read round 2

A bounded second pass, aimed at the six bodies §6 named as the most expensive gap. §1–§6 are unchanged
apart from the pointer line added to §1; this section is additive. Depth vocabulary as in §2.

| body                            | lines | read this round                                                                                                                                                                                                                                                                                 | oracle read                                                                                     |
| ------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GUIScripts/GUISTORE.js`        | 2 257 | targeted: the transaction spine and pane dispatch — `:425–470` (steal), `:508–524`, `:640–650`, `:885–975` (shopping redraw), `:1676–1700` (donate), `:2175–2190`, plus round 1's `:75`, `:245`, `:700–714`, `:783–786`, `:812`, `:880–890`, `:938`, `:963`, `:1051`, `:2051–2140` — ≈300 lines | `GUISTORE.py` `:565–575`, `:1035–1055`, `:1228–1250`, `:1575–1660`, `:1802–1835`, `:1935–1994`  |
| `GUIScripts/InventoryCommon.js` | 1 667 | targeted: `updateInventorySlot` **in full** (`:1410–1504`), the right-button chain (`:995–1070`), the `itemFunction`/table seams (`:930–965`, `:1130–1170`), `openItemWindow`/`dialogItemWindow` (`:1262–1285`), the combat-refusal arm (`:441–470`) — ≈260 lines                               | `InventoryCommon.py` `:1060–1153` **in full**, `:457–528`, `:872–878`, `:953–968`, `:1175–1192` |
| `GUIScripts/iwd2/GUIREC.js`     | 1 932 | the level-up core: `finishLevelUp` (`:633–700`), `handleSpecFlagExclusion` (`:712–760`), `lunetPress` (`:765–805`), `openLevelUpWindow` head (`:805–830`) — ≈200 lines                                                                                                                          | `iwd2/GUIREC.py` `:1266–1320`, `:1400–1490`                                                     |
| `GUIScripts/pst/GUIREC.js`      | 1 708 | structure, `levelsGained` (`:593–620`), `openLevelUpWindow` head (`:620–660`), `getNextLevelExp` (`:1116–1127`) — ≈120 lines                                                                                                                                                                    | `pst/GUIREC.py` `:420–450`                                                                      |
| `GUIScripts/iwd2/Feats.js`      | 684   | `nextPress` + the `Check_*` callbacks (`:520–620`) — ≈100 lines                                                                                                                                                                                                                                 | `iwd2/Feats.py` `:383–437`                                                                      |
| `GUIScripts/iwd2/GUISPL.js`     | 662   | `openSpellBookSpellInfoWindow` **in full** (`:455–511`)                                                                                                                                                                                                                                         | `iwd2/GUISPL.py` `:261–297`                                                                     |

Two whole-tree mechanical sweeps ride along (§7.3). Nothing was executed: no test run, no boot, no soak.

_Tree note: between rounds the WIP §1 describes was committed as `6e79864a`; `git diff --stat
44c07ab9..HEAD` touches only `core/GUI/GameControl.js`, `core/Scriptable/Scriptable.js`, four tests and
the docs/manifest, i.e. nothing in this slice, so every §1–§6 cite still resolves on the round-2 tree._

### §7.1 Findings

| #         | Sev    | Kind   | Port (file:line)                                     | Oracle cite                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                             | Conf. |
| --------- | ------ | ------ | ---------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W17-S6-11 | **P2** | DEAD   | `GUIScripts/pst/FloatMenuWindow.js:84`, `:181–188`   | `GUIScripts/pst/FloatMenuWindow.py:22`, `:83`                | The PST wheel's records press is refused — `"PST's GUIREC is not ported yet (records press refused)"` — although `pst/GUIREC.js` is a 1 708-line port whose `openRecordsWindow` is **imported in this very file at `:84` and never called**. `DoSingleAction` is upstream's only caller of `GUIREC.OpenRecordsWindow()` (`grep -rn "GUIREC\." GUIScripts/pst/*.py` → `FloatMenuWindow.py:83` alone), so the whole PST record sheet is unreachable at runtime: a ported module with no live entry point.                                                                                                                                         | `pst/FloatMenuWindow.js:84` (unused import), `:172` (stale doc), `:181–188` (branch + WARNING + `return undefined`); `pst/GUIREC.js:402–412`; oracle `pst/FloatMenuWindow.py:22` (import) and `:83` (the call)                                                                                                                                                                                       | high  |
| W17-S6-12 | **P2** | PARITY | `GUIScripts/LUCommon.js:134–140` (branch `:136–139`) | `GUIScripts/LUCommon.py:155–162`, `:181–186`                 | `_SetupLevels` refuses `IDLUCommon.Levels` for IWD2 ("…is not ported") and falls back to the BG2 triple `IE_LEVEL`/`IE_LEVEL2`/`IE_LEVEL3`. The array the refusal calls unported exists — `iwd2/IDLUCommon.js:219–231` `LEVELS`, the exact 11-stat list of `IDLUCommon.py:22–24` — and the port's own `iwd2/GUIREC.js:651` already reads it. Every IWD2 caller of `setupSavingThrows`/`setupThaco`/`setupLore`/`setupHP` (`:174`, `:227`, `:273–274`) therefore computes from the wrong per-class levels, and `getAllClasses(levels)` (`:128–130`, used at `:164`) derives the class ids from the same wrong array.                             | port `LUCommon.js:133` (doc), `:136–140`; callers `:172`, `:225`, `:249`, `:270`; `iwd2/IDLUCommon.js:219–231`; `iwd2/GUIREC.js:651`; oracle `LUCommon.py:158–160` (`import IDLUCommon; Levels = IDLUCommon.Levels`), `:181–186`; no import cycle (`iwd2/IDLUCommon.js:13–29` does not import `LUCommon.js`)                                                                                         | high  |
| W17-S6-13 | **P2** | BUG    | `GUIScripts/LUProfsSelection.js:138–151`             | `GUIScripts/LUProfsSelection.py:168–173`, `:228–231`         | `profsColumnOf` gates upstream's IWD1/BG1 `clasweap.2da` branch on the _table's existence_ instead of `GameCheck.IsIWD1() or GameCheck.IsBG1()`, and when taken answers `weapprof.getColumnIndex(className)` where upstream answers `ClassWeaponsTable.GetRowIndex(ClassName)`. ToB/BG2:EE ship `clasweap.2da` (IESDP file lists), so on the port's primary target the branch fires, the kit column (`KitList.PROFICIENCY`, `:159`) is skipped, and kitted PCs get their base class's proficiency ceilings/budget — the exact bug the doc block above (`:129–136`) claims to have fixed — plus a WARNING that calls a tracked feature unported. | port `:139` (`classColumn`), `:140` (existence probe), `:142` (second load), `:150` (`return classColumn`), `:159–166`; oracle `:170–173` (`if ClassWeaponsTable: ProfsColumn = ClassWeaponsTable.GetRowIndex`), `:228–231`; data layout `_blobs_/iesdp-master/files/2da/2da_tob/index.htm:47`, `2da_bgee/index.htm:72`, `2da_iwd2/index.htm:42`; reachable from `LevelUp.js:264` and `GUICG9.js:44` | med   |
| W17-S6-14 | **P3** | DEAD   | `GUIScripts/GUIPortraitCommon.js:141–143`            | `GUIScripts/GUIPortraitCommon.py:78–80`                      | The IWD2 arm of `OnLoad` logs "IWD2 CharOverview is not ported"; upstream runs `import CharOverview; CharOverview.PositionCharGenWin(AppearanceWindow)`, and the port has exactly that at `iwd2/CharOverview.js:73–84`. IWD2's appearance page is left wherever the pack placed it. (The BG2 arm above is correct: `CharGenCommon.positionCharGenWin(window, charGenWindow, yOffset, xOffset)` `CharGenCommon.js:53–58` matches the Python default-argument signature, so `(AppearanceWindow, undefined, -6)` is the `-6` yOffset.)                                                                                                             | port `:138–143`; `iwd2/CharOverview.js:73`; oracle `:72–80`                                                                                                                                                                                                                                                                                                                                          | high  |
| W17-S6-15 | **P3** | DEAD   | `GUIScripts/ActionsWindow.js:1092–1100`              | `GUIScripts/ActionsWindow.py:1193–1199`                      | The IWD2 arm of the action bar's spell right-click refuses ("GUISPL.OpenSpellBookSpellInfoWindow is not ported"). The function exists (`iwd2/GUISPL.js:466–511`) and is a line-for-line port of `GUISPL.py:261–297`, _including_ the `btn.VarName == "ActionBar"` arm (`:490–491`) that upstream feeds from the fake button it builds on the spot.                                                                                                                                                                                                                                                                                              | port `:1092–1100`; `iwd2/GUISPL.js:466`, `:490–491`; oracle `ActionsWindow.py:1193–1199` (`btn.VarName = "ActionBar"; btn.SpellRef = spellRef`), `iwd2/GUISPL.py:278–279`                                                                                                                                                                                                                            | high  |
| W17-S6-16 | **P3** | BUG    | `GUIScripts/GUISTORE.js:963`                         | `GUIScripts/GUISTORE.py:1237–1243`                           | The shopping pane's backpack/full indicator is `slots.every(([, entry]) => entry) ? PRESSED : LOCKED` where `slots = GetSlots(pc, SLOT.INVENTORY)` — default flag `1` = **filled** slots only, each paired with its own item, so the predicate is always true and the button is permanently PRESSED. Upstream counts the _empty_ slots (`GetSlots(…, -1)`) and presses only at zero. Same file, same law, done right in the steal pane two lines from an explicit cite.                                                                                                                                                                         | port `:902–905` (`slots`), `:963`; contrast `:519–524` (steal pane, `-1`, comment names `:1239`); binding `plugins/GUIScript/GUIScript.js:1211–1215` (`flag <0 empty, 0 all, >0 filled (default)`), `GUIScript.cpp:8993–9050`; `ButtonState.PRESSED = 1`, `LOCKED = 4` (`core/GUI/Button.js:79`, `:82`); oracle `:1237–1243`, `:1623–1630`                                                           | high  |
| W17-S6-17 | **P3** | PARITY | `GUIScripts/GUISTORE.js:440`                         | `GUIScripts/GUISTORE.py:568–569`, `:1041–1042`, `:1584–1592` | `steal` passes the **absolute** store index (`store.items.indexOf(selected)`) while upstream binds `SetVarAssoc("LeftIndex", i)` to the scrolled _page row_ and `StealPressed` then uses that value raw — while `SelectSteal` is the arm that adds `LeftTopIndex`. Upstream therefore steals the wrong item whenever the left list is scrolled; the port silently fixes it and notes it nowhere (the surrounding comments document the sound, the close-on-fail law and the skill comparison, not this). Either the fix gets a deviation note or the quirk gets reproduced; today it is an undocumented behaviour change.                       | port `:440` (the store-side law lives in `core/StoreSession.js:505–518`, out of this slice); oracle `:568–569` (`Button.SetVarAssoc("LeftIndex", i)`), `:1041–1042` (`SelectSteal`: `btn.Value + LeftTopIndex`), `:1584–1592` (`LeftIndex = GetVar("LeftIndex")` → `ChangeStoreItem(pc, LeftIndex, SHOP_STEAL)`)                                                                                     | med   |
| W17-S6-18 | **P3** | PARITY | `GUIScripts/GUISTORE.js:1682–1688`                   | `GUIScripts/GUISTORE.py:1813`, `:1822`                       | The donation field is clamped to the party's gold and the text field rewritten. Upstream `DonateGold` reads `int("0"+Field.QueryText())` and does `GameSetPartyGold(GameGetPartyGold()-donation)` with no clamp, so a typed overdraft is honoured (and drives the party negative). A defensible guard — but a behaviour change with no deviation note, unlike `RS-4`/`RT-2…RT-4` documented in the same file.                                                                                                                                                                                                                                   | port `:1678–1688`; oracle `:1813` (parse), `:1822` (subtract)                                                                                                                                                                                                                                                                                                                                        | high  |
| W17-S6-19 | **P3** | STALE  | `GUIScripts/iwd2/Feats.js:538–540`                   | `GUIScripts/iwd2/Feats.py:412–413`                           | The `nextPress` doc block still says the level-up "opens the spells window, which is not ported yet (`:413`)"; the body at `:585` calls `setupSpellsWindow` (imported `:29`) and `iwd2/Spells.js:36` is a full port whose own header cites `Spells.py:19–72`. Doc-only lie, no behaviour change — but it is the same truthfulness debt as `W17-S6-05`.                                                                                                                                                                                                                                                                                          | port `:29`, `:538–540`, `:585`; `iwd2/Spells.js:36`; oracle `iwd2/Feats.py:412–413`                                                                                                                                                                                                                                                                                                                  | high  |

Counts (new rows): **0 P0 · 0 P1 · 3 P2 · 6 P3**; kinds `DEAD` 3 · `PARITY` 3 · `BUG` 2 · `STALE` 1.
Slice totals with §1–§6: **0 P0 · 0 P1 · 5 P2 · 14 P3**.

### §7.2 Confirmations of rows already filed (no new row)

- **W17-S6-01 (`pst/Maze` Python table API) — confirmed, family closed.** The sweep in §7.3(3) finds 16
  occurrences of the six Python-only `Table` methods in all 147 files, 7 of them real calls, and all 7 are
  `pst/Maze.js:135,138,139,140–143`. Nothing else in the tree calls them.
- **W17-S6-02 (`iwd2` Enemy window) — shape confirmed; four siblings now filed.** The refusal is
  `iwd2/GUIREC.js:795–800` (`lunetPress`'s else arm) under the stale doc `:769`; `iwd2/Enemy.js:111`
  `openEnemyWindow` is imported and called by `iwd2/Abilities.js:20,375` but the module is absent from the
  `boot.js:624–712` table. The same "module exists, caller refuses" shape recurs at `pst/FloatMenuWindow`
  (`-11`), `LUCommon` (`-12`), `GUIPortraitCommon` (`-14`) and `ActionsWindow` (`-15`).
- **W17-S5-01 (`GemRB.UseItem` throws) — confirmed from this slice, and it is five call sites, not two.**
  `InventoryCommon.js:1009` (drink/consume, `header 0`, `force 5` — upstream's consume arm at
  `InventoryCommon.py:492–496` handing off to `ConsumeItem`, `:872–878`) and `:1060` (release familiar, strref 4373) are the two S5 names; the
  siblings are `pst/FloatMenuWindow.js:158` (quick item, `floatMenuSelected + 21`), `ActionsWindow.js:283`
  (quick item, slot `-2`) and `:1258` (equipment, slot `-1`). The root is unchanged: `useItem`
  (`plugins/GUIScript/GUIScript.js:614`) reads `gs.gameControl` at `:615` and dereferences it at `:653`
  (SELF), `:657` (NONE), `:661/669/672` (area/crea/dead), while no facade member named `gameControl` exists
  (`grep -n "\.gameControl *=" boot.js` → nothing; the only `gameControl` inside `:5937–6442` is an argument
  of `interfaceSetCutSceneMode` at `:6341`). The `?.` at three of the five sites does not help — `UseItem`
  _is_ defined, it throws. The `Empty slot used?` early return (`:644`) means only a slot with a real item
  crashes, i.e. exactly the case a player triggers.
- `W17-S6-05/-06/-07` are citation rows checked by the instruments, not re-read this round.

### §7.3 Mechanical sweeps (read-only scripts, outside the tree)

1. **Facade/bag member census over all 147 GUIScripts — 0 unsupplied names.** 227 distinct member names
   read off `svc`/`gs`/`GUIEnv`/`bag`/`ctx`/`env`/`api` (comments stripped) against the five supplier sets:
   the facade `boot.js:5937–6442`, the dialog service `:5654–5826` (its `...guiGameFamilyFlags()` at
   `:5820` supplies the 17 family predicates), `PY_BINDINGS`
   (`plugins/GUIScript/GUIScript.js:2896–4712`), the `guiScript` bag behind `svc.gs` (`boot.js:6183` →
   `:6670–6690`) and the host bag (`apps/game/gui-window.js:477–718`). Twelve apparent misses were each
   traced and dismissed: `itemTypes`/`resolveEffect` live on `svc.gs` (`boot.js:6683`, `:6687`); `setColor`
   is the caller-supplied `ctx` (`iwd2/GUIINV.js:312`, `pst/GUIINV.js:303`, `Container.js:104–108`); the
   five family flags come from `guiGameFamilyFlags()`; `gc`/`vars`/`locateActor` are host-bag keys
   (`gui-window.js:697`, `:583`, `:609`); `pressButton` is a local object (`ActionsWindow.js:1478–1491`).
   **Limits:** name-level only (a supplied name with the wrong _shape_ is invisible), one nesting level
   (`svc.gs.x` checked, `svc.gs.x.y` not), and the dynamic `svc[name]` in `Console.js:44` is outside it.
2. **Named-import census — 0 unresolved.** 147 files, 1 514 `import {…} from` statements, 2 446 named
   bindings, resolved against every `.js` under `packages/engine/src`: no file imports a name its target does
   not export, and no relative specifier is dangling.
3. **Python-only `Table` methods (`GetValue`/`GetRowCount`/`GetRowName`/`GetColumnName`/`GetColumnCount`/
   `FindValue`) — 16 hits, 7 real calls, all `pst/Maze.js`.** The other 9 are prose (`Spellbook.js:398`,
   `LUCommon.js:25`, `DualClass.js:64,80`, `CharGenCommon.js:90`, `InventoryCommon.js:767`,
   `pst/GUIREC.js:560`, `pst/GUIINV.js:19,244`).
4. **`"not ported"` sweep — 19 hits.** 10 are legitimate: the `bg1/` chargen modules have no port in the
   tree (`GUICG13.js:39,54`, `GUICG4.js:245,340`, `GUIPortraitCommon.js:183,293`,
   `LUSpellSelection.js:81,86`), and two are dynamic/data guards (`LUProfsSelection.js:204`,
   `GUISTORE.js:320` — all seven store tabs are ported, so `:320` can only catch an unknown service name).
   The other 9 are false: 7 code paths (`iwd2/GUIREC.js:799` = W17-S6-02, `LUCommon.js:139` = `-12`,
   `LUProfsSelection.js:147` = `-13`, `GUIPortraitCommon.js:142` = `-14`, `ActionsWindow.js:1097` = `-15`,
   `pst/FloatMenuWindow.js:186` = `-11`) and 3 doc lines (`LUCommon.js:133`, `pst/FloatMenuWindow.js:172`,
   `iwd2/Feats.js:540` = `-19`).

### §7.4 Detail (the three P2)

**W17-S6-11 — the PST record sheet has no live entry point.** `pst/FloatMenuWindow.js:84` imports
`openRecordsWindow` from `./GUIREC.js`; the only other occurrence of that name in the file is the comment at
`:182`, and the branch at `:181–188` logs and returns. `pst/GUIREC.js:402–412` is a real loader
(`createTopWinLoader` over `WINDOW_ID`, an `initRecordsWindow` and an `updateRecordsWindow`), not a stub.
Upstream `pst/FloatMenuWindow.py:83` is the sole consumer of `GUIREC.OpenRecordsWindow()` in the whole
`pst/` tree, so nothing else can reach the sheet — the module is dead weight and the feature is absent.
Unlike W17-S6-02 this cannot be excused as "reachable another way".

**W17-S6-12 — IWD2 level-up arithmetic reads the wrong stats.** `LUCommon.setupLevels` is the port of
`_SetupLevels`, the funnel behind `setupSavingThrows` (`LUCommon.js:172`), `setupThaco` (`:225`),
`setupLore` (`:249`) and `setupHP` (`:270`) — i.e. every stat an IWD2 level-up grants. Upstream's
`if not Level:` arm swaps in `IDLUCommon.Levels` for IWD2 before reading the stats
(`LUCommon.py:158–160`); the port swaps in nothing and logs. `LEVELS` is present
(`iwd2/IDLUCommon.js:219–231`, comment "IDLUCommon.py:22–24 — the per-class level stats") and is already used
by `iwd2/GUIREC.finishLevelUp` (`:651`) and `iwd2/Spells.js`, so the refusal is not a layering necessity:
`iwd2/IDLUCommon.js` does not import `LUCommon.js`, so a direct import would not even cycle. Consequence: a
level-up reads the _BG2_ level stats instead of IWD2's per-class ones, and `getAllClasses(levels)` turns the
wrong non-zero entries into class ids for `handleSpecFlagExclusion` and the THAC0/HP tables.

**W17-S6-13 — the proficiency column on BG2/EE.** `profsColumnOf` is reached from `setupProfsWindow`'s row
builder (`LUProfsSelection.js:100`), i.e. from `LevelUp.js:264` (level-up page) and `GUICG9.js:44` (chargen
page). Upstream's gate is a _game-family_ test (`IsIWD1() or IsBG1()`, `:170–171`) even though the table
exists elsewhere; the port's gate is `gameData.loadTable("clasweap")` (`:140`), and `clasweap.2da` is part of
the ToB/BG2:EE 2DA sets (`_blobs_/iesdp-master/files/2da/2da_tob/index.htm:47`,
`2da_bgee/index.htm:72`) — so on the port's primary target the arm fires with `row >= 0`, logs "not ported",
and answers the class column. The kit column at `:159` (`KitList.PROFICIENCY`) is then unreachable for every
BG2 kitted single-class PC, which is the regression the doc block at `:129–136` says was fixed. Reachability
of the _data_ is the only soft link (conf `med`): a BG2 install without `clasweap.2da` would fall through to
the correct kit arm.

### §7.5 Remaining blind spot

Still unread, and now the honest top of the list: **`GUISTORE.js` ≈1 950 of 2 257 lines** (the
bag/identify/heal/rumour window constructors, `:1000–1500` and `:1740–2050`, were not opened — only their
strrefs and guards were checked in round 1), **`InventoryCommon.js` ≈1 400 of 1 667** (the PST personalization
helper `:1178–1200`, the amount window `:631–750`, the slot map `:1507–1642`, `onDragItem`'s body `:441–530`),
**`iwd2/GUIREC.js` ≈1 730 of 1 932** (everything outside the level-up core, incl. `displayGeneral`
`:996–1600`), **`pst/GUIREC.js` ≈1 590 of 1 708** (the whole page layout, `acceptLevelUp`, the specialisation
bonuses), **`iwd2/Feats.js` ≈580 of 684** and **`iwd2/GUISPL.js` ≈600 of 662**, plus **137 GUIScript files
with no body read at all** (`pst/NewLife`, `pst/GUIOPT`, `pst/GUIJRNL`, `pst/GUISAVE`, `iwd2/Skills`,
`iwd2/CharOverview`, `iwd2/IDLUCommon`, `DualClass`, `Spellbook`, `GUISTORE`'s siblings …). Three concrete
leads for the next round, each a decided-looking divergence I could not settle without either game data or a
boot: (a) `iwd2/GUIREC.js:732` indexes `LEVELS[lucls - 1]` — Python's `Levels[-1]` wraps to the _last_ entry
while JS answers `undefined` when `lucls === 0` (`GetVar("LUKitJustSet")` returning 0 on a monk/paladin
actor); (b) `iwd2/GUIREC.finishLevelUp` nests the class-level write inside the BAB-table `else`
(`iwd2/GUIREC.js:685–693`) whereas `GUIREC.py:1477` writes it unconditionally; (c) the `iwd2/GUIREC.js:239`
`GTV.INT` vs `GetValue` default question already open in §6 item 9. None of the three is a finding until the
reachability question is answered.
