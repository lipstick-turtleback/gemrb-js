# S3 — Scriptable entities, dialog/journal/display, chargen & progression, DLG + CRE importers (wave 18)

Date: 2026-12-08 · Branch `truthfulness-sweep` · Tree `c2a0dbe5` (r2199), **working tree clean** for
every audited file (`git status --porcelain` shows only the untracked
`docs/engine/archive/audits/audit-parity-wave18-2026-12-08/` report directory) · Auditor: slice S3
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only, never edited). All oracle cites are
relative to that `gemrb/` directory; all port cites are relative to `packages/engine/src/`.

**Scope owned by this slice** (nothing else was audited):

| #   | Engine file                                                                       | Oracle twin(s)                                                         |
| --- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | `core/Scriptable/Actor.js` (11 471)                                               | `core/Scriptable/Actor.cpp` 11 904 + `.h`                              |
| 2   | `core/Scriptable/Scriptable.js` (1 997)                                           | `core/Scriptable/Scriptable.cpp` 1 687 + `.h`                          |
| 3   | `core/Scriptable/Movable.js` (864)                                                | `core/Scriptable/Movable.cpp` 993 + `.h`                               |
| 4   | `core/Scriptable/Door.js` (492)                                                   | `core/Scriptable/Door.cpp` 388 + `.h`                                  |
| 5   | `core/Scriptable/Container.js` (214)                                              | `core/Scriptable/Container.cpp` 180 + `.h`                             |
| 6   | `core/Scriptable/InfoPoint.js` (287)                                              | `core/Scriptable/InfoPoint.cpp` 260 + `.h`                             |
| 7   | `core/Scriptable/Highlightable.js` (453)                                          | `core/Scriptable/Highlightable.cpp` 319 + `.h`                         |
| 8   | `core/Scriptable/Selectable.js` (125)                                             | `core/Scriptable/Selectable.cpp` 118 + `.h`                            |
| 9   | `core/Scriptable/OverHeadText.js` (269)                                           | `core/Scriptable/OverHeadText.cpp` 199 + `.h`                          |
| 10  | `core/Scriptable/CombatInfo.js` (379)                                             | `core/Scriptable/CombatInfo.cpp` 325 + `.h`                            |
| 11  | `core/Scriptable/PCStatStruct.js` (391)                                           | `core/Scriptable/PCStatStruct.cpp` 274 + `.h`                          |
| 12  | `core/Scriptable/TileObject.js` (42)                                              | `core/Scriptable/TileObject.cpp` 37 + `.h`                             |
| 13  | `core/Dialog.js` (51)                                                             | `core/Dialog.cpp` 55 + `.h`                                            |
| 14  | `core/DialogHandler.js` (516)                                                     | `core/DialogHandler.cpp` 519 + `.h`                                    |
| 15  | `core/DialogMgr.js` (31)                                                          | `core/DialogMgr.h` 22                                                  |
| 16  | `core/DisplayMessage.js` (440)                                                    | `core/DisplayMessage.cpp` 402 + `.h`                                   |
| 17  | `core/StringMgr.js` (78)                                                          | `core/StringMgr.h` 70 (header-only, all pure virtual)                  |
| 18  | `core/Journal.js` (146)                                                           | fold of `core/Game.cpp:1009–1127` (no `Journal.cpp`)                   |
| 19  | `core/CharGen.js` (1 059)                                                         | folds of `GUIScripts/{bg1/GUICG2,bg1/GUICG4,bg2/CharGen*,LUCommon}.py` |
| 20  | `core/LevelUp.js` (478)                                                           | fold of `GUIScripts/{LevelUp,LUCommon}.py`                             |
| 21  | `core/Paperdoll.js` (88)                                                          | `core/CharAnimations.cpp:2930–2986` + `core/Interface.h:643–662,400`   |
| 22  | `core/PolymorphCache.js` (22)                                                     | `core/PolymorphCache.h` 19                                             |
| 23  | `core/CombatDetails.js` (117)                                                     | `plugins/GUIScript/GUIScript.cpp:12089–12179` (GemRB.GetCombatDetails) |
| 24  | `plugins/DLGImporter/DLGImporter.js` (416)                                        | `plugins/DLGImporter/DLGImporter.cpp` 362 + `.h`                       |
| 25  | `plugins/CREImporter/CREImporter.js` (1 413)                                      | `plugins/CREImporter/CREImporter.cpp` 2 793 + `.h`                     |
| 26  | `core/GameData.js` — **only** the stat/derived-stat law the Actor call path reads | `core/GameData.cpp:858–933`, `core/Interface.cpp`                      |

Read-only instruments run (all with `node --max-old-space-size=1024`): `scripts/port-methods.mjs
--audit` → **1 259/1 259 present, 0 missing**; `scripts/check-oracle-cites.mjs` → 21 326 cites,
7 875 named, **0 off their definition (170 inside a branch — accepted)**, "no stale cites";
`scripts/check-bare-cites.mjs --check` → 6 752 bare spans, 29 suspects (ceiling 29), none of them in
an S3 file; `scripts/port-depth.mjs --check` → 0 drifted. Plus `git diff 44c07ab9..HEAD` for the
slice. **No test suite and no soak script was run** (rule 22). The only file written is this report;
analysis scratch lived in `/tmp/s3diff.txt` and in shell one-liners, so `grb-tmp/audit18/` stays
empty on my account.

---

## §1 Verdict

This slice is a **faithful port of a faithful port's neighbourhood**: every file in scope has a
same-named oracle twin (three folds have no `.cpp` upstream — `Journal`, `CharGen`, `LevelUp` — and
one is a header-only abstract base, `StringMgr`), no method is missing, and the four wave-17 rows
in it are all confirmed fixed.

This wave I closed the six highest-risk blind spots wave 17 left: `PerformAttack`
(`Actor.cpp:7353–7668`), the whole to-hit/defense cluster (`GetToHit`, `GetTHAbilityBonus`,
`GetDefense`, `GetCombatDetails`, `GetProficiencyBonus`, `MeleePenalty`, `SetBaseAPRandAB`,
`GetNumberOfAttacks`, `GetStyleExtraAPR`), the item/charge cluster (`UseItem`, `ChargeItem`,
`TryUsingMagicDevice`, `Rest`, `RestoreSpellLevel`), the HP `pcf_*` cluster plus the full
`post_change_functions` census, `Movable::DoStep`, `OverHeadMsg::Draw`, and the CRE **writer**
(which is on the save path and had never been read). **Every one of them is faithful**, including
the C-arithmetic corners (`Math.imul` in the hurt-cry crossing, `>>> 0` on `gameTime - roundStart`,
sub-pixel step fractions, the `ieByte` APR fold and the three-arm flag mask).

The dominant failure class is **truthfulness debt around fixed rows**, not behaviour: two of the four
rows are stale/mis-ranged _claims_ (a doc block still calling a repaired method "known divergent",
and two off-by-half-a-dozen header spans), and the two behaviour rows are both **silent seam
defaults** on narrow paths (an unsupplied `isBG2OrEE` flipping a reactivation onto the BG1 law; a
dropped upstream `DEBUG` line on the actor→CRE save path).

**0 P0 · 0 P1 · 0 P2 · 4 P3.** Residual risk is no longer in the combat/dialog/import core; it is in
the CRE effect serializer (`putEffectV1/V2`, 264-byte records), the `CharGen.initActorTables` fold
(600 oracle lines), and the V1.2/V2.2 layouts, none of which this wave or any prior one has read
end-to-end (§6).

---

## §2 Coverage

Depth: `deep` = read against the oracle branch by branch **this wave**; `medium` = key limbs
compared, rest triaged; `mechanical` = census/cite/diff only — **not** declared clean.

| #   | Engine file                     | Oracle                                                    | Method census                                                                        | Depth this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Result                                            |
| --- | ------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 1   | `Actor.js`                      | `Actor.cpp` + `.h`                                        | 290/290 (`port-methods`); 51-slot `post_change_functions` census re-derived by index | **deep** on 22 methods: `performAttack` (`:8019–8363` vs `Actor.cpp:7353–7668`), `getCombatDetails` (`:6561–6622` vs `:6985–7058`), `getProficiencyBonus` (`:6938–7030` vs `:6890–6983`), `getToHit` (`:2353–2423` vs `:7070–7151`), `getTHAbilityBonus` (`:2306–2350` vs `:7153–7205`), `meleePenalty` (`:2425–2432` vs `:7062–7067`), `getDefense` (`:4690–4774` vs `:7219–7322`), `setBaseAPRandAB` (`:9329–9374` vs `:6731–6778`), `bAB2APR` (vs `:6779–6809`), `getNumberOfAttacks` (`:2242–2269` vs `:6689–6715`), `getStyleExtraAPR` (`:7304–7333` vs `:3015–3045`), `useItem` (`:10642–10736` vs `:9819–9922`), `chargeItem` (`:5407–5460` vs `:9924–9967`), `tryUsingMagicDevice` (`:10073–10105` vs `:9441–9485`), `rest` (`:1546–1580` vs `:9315–9357`), `restoreSpellLevel` (`:9163–9183` vs `:9290–9313`), `shouldStopAttack` (`:9890–9893` vs `:8476–8479`), `pcf_hitpoint`/`pcf_maxhitpoint`/`pcf_minhitpoint`/`pcf_stat`/`pcf_stat_con` (`:10924–10969`, `:11016–11031`, `:11076–11086` vs `:1145–1251`), `deathVariable`+its three call sites; **medium** the PCF registry wiring (`:4911–4931`, `PCF_NAMES`, `PCF_FUNCTIONS`, `levelChangePCFs`) | 1 finding (`-01`)                                 |
| 2   | `Scriptable.js`                 | `Scriptable.cpp` + `.h`                                   | 64/64                                                                                | **medium**: `addActionString`/`addAction`/`addActionInFront` after r2177's WIP commit (`:790–860`), the only behavioural churn since r2175 (+29/−…)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | no finding; wave-16/17 read holds                 |
| 3   | `Movable.js`                    | `Movable.cpp` + `.h`                                      | 27/27                                                                                | **deep**: `doStep` (`:525–648` vs `Movable.cpp:319–540`) limb for limb — scheduler take/abandon, node-skip loop, sub-pixel `exactX/exactY` ↔ `moveX/stepFraction` identity, zero-delta abandon, modal check, lookahead clamp, near-goal abandon vs "HELD", bump/backoff, 4-corner wall probe, search-map paint, orientation, `AdvancePastReachedStep`; `#findCollision` (`:650–671` vs `:424–432`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | no finding (missing DEBUG traces = open **MV-1**) |
| 4   | `Door.js`                       | `Door.cpp` + `.h`                                         | 23/23                                                                                | mechanical + diff (2 lines: metadata)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | no finding                                        |
| 5   | `Container.js`                  | `Container.cpp` + `.h`                                    | 13/13                                                                                | mechanical + diff (1 line: metadata)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | no finding                                        |
| 6   | `InfoPoint.js`                  | `InfoPoint.cpp` + `.h`                                    | 12/12                                                                                | mechanical + diff (2 lines: cite)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | no finding                                        |
| 7   | `Highlightable.js`              | `Highlightable.cpp` + `.h`                                | 12/12                                                                                | mechanical + diff (2 lines: cite)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | no finding                                        |
| 8   | `Selectable.js`                 | `Selectable.cpp` + `.h`                                   | 9/9                                                                                  | mechanical + diff (4 lines: cites)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | no finding                                        |
| 9   | `OverHeadText.js`               | `OverHeadText.cpp` + `.h`                                 | 6/6                                                                                  | **deep**: `OverHeadMsg.draw` (`:48–114` vs `OverHeadText.cpp:131–197`) — delay/`ticks2Ms`, the three default colours, the too-early/expired/fade ladder, the `Region(p - Point(100,h) - vp.origin, 200×400)` math, the scroll mutation, the `RULES_3ED ‖ HAS_EE_EFFECTS` background (`StringSize`→expand 3→recentre), `Print(CENTER                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | TOP)`                                             | no finding; wave-17 §6 item 6 closed |
| 10  | `CombatInfo.js`                 | `CombatInfo.cpp` + `.h`                                   | 23/23                                                                                | **deep** (all 379 lines) vs `CombatInfo.cpp:21–323`: `SetBonusInternal`'s three `mod` arms incl. the `(cur<0)^(bon<0)` XOR, `imul`+`trunc` percent, the `error()` FATAL; both `RefreshTotal` mirrors; `ResetAll` keeping base/natural; `SetGenericBonus(cumulative)`; `GetTotalForAttackNum`; both `HandleFxBonus` arms; both `dump`s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | no finding                                        |
| 11  | `PCStatStruct.js`               | `PCStatStruct.cpp` + `.h`                                 | 10/10                                                                                | mechanical (wave-16 re-anchored all cites; unchanged since r2175)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | no finding                                        |
| 12  | `TileObject.js`                 | `TileObject.cpp` + `.h`                                   | 3/3                                                                                  | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | no finding                                        |
| 13  | `Dialog.js`                     | `Dialog.cpp` + `.h`                                       | 3/3                                                                                  | mechanical + diff (unchanged since r2175; wave-17 deep read stands)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | no finding                                        |
| 14  | `DialogHandler.js`              | `DialogHandler.cpp` + `.h`                                | 14 defs, 0 missing                                                                   | **medium**: diff only — the two changed lines are the `:167`→`:168` cite fix (verified below); wave-17 read all 516 lines vs all 17 oracle definitions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | no finding                                        |
| 15  | `DialogMgr.js`                  | `DialogMgr.h`                                             | 2/2                                                                                  | mechanical (unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | no finding                                        |
| 16  | `DisplayMessage.js`             | `DisplayMessage.cpp` + `.h`                               | 21/21                                                                                | **medium**: unchanged since r2175; re-verified the three methods `tryUsingMagicDevice` calls (`displayRollStringName` `:432`, `displayStringNameRef` `:314`, `displayStringName` `:301`) exist and route through `services.getString`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | no finding                                        |
| 17  | `StringMgr.js`                  | `StringMgr.h`                                             | 8 methods vs 8 pure virtuals                                                         | **deep** (all 78 lines) vs `StringMgr.h:27–66`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1 cite finding (`-04`)                            |
| 18  | `Journal.js`                    | `Game.cpp:1009–1127`                                      | 7 vs 6                                                                               | mechanical (unchanged since r2175)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | no finding (wave-17 deep)                         |
| 19  | `CharGen.js`                    | the chargen/`LUCommon` folds                              | fold                                                                                 | **medium**: the two wave-17 fixes re-read; `setupThaco`/`setupLore` addressing re-derived against `LUCommon.py:262–325` and the `thac0.2da` name-row convention; `readModalStates`, `loadWMLevelMods`, `getIWD2KitIndex`, `getClabForKitRow` read at the head; `initActorTables` **not** re-read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | no finding                                        |
| 20  | `LevelUp.js`                    | `LevelUp.py` + `LUCommon.py`                              | fold                                                                                 | **deep** on `reactivateBaseClass` (`:341–460` vs `LevelUp.py:515–610`) — every seam, the weapprof offset, the THAC0 row/column, the five saves, the slot ladder and the priest re-learn; `levelUpActor` (`:465–478`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1 finding (`-02`)                                 |
| 21  | `Paperdoll.js`                  | `CharAnimations.cpp:2930–2986`, `Interface.h:643–662,400` | n/a (2 exports)                                                                      | **deep** (all 88 lines): `palettesFromImageRows` vs `LoadPalette<16>` (clip 0,0,SIZE,height; default `Color()` = 0,0,0,0), `paletteAt` vs `GetPalette16`'s `idx >= size → [0]`, the documented empty-vector deviation; the delegate `setupPaperdollColours` truncates `colors[idx] >> s` to `& 0xff` exactly as `uint8_t` does (`CharAnimations.js:242`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | no finding                                        |
| 22  | `PolymorphCache.js`             | `PolymorphCache.h`                                        | 1 struct                                                                             | **deep** (all 22 lines) vs `PolymorphCache.h:12–15`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | no finding                                        |
| 23  | `CombatDetails.js`              | `GUIScript.cpp:12089–12179`                               | 2 exports                                                                            | **deep** (all 117 lines) vs the Python-binding body: `wi` computed before the dead-check, `tohit = 20` inert, every dict key, the `Generic = Generic+Fx` fold, the missing-item WARNING, `NumDice` (not `DiceThrown`), `[]`-vs-absent shape                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | no finding                                        |
| 24  | `DLGImporter.js`                | `DLGImporter.cpp` + `.h`                                  | 9 defs → 6 fns                                                                       | **deep** on the three r2199-moved spans + re-read of `splitDialogStatements`/`getActionLength`/`importDialog` heads; wave-17 deep read stands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | no finding (`-04` covers its last cite)           |
| 25  | `CREImporter.js`                | `CREImporter.cpp` + `.h`                                  | 45 methods → 8 fns                                                                   | **deep** on the writer on the **save path**: `exportCreature` (`:490–737`) vs `PutHeader (:2011–2279)`, `PutActorBG (:2297–2312)`, `PutInventory (:1941–2009)`, `GetStoredFileSize (:1817–1938)`; `serializeCre` (`:1272–1413`) vs `PutActor (:2625–2786)`; the version/signature arithmetic (`versions.h:18–25`), `TotSCEFF`, the three-arm flag mask, the APR fold, the `svc`-supplied `querySlot`; **not** `putEffectV1/V2`'s 264-byte records                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1 finding (`-03`)                                 |
| 26  | `GameData.js` (Actor path only) | `GameData.cpp:858–933`                                    | —                                                                                    | **medium**: `getWeaponStyleBonus`, `getWSpecialBonus`, `getBonusSpells`, `getStepTime` (the four the Actor/Map path reads) re-derived                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | no finding                                        |

**Census totals.** 22 same-named `.cpp`+`.h` ↔ one JS module pairs; 1 fold with a documented
non-`.cpp` oracle (`Journal`); 3 folds with no oracle module in the snapshot (`CharGen`, `LevelUp`,
and — outside this wave's list — `DualClass`, which wave 17 owned and which has not changed since);
1 header-only abstract base (`StringMgr`); 1 file whose oracle is a Python binding body
(`CombatDetails`); 1 file whose oracle is two helpers (`Paperdoll`). **0 missing modules, 0 missing
method names, 0 invented upstream names** (`port-methods` 1 259/1 259).

**Registry/table equality checked.** The `post_change_functions[MAX_STATS]` table
(`Actor.cpp:1525–1558`) vs the port's three-part wiring — `PCF_NAMES` (51 slots,
`Actor.js:975–1027`), the 12 explicit `registerPCF` calls (`:4913–4924`), `PCF_FUNCTIONS`
(`:11374–11396`) and `levelChangePCFs` (`:373–387`): **exact**, index by index, including `217`
alignment / `218` dbutton / `219` armorlevel (the row starts at `0xd8`, so the labels are `217–219`,
not `218–220`), seven `pcf_color` slots at `208–214`, `142` berserk, and `252` morale + `253` bounce.
`PROFS_MASK` (0x07, `Actor.h:177`) and the ten `ST_ACTOR`/`PSF_`/`PTF_`/`CHG_`/`DS_`/`EF_`/
`EQUIP_` constants below re-read this wave; `ISCLASS_NAMES` and `DLG_TR_*` are carried over from
wave 17's exact-match read (both files unchanged since r2175, checked with `git diff`).
`ST_ACTOR = 0`, `PSF_FLYING = 2`, `PTF_TIMELESS = 0x4000`, `CHG_BREAK/NOSOUND/DAY = 1/2/3`,
`DS_ITEM_GONE = 9`, `EF_ACTION = 8`, `EF_PORTRAIT = 4`, `EQUIP_MELEE = 1`, `SevenEyes[1] = "spin127"`
all verified against their headers at the call sites that use them.

**What I did not read**: `putEffectV1`/`putEffectV2` and the 264-byte effect record;
`CharGen.initActorTables` (the 600-line `Actor.cpp:1654–2305` fold) beyond its head; the V1.2/V2.2
CRE layouts and `importCreature`'s write-side siblings; `LevelUp.prepareLevelUpActor`'s body;
`learnSpell`; `useItemPoint`'s tail; the ~40 `pcf_*` bodies I did not list in row 1; `Dialog.js`,
`Journal.js`, `DisplayMessage.js`, `DialogHandler.js` bodies (unchanged since wave 17's deep read —
diff-audited only). §6 orders these.

---

## §3 Findings

| #         | Sev | Kind           | Port (file:line)                             | Oracle cite                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Conf. |
| --------- | --- | -------------- | -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W18-S3-01 | P3  | STALE          | `core/Scriptable/Actor.js:5471–5477`         | `core/Scriptable/Actor.cpp:5867–5876`           | The `checkOnDeath` doc block still calls the method **"known divergent"**, says the body "still builds `${scriptName}_DEAD` without upstream's 32-char `ieVariable` guard and ERROR log", points the reader at `found-issues.md (W17-S3-01)` (a row the ledger closed `fixed r2190`), and declares it "deliberately carries no tier marker … until the row is fixed and re-pinned". The body has gone through `deathVariable` since r2190 (`:5556`), i.e. the guard+log+truncate **is** there. A reader following the comment audits a repaired method; the tier population under-reports it.                                                                      | port `:5471` "known divergent", `:5472` "still builds", `:5477` "see … (W17-S3-01)" vs port `:5556` `const varname = this.deathVariable(\`${this.getScriptName()}_DEAD\`);`and the helper at`:7599–7611`(32-char slice +`LogLevel.ERROR`); archive row `W17-S3-01 … fixed r2190`; oracle `Actor.cpp:5870–5875` (`if (!varname.Format("{}_DEAD", scriptName)) Log(ERROR, …)`).                                                                             | high  |
| W18-S3-02 | P3  | PARITY         | `core/LevelUp.js:344`, `:353`, `:362–375`    | `GUIScripts/LevelUp.py:532–533`, `:545–548`     | `reactivateBaseClass` derives `const isBG2OrEE = opts.isBG2OrEE === true;` and silently takes the **BG1** arm when it is absent: `offset = 0` (iterates the 8 bg1-only `weapprof` rows) and `setBase` instead of `ApplyEffect("Proficiency")`. The engine's own caller, the boot facade `levelUp` (`boot.js:8176–8180`), supplies `{getVar, isAnyEE, isBG1}` — **no `isBG2OrEE`** — so a dual-classed BG2 PC levelling through `eng.levelUp` restores the wrong proficiency stats by the wrong mechanism, with no log (unlike the four other seams here, which all log). The GUIScripts path is correct because `GUIScripts/LevelUp.js:364–374` supplies all five. | port `:344` `=== true`; `:353` `const offset = isBG2OrEE ? 8 : 0;`; `:362` `if (!isBG2OrEE) { actor.setBase(stat, restored); continue; }`; `:366–375` the `applyNamedEffect` guard+call; `boot.js:8176–8180` the opts bag. Oracle `LevelUp.py:532–533` `if GameCheck.IsBG2OrEE (): ProfsTableOffset = 8` and `:545–548` `if GameCheck.IsBG2OrEE (): GemRB.ApplyEffect (pc, "Proficiency", Value, ProfID ) else: GemRB.SetPlayerStat (pc, ProfID, Value)`. | high  |
| W18-S3-03 | P3  | SILENT-FAILURE | `plugins/CREImporter/CREImporter.js:552–558` | `plugins/CREImporter/CREImporter.cpp:2078–2086` | `exportCreature` folds the player's APR byte for the CRE exactly as upstream (`apr - (2*dualWield + styleExtraAPR)`, then the odd-byte `+6` fold) but **drops upstream's `Log(DEBUG, "CREImporter", "Detected creature '{}' with uncommon APR: {}", …)`** for every non-2 value. This runs on the save path (`boot.js:5948 putActor → putCharacter → Interface.js:4588`), so a party member who saves with an APR the writer had to normalise leaves no trace; the one diagnostic upstream built for that exact case is gone (rule 12 / lesson 39).                                                                                                                | port `:552–558`: `let apr = byte(base[IE.IE_NUMBEROFATTACKS]); if (actor.InParty && actor.hasPlayerClass()) { … apr = byte(apr - (2 * (actor.isDualWielding() ? 1 : 0) + extra)); } cre.numAttacks = apr & 1 ? Math.trunc(apr / 2) + 6 : Math.trunc(apr / 2);` — `grep -rn "uncommon APR\|Detected creature" packages/engine/src` returns nothing. Oracle `:2083–2085`.                                                                                   | high  |
| W18-S3-04 | P3  | STALE          | `core/StringMgr.js:18` (and `:53`)           | `core/StringMgr.h:27–38` (and `:56–66`)         | `StringBlock` is cited as `StringMgr.h:33–43`: the struct is **27–38**, so the span starts at the first converting constructor (`:33`) and ends inside `STRING_FLAGS` (`:41–43`) — a right-file/wrong-span cite of the family `check-oracle-cites` cannot see (the range exists and is non-blank). Same file: `StringMgr (StringMgr.h:55–66)` starts on the blank line before `class GEM_EXPORT StringMgr` (`:56`). Every method cite below them (`:58`–`:65`) is exact, which is what makes the two header spans look verified.                                                                                                                                   | port `:18` `/** StringBlock (StringMgr.h:33–43) …`; `:53` `/** StringMgr (StringMgr.h:55–66). */`; oracle `sed -n '26,39p'` → `:27 struct StringBlock {` … `:38 };`, `:40 enum class STRING_FLAGS`, `:56 class GEM_EXPORT StringMgr`. `check-oracle-cites` "no stale cites" (range-only).                                                                                                                                                                 | high  |

Counts: **0 P0 · 0 P1 · 0 P2 · 4 P3 = 4**. By kind: `STALE` 2, `PARITY` 1, `SILENT-FAILURE` 1.

---

## §4 Detail

All four rows are P3; the two that need their reachability stated:

### W18-S3-01 · a repaired method still documented as divergent

Upstream, `Actor.cpp:5867–5876`:

```cpp
if (scriptName[0] && SetDeathVar) {
    ieVariable varname;
    if (!varname.Format("{}_DEAD", scriptName)) {
        Log(ERROR, "Actor", "Scriptname {} (name: {}) is too long for generating death globals!", …);
    }
    UpdateOrCreateVariable(game->locals, varname, 1);
```

The port now does exactly that through one helper (`Actor.js:7599–7611`, `text.length > 32 → ERROR +
slice(0,32)`) called from `:5556` (`checkOnDeath`), `:3630` (the resurrect twin) and `:7586`
(`incrementDeathVariable`). The doc block above `checkOnDeath` was written _before_ r2190 and was not
touched by the fix, so it now contradicts the code it documents AND asserts that the method is
excluded from the tier population. Consequence: a reader/wave-19 auditor re-derives a fixed law, and
whatever metric consumes the tier markers counts `checkOnDeath` as untrusted. Fix is a three-line
comment edit; the row is filed rather than fixed because this wave is verification-only.

### W18-S3-02 · the facade's level-up opts bag does not satisfy the contract it documents

`core/LevelUp.js:465–478` documents `levelUpActor` as the "atomic entry point for callers without the
authored Level Up window" and states that "`opts` carries the reactivation seams (see
`reactivateBaseClass`) plus the game flags". `reactivateBaseClass` needs six: `isBG2OrEE`, `isBG1`,
`applyNamedEffect`, `getPriestSpellTable`, `getClassFlag`, `learnPriestSpells`
(`:337–338`). `boot.js:8176–8180` — the only production caller — passes `getVar`, `isAnyEE`, `isBG1`.
Four of the five missing seams are handled with an `ERROR` line and a documented fallback
(`:366–374`, `:416–423`, `:447–455`), which is the sanctioned shape (lesson 46 / rule 12). The sixth,
`isBG2OrEE`, is **not** in that class: `:344` turns its absence into `false`, and `false` is a
_valid answer_ meaning "this is BG1". So the code takes the BG1 branch silently:

- `:353` `const offset = isBG2OrEE ? 8 : 0;` → on BG2 the loop also walks `weapprof`'s first eight
  rows, whose column 0 holds **bg1** proficiency stat ids (`LevelUp.py:532–533` skips them);
- `:362–365` → each restored rank is written with `setBase` instead of
  `GemRB.ApplyEffect(pc, "Proficiency", …)` (`LevelUp.py:545–548`), so the proficiency effect path
  (and whatever it updates downstream) never runs.

Reachability: `eng.levelUp` is the engine facade, called by `packages/engine/test/boot*.test.js` and
exposed to hosts; nothing in `apps/game/src`, `apps/cli`, `packages/platform-*` or the GUIScript
facade calls it, and the in-game Level Up window uses the fully-supplied
`GUIScripts/LevelUp.js:364–374`. Hence P3, not P2. The cheap fix is either to pass
`isBG2OrEE: guiGameFamilyFlags().isBG2OrEE` (or `isAnyEE || hasFeature(AREA_OVERRIDE)` — whichever
`GUIScripts/GameCheck.isBG2OrEE` is) from boot, or to make the absence of the flag a logged refusal
like its four siblings.

### W18-S3-03 · the dropped APR diagnostic on the save path

Upstream logs after the fold:

```cpp
tmpByte -= 2 * actor->IsDualWielding() + extra;
if (tmpByte != 2) {
    Log(DEBUG, "CREImporter", "Detected creature '{}' with uncommon APR: {}", …WideToChar{GetName()}, tmpByte / 2);
}
```

The port reproduces the arithmetic byte for byte (including the `ieByte` wrap and the odd-value
`+6` encoding) but not the line. Everything else about the writer I read is faithful — the signature
arithmetic (`"CRE V0.0"`, `Signature[5] += version/10`, the `% 10` half skipped for `V1_1` →
`"CRE V1.0"` in both writable versions, `versions.h:18–25`), the HP word narrow-then-subtract, the
EE portrait `M` suffix, the double AC word, the `PutInventory` index table (`indices[row-1] =
ItemCount++`, then `equipped`, `equippedHeader`), and the three-arm flag mask, whose third arm is
unreachable for `V1_0`/`V1_1` — so the port's two-arm `force ? … : …` is exact.

### W18-S3-04 · two header spans in `StringMgr.js`

`core/StringMgr.h` is 70 lines and header-only; the port's two block comments are the only
citations in the file, and both are half a dozen lines off while the eight method cites under them
are exact. Cheap, but it is precisely the family the brief asks to sample, and the range gate passes
it.

---

## §5 Verified clean (wave 19 need not re-read these)

**Wave-17 rows in this slice — all four re-checked, all four still fixed**

- `W17-S3-01` (third `_DEAD` site) — **confirmed fixed**: `Actor.js:5556` calls `deathVariable`,
  helper at `:7599–7611` implements `ieVariable`'s 32-char buffer + upstream's `ERROR`
  (`Actor.cpp:5870–5875`). The pin `packages/engine/test/wave17-s3-stats.test.js` exists (4 tests).
  The _comment above it_ is now the stale artefact → `W18-S3-01`.
- `W17-S3-02` (racial-save CON flag) — **confirmed fixed**: `CharGen.js:753`
  `actor.getBase(IE.IE_CON) - 1`, matching `GetPlayerStat(pc, IE_CON, 1)` at `LUCommon.py:207`.
- `W17-S3-03` (level-up HP write) — **confirmed fixed**: `CharGen.js:958` keeps
  `getBase(IE_MAXHITPOINTS)` for the max and reads `getStat(IE_HITPOINTS)` (modified) for the sum
  stored as base, exactly `LUCommon.py:455–456`'s asymmetric pair.
- `W17-S3-04` (three cites) — **confirmed fixed, all three verified by content against the oracle,
  not just by range**: `DLGImporter.cpp:222–257` ends on `GetActionLength`'s closing brace (`:257`,
  body `:223–256`); `DLGImporter.cpp:26–30` is the `if (StatesOffset == 0x34) { Version = 104; }
else { Version = 100; }` detection; `DialogHandler.cpp:168` is the
  `RunFunction("GUIWORLD", "DialogEnded")` line (with `:166` the `ToggleViewsEnabled` before it and
  `:167` a FIXME comment), and both `DialogHandler.js:75` and `:196` now cite `168`.
- r2199 also moved `DLGImporter.js:283`'s cite to `GetStateTrigger (DLGImporter.cpp:147–171)` —
  **sampled and exact by content**: `:147` is the definition, `:171` its closing brace, `:174` is
  `GetTransitionTrigger`.

**Combat cluster (all deep this wave, all faithful)**

- `Actor::PerformAttack` — port `:8019–8363` vs `Actor.cpp:7353–7668`, limb for limb: the
  `IE_AVATARREMOVAL` gate, `PartyAttack`, the `!roundStart || (gameTime - roundStart) >>> 0 >
attackRoundSize` wrap, `attackcount == 0` then `attacksperround == 0` (in that order), the
  `nextAttack`/`lastAttack` same-tick guard, `ShouldStopAttack`, the two "no target" logs, the
  berserk→`CHECKFORBERSERK=3` stat write, the 3ed "last attack is the offhand" ladder vs the 2ed
  parity bit, the `weaponInfo[usedLeftHand]` fallback, `GetCombatDetails`' failure return,
  `RegisterFavourite(…, Favourite::Weapon=1)`, the initiative `Clamp(…,0,10)` and
  `round_size*spdfactor/(apr*10)`, the range/area double-check, `attackcount--` +
  `round_size/apr`, the puppet-marker miss, `SS_SMITEEVIL` removal, the `>> 8` + `& 0x64`
  concealment and the BlindFight retry, both crit-roll forms (`criticalroll` = roll + bonus, or the
  3ed threat-range reroll with `SPECF_CRITIMMUNITY`), the AltDice large-creature arm, the
  `damage <= 0 → 1` floor, `rollMod`/`ReverseToHit` symmetry, the immobile/sleep autohit, the
  Eye-of-the-Sword break, the FT_TOHIT roll line (format and sign), the crit-miss threshold with
  `IsCriticalEffectEligible`, the breakable-weapon `1d10 == 1` roll, `ModifyWeaponDamage`'s by-ref
  pair, the 3ed `MC_INVULNERABLE` zeroing, and the final `UseItem(…, critical ? UI_CRITICAL : 0)`.
- `GetCombatDetails` `:6561–6622` / `GetProficiencyBonus` `:6938–7030` / `GetToHit` `:2353–2423` /
  `GetTHAbilityBonus` `:2306–2350` / `GetDefense` `:4690–4774` / `MeleePenalty` `:2425–2432` /
  `SetBaseAPRandAB` `:9329–9374` / `bAB2APR` / `GetNumberOfAttacks` `:2242–2269` /
  `GetStyleExtraAPR` `:7304–7333` — all faithful, including the reference-mutation discipline
  (`damageBonus`/`speed`/`criticalBonus`/`style` handed in and returned), `PROFS_MASK` `& 0x07`,
  `THAC0Bonus` sign under `ReverseToHit`, `clasthac` applied _after_ the inversion, the
  `pstflags && STATE_CRIT_ENH` crit bump, `WEAPON_STYLEMASK` dispatch, the target-hand quirk
  (`target->weaponInfo[usedLeftHand]`), `meleePenalty` cross-subtraction, the 3ed close-quarter
  `-4/-4`, rapid shot's `attacknum` cascade, `AC.GetTotal() - GetDeflectionBonus()` under
  `BYPASS`, the attacker-invisible dex strip vs `UNCANNY_DODGE 0x100`, PST's `Dead_Truce` + `NTOKEN`
  (with the `null` sender), and `BonusAgainstCreature` being subtracted.
- `CombatInfo.js` in full (see §2 row 10) — the bonus-fold law, both totals, both FX arms, and the
  percent `Math.imul`+`trunc`. `ToHit.GetTotalForAttackNum` reproduces
  `total - (n-1)*babDecrement`; `GetTotal()` when `n <= 1`.
- Seam supplies verified at the consumer: `isDualWielding`, `getWeapon`, `usedWeaponPresent`,
  `getStars`, `getWeaponStyleBonus` (`boot.js:4293`), `isInvisibleTo`, `partyHasItem`
  (`boot.js:5334`), `isReverseToHit`→`hasFeature` fallback, `getGameTime`, `resolveEffect`
  (`OpcodeRegistry.js:164` accepts a bare name string — so the string literals
  `"MinimumBaseStats"`/`"ACVsCreatureType"`/`"ModalStateCheck"`/`"ToHitVsCreature"` resolve), and
  `this.ReverseToHit` is initialised at construction from `hasFeature(REVERSE_TOHIT)`
  (`Actor.js:1328`), so the member and the `svc()` path agree.

**Item, rest and PCF cluster**

- `UseItem` `:10642–10736` vs `:9819–9922`: the `As<Actor>` cast + `UseItemPoint` redirect,
  `Immobile`, the `UI_NOAURA`/`AuraPolluted` potion gate, the invalid-resref WARNING, the
  `TryUsingMagicDevice` failure → `ChargeItem` + `AuraCooldown` + `false`, the `CHG_DAY` early
  return, the pre-`ChargeItem` lookups (`GetWeaponHeader`, `DamageType`, `ProjectileAnimation`),
  `RemoveCommentTime`, `SetCaster(GetGlobalID(), ITEM_CASTERLEVEL)`, `SFlags &= ~PSF_FLYING`,
  `UI_FAKE`, the whole AttackEffect field set (`Parameter3=1`, `SourceType=1`, `SourceRef`,
  `CasterID`, `VariableName`, `IsVariable` PST-vs-`UI_CRITICAL`), `AddWeaponEffects` ranged vs melee
  with the monk-fist `param2 = 4`, `PTF_TIMELESS`, `attackProjectile` + the `Shake = 10` gate, and
  the non-attack `SetOrientation` + `AddProjectile` arm.
- `ChargeItem` `:5407–5460` vs `:9924–9967`: the re-fetch when `itm` is null, the WARNING, the
  `EF_ACTION` event flag, the item-animation stance with the `0xff` skip and
  `nextStanceID=IE_ANI_READY`/`autoSwitchOnEnd`, and the four-arm `UseCharge` switch
  (`CHG_BREAK` sound then break, `CHG_NOSOUND` break, default nothing).
- `TryUsingMagicDevice` `:10073–10105` vs `:9441–9485` (skill, `1d20`, `fx.Power`-or-`Parameter1`,
  `skill+roll >= level+20`, `ROLL14` roll line, `MD_SUCCESS`/`MD_FAIL` under `FT_CASTING`,
  `Damage(1d6*level, DAMAGE_MAGIC)`), `Rest` `:1546–1580` vs `:9315–9357` (the `intoxcon`
  `min(100, RECOVERY_RATE)` detox, the hours×10 loop with the `level < 16` bound and the
  never-increment-while-restoring quirk, the ≥8h full-rest branch), `RestoreSpellLevel` `:9163–9183`
  vs `:9290–9313` — **including** the upstream quirk that `FindUnchargedSpell` is always asked with
  `maxlevel` while only the returned index varies.
- The HP/stat `pcf_` cluster `:10924–11086` vs `:1145–1251`: the `checkHP == 2` and `REALLYDIED`
  guards, the max/min clamps with the "ERWAN.CRE max 0" exemption, `Die(nullptr)` at `<= 0`, the
  hurt cry with `Math.imul(3, old)` (which _is_ `(signed)(3u*old)` mod 2³²), `setBaseHP` +
  `Modified` + `EF_PORTRAIT`, `pcf_maxhitpoint`'s `checkHP = 1` + `checkHPTime`, `pcf_minhitpoint`'s
  raise-then-`pcf_hitpoint(actor,0,hp)`, `pcf_stat`'s `DEATH_ON_ZERO_STAT` `MinimumBaseStats`
  exemption (reading `fxqueue`, not `svc()`), and `pcf_stat_con`'s delayed-HP guard.

**Movement, overhead text, dialog, import, chargen, progression**

- `Movable::DoStep` `:525–648` vs `Movable.cpp:319–540` (see §2 row 3). The identity
  `stepFraction = exact - floor(exact)` = C++'s `exactX - (Pos.x + moveX)` is exact, and
  `Map.getStepTime` (`Map.js:735–753`) is a documented single resolver for
  `gamedata->GetStepTime()` (`GameData.h:225`), not a per-actor law.
- `OverHeadMsg::Draw` `:48–114` vs `OverHeadText.cpp:131–197` (see §2 row 9).
- `DialogHandler.js`, `Dialog.js`, `Journal.js`, `DisplayMessage.js` — unchanged since wave 17's
  deep read except the W17-S3-04 cite fix (diff of 4 lines total); the three `DisplayMessage`
  entry points `tryUsingMagicDevice` uses exist and route through `services.getString`.
- `CombatDetails.js` vs `GUIScript.cpp:12089–12179` — every key, order and failure path.
- `Paperdoll.js`, `PolymorphCache.js`, `StringMgr.js`'s method cites, `CharGen.setupThaco`'s
  name-row addressing (consistent with `thac0.2da`'s class-name rows and 1-based level columns;
  `LevelUp.js:381`'s `String(level)` is upstream's `Level[1]-1` column, and `DualClass.js:199`'s
  index form is the same table's second convention), `GameData.getWeaponStyleBonus` /
  `getWSpecialBonus` / `getBonusSpells` vs `GameData.cpp:858–933`.
- The CRE writer's header, `PutActorBG` field order, `PutInventory` index law and flag mask (see
  W18-S3-03's detail), and the version gate: `exportCreature` accepts `V1_0`/`V1_1`
  (`CREImporter.js:491–493`) exactly the two versions upstream can emit without the V2.2/V1.2/GemRB
  arms, and `serializeCre` always writes the `"CRE V1.0"` signature — which is _correct_ for both,
  because `PutHeader (:2021–2024)` adds only `version/10` (`11/10 == 1`) and skips the `% 10` half
  for `V1_1`.

---

## §6 Blind spots and residual risk (ordered for wave 19)

1. **`putEffectV1`/`putEffectV2` and the 264-byte effect record (`CREImporter.js` + `:2503–2588`)**
   — I read the _decision_ (`totSceff`, `GetNextSavedEffect`, the var-effect skip) but not the byte
   layout. A wrong field offset here corrupts every actor's effects in a savegame, and the
   round-trip tests only ever feed `serializeCre(parseCre(x))` a stub `Cre`, never an `Actor`.
   Highest remaining risk in the slice; P1 class.
2. **`CharGen.initActorTables` (port `:1050` ff., oracle `Actor.cpp:1654–2305`)** — 600 oracle lines
   as a fold; wave 17 read it _medium_ and only the head has been re-read since. Every derived table
   the whole engine uses (clskills, clswpbon, hpconbon, luckbon, …) comes from it.
3. **The untouched `pcf_*` bodies** — `pcf_morale`'s ladder was spot-read, but `pcf_ea`,
   `pcf_reputation`, `pcf_state`/`pcf_extstate`, `pcf_intoxication`, `pcf_xp` (the `GotLUFeedback`
   loop with the GUIScript `CanLevelUp` round trip), `pcf_bounce`, `pcf_color` and the overlay PCFs
   (`overlayPCF`) are still unread branch-for-branch.
4. **`levelChangePCFs`' extra `!third` gate (`Actor.js:378`)** — upstream's
   `pcf_level_barbarian…sorcerer` (`Actor.cpp:992–1044`) have **no** `third` guard; the port returns
   early for those stats in a 2ed game. I could not build a reachable 2ed scenario (those stats are
   not written by the 2ed engine), so it is not a finding — but it is an undocumented divergence and
   worth one line of comment or a test either way.
5. **`TotSCEFF` provenance in the writer.** Upstream's `TotSCEFF` is _plugin instance state_
   (`CREImporter.h:35`, default `0xff`; set per version in `WriteChrHeader :509–539`, read from each
   file at `:861`, raised to 1 by `GetStoredFileSize` only when variables exist). The port derives it
   from `actor.creVersion` alone (`CREImporter.js:508–509`). They agree for BG2 (`V1_1` ⇒ 1), which
   is why I did not file it; the `0xff`-before-any-import case and a mixed-version session are
   unproven.
6. **`LevelUp.prepareLevelUpActor`'s body** (`:240–320`) and `learnSpell`
   (`:3445–…` vs `Actor.cpp:6405–6490`) — the multiclass/ECL arithmetic and the spellbook write have
   only ever been landmark-read.
7. **`useItemPoint`'s tail** (`:10745` ff., oracle `:9488–9537`) — read to the `CHG_DAY` line only.
8. **`CharGen`'s `rollAbilities`/`abilityLimits`** and the PST/IWD2-only kit arms (`:411–470`,
   `:900–960`) — triaged this wave, last read in wave 16.
9. **`Dialog.js`/`Journal.js`/`DisplayMessage.js`/`DialogHandler.js`** — unchanged since wave 17,
   but that clean verdict is now two waves old and rests on a diff, not a re-read.
10. **`Paperdoll.js`'s delegate** — the law lives in `CharAnimations.js:235–300`, which is another
    slice's file; I verified the truncation boundary and the palette adapter only.
