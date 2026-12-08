# S4 — effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles, `data/**`

**Tree state:** branch `truthfulness-sweep`, HEAD **`c2a0dbe5` (r2199)**, working tree clean
(`git status --short` empty before and after this audit). Oracle: `_blobs_/gemrb-master/gemrb/` @
`cf82209b` (read-only, never edited). This report is the only file this slice wrote; the four probes
live under `grb-tmp/audit18/` and were not applied to any source.

**Scope (mine alone).**

```
core/  Effect.js EffectQueue.js EffectQueueFactory.js OpcodeRegistry.js
       Spell.js Spellbook.js
       Item.js ItemMgr.js Inventory.js
       Store.js StorePricing.js StoreSession.js
       Projectile.js ProjectileMgr.js ProjectileServer.js
       GameData.js Table.js SymbolMgr.js CombatDetails.js PolymorphCache.js
data/  unhardcoded/{bg2,bg2ee,iwd2,pst,shared,index}.js  override/{bg2,bg2ee,iwd2,pst,shared,index}.js
       (and every vendored table they carry)
plugins/FXOpcodes/{handlers.js,FXOpcodes.js}  IWDOpcodes/IWDOpcodes.js  PSTOpcodes/PSTOpcodes.js
plugins/{EFFImporter,ITMImporter,STOImporter,SPLImporter,PROImporter,IDSImporter,2DAImporter}/**
```

Out of scope (owned elsewhere, cited only as evidence): `core/Scriptable/**` (S3), `core/GameScript/**`
(S6), `core/Registry/Cache` (S1), `core/GUI/**` (S5), `plugins/GUIScript` (S6).

---

## §1 Verdict

This slice is **still a faithful port, and the wave-17 fix round (r2178–r2199) holds**: I re-verified
**all twelve** closed `W17-S4-*` rows (01–12) by reading the fixed code — every one still holds (§5).
I also re-derived the registration census from scratch: **513 descriptors, 375 FX + 113 IWD + 25 PST,
name-set exactly equal to the oracle's active `EffectDesc` rows, zero duplicates**, and the two oracle
rows the port does not register (`Cure:ImprovedInvisible`, `PreventAISlowDown`) are commented out
upstream (`FXOpcodes.cpp:496`, `IWDOpcodes.cpp:260`).

This wave's new evidence is **body-level** on the three front-ends wave 17 never opened: the whole
`EffectQueue` resistance limb (`checkLevel`/`checkProbability`/`checkOpcodeImmunity`/`checkResistances`/
`checkMagicResistance`/`checkSaves`), the whole `Spellbook` memorisation matrix, `Projectile::DoStep`,
`SpellTables`' new builder, and the `Store`/`Spellbook` service seams. Those are faithful branch for
branch — with **one** exception of substance.

The dominant failure class this wave is the **wrong helper at an effect-construction site**: eight
`CreateEffect` calls in five IWD2 handlers are written with `createEffectCopy`, so the new effect
inherits the _source_ effect's `Resistance`, `SourceRef`, `PrimaryType`, `Duration`, `Parameter3–6` and
`RandomValue` where upstream's fresh effect has all of them zero. That silently changes whether magic
resistance, spell immunity and dispel touch those effects (`W18-S4-01`). The second row is the wave-17
shape again — a fully ported law with no supplier (`W18-S4-02`, the store's conditional stock is
evaluated against a `null` shopper at all eight call sites). The third is the wave-17 refcount class
recurring in a file that round did not sweep (`W18-S4-03`).

Residual risk is **concentration**: the ~330 FX bodies that are still screened and not read, the
projectile travel/explosion machine beyond `DoStep`, and `GameData`'s cache/save limbs.

---

## §2 Coverage

Depth legend — **deep**: read line-by-line against the oracle with both sides open · **medium**: the
whole file at least once plus a branch-diff of its load-bearing functions · **mechanical**: name/field/
registration census or an automated probe, **no body read** — stated as such.

| Engine file (loc)                          | Oracle (loc)                               | Method census                                                                                                                       | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Effect.js` (320)                     | `core/Effect.cpp` (186), `Effect.h` (200)  | 6/6 (+ctor folded)                                                                                                                  | **medium** — `clone` (147–175) vs `Effect::operator=` (filled field for field), the `createEffect` static (fresh-effect field set), the whole constant block `Effect.h:20–117`                                                                                                                                                                                                                                                                                                                                                                                                                 | faithful; `clone` copies the full set upstream's copy-assign copies, `createEffect` sets exactly `Target/Opcode/ProbabilityRangeMax=100/Parameter1/Parameter2/TimingMode/Pos` (`EffectQueue.cpp:307–323`)                                                                                                                                                        |
| `core/EffectQueue.js` (2246)               | `core/EffectQueue.cpp` (2521), `.h` (387)  | **62/62** `EffectQueue::` names (probe `s4-census.mjs`; wave 17 said 60 + 2 overload folds)                                         | **deep** for the whole resistance limb this wave: `checkLevel` (1305) ↔ `:690–734`, `checkProbability` (1296) ↔ `:737–744`, `checkOpcodeImmunity` (1327) ↔ `:746–762`, `checkResistances` (1359) ↔ `:1078–1115`, `checkMagicResistance` (1385) ↔ `:951–991`, `checkSaves` (1436) ↔ `:994–1076`, `removeAllEffects` (901) ↔ `:1421–1430`; plus `createEffect`/`createEffectCopy` ↔ `:307–388`                                                                                                                                                                                                   | faithful; the `FX_CAN_RESIST_CAN_DISPEL == 1` MR gate, the sequencer exception, the 5-arm save loop, the `iwd2fx` `bonus − SavingThrowBonus` inversion, evasion/ImprovedEvasion and every `*_dec` immunity are line-equal. Two `CreateEffect*` helpers are both correct — the drift is at the call sites (`W18-S4-01`)                                           |
| `core/EffectQueueFactory.js` (26)          | — (port addition)                          | n/a                                                                                                                                 | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | unchanged, documented r1746                                                                                                                                                                                                                                                                                                                                      |
| `core/OpcodeRegistry.js` (185)             | `EffectQueue.cpp:34–160` (`Globals`)       | folded                                                                                                                              | **medium** — `init`/`findEffect`/`resolveEffect` read again for the efftext and ids halves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `W17-S4-01` fix holds (`boot.js:5188–5197`); `resolveEffect` also accepts a bare name (port addition, documented in place)                                                                                                                                                                                                                                       |
| `core/Spell.js` (726)                      | `Spell.cpp` (385)                          | 7/7                                                                                                                                 | **deep** — `buildSpellTables` (596–646) vs `SpellTables` ctor (`Spell.cpp:37–63`), `addSpellFocusBonus` (652–680) vs `:163–182`, `adjustPSTDurations` (561–574) vs `:137–161`                                                                                                                                                                                                                                                                                                                                                                                                                  | `W17-S4-02` fix holds and is faithful (columns 0/1/2/3/4, `ieWord` narrowing of `special`, the `maxDuration` clamp, the `skipFx == ignoreFx` escape)                                                                                                                                                                                                             |
| `core/Spellbook.js` (1012)                 | `Spellbook.cpp` (1157)                     | **45/45** (+ctor/dtor folded)                                                                                                       | **deep** — the memorisation matrix this wave: `addSpellMemorization` ↔ `:631–658`, `memorizeSpell` ↔ `:746–763`, `unmemorizeKnownSpell` ↔ `:765–780`, `unmemorizeSpell` ↔ `:782–813`, `findUnchargedSpell` ↔ `:815–837`, `createSorcererMemory` ↔ `:840–851`, `chargeAllSpells` ↔ `:853–869`, `depleteSpell` (both) ↔ `:873–892`/`:950–958`, `depleteLevel` ↔ `:894–905`, `chargeSpell` (both) ↔ `:931–948`, `addKnownSpell` ↔ `:503–550`, `learnSpell` ↔ `:459–501`, `addSpellInfo` ↔ `:1038–1080`, `generateSpellInfo`/`getSpellInfo`/`getSpellInfoSize`/`setCustomSpellInfo` ↔ `:1082–1124` | matrix faithful (incl. the `1 << type == innate` slot bump and the sorcerer-bit walk); **one refcount drift** → `W18-S4-03`                                                                                                                                                                                                                                      |
| `core/Item.js` (540)                       | `Item.cpp` (293), `Item.h` (252)           | 13/13                                                                                                                               | mechanical this wave (wave 17 read `useCharge` + the field block)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | no drift visible                                                                                                                                                                                                                                                                                                                                                 |
| `core/ItemMgr.js` (8)                      | `ItemMgr.h` (abstract)                     | n/a                                                                                                                                 | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                                                                                                                                                                                               |
| `core/Inventory.js` (2149)                 | `Inventory.cpp` (2237)                     | **88/88** (+dtor folded)                                                                                                            | **medium** — the r2190–r2196 fix round read in full: `#releaseItem` (1220–1222) + all 16 call sites, the two documented port-addition releases (1734, 1738), `getShieldItemType`/`getArmorItemType`/`getEquipExclusion` read-before-release order                                                                                                                                                                                                                                                                                                                                              | `W17-S4-04` and `W17-S4-12` fixes hold; every release is `free = false`, and no site releases before its last read                                                                                                                                                                                                                                               |
| `core/Store.js` (409)                      | `Store.cpp` (359), `Store.h` (201)         | 17/17 (+dtor folded)                                                                                                                | **medium** — `isItemAvailable` (166–178), `getRealStockSize` (180–187), `getItem` (251–265), `findItem` (267–273) and every caller of the trigger-aware ones                                                                                                                                                                                                                                                                                                                                                                                                                                   | **`W18-S4-02`** (null shopper at 8 call sites)                                                                                                                                                                                                                                                                                                                   |
| `core/StorePricing.js` (45)                | `GUISTORE.py:1747–1801`                    | 1 export                                                                                                                            | mechanical only (inherited from wave 16; **not** re-derived)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | no drift visible; §6                                                                                                                                                                                                                                                                                                                                             |
| `core/StoreSession.js` (655)               | `GUIScript.cpp` + `GUISTORE.py`            | 24 members                                                                                                                          | **medium** — the trigger build (100–140) and the 6 `getRealStockSize()` call sites; `isValidStoreItem` inherited clean from wave 17                                                                                                                                                                                                                                                                                                                                                                                                                                                            | trigger construction faithful (`STOImporter.cpp:125–134`) → `W18-S4-02`                                                                                                                                                                                                                                                                                          |
| `core/Projectile.js` (2398)                | `Projectile.cpp` (2258), `.h` (458)        | **64/64** (+ctor folded)                                                                                                            | **medium** — `doStep` (data 1300–1400) read in full vs `:681–792`, plus the queue constructions (96, 484, 653, 952–1000, 2079, 2170, 2272)                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `doStep` faithful: the `0x7ffe` intro trails, smoke/trail modulo, the LINE arm, `timePerPx = trunc(Ticks2Ms(1)/Speed)`, `slowDownFactor 2`, the `count` walk with `timeStartStep += timePerStep`, the `delta` sub-pixel interpolation with the same truncate-toward-zero divisions; the `Speed == 0` assert becomes one logged return (documented port addition) |
| `core/ProjectileMgr.js` (30)               | `ProjectileMgr.h` (abstract)               | n/a                                                                                                                                 | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                                                                                                                                                                                               |
| `core/ProjectileServer.js` (185)           | `ProjectileServer.cpp` (243)               | 10/10 (+ctor folded)                                                                                                                | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | no drift visible; §6                                                                                                                                                                                                                                                                                                                                             |
| `core/GameData.js` (1842)                  | `GameData.cpp` (1116)                      | 50/50 (+dtor folded)                                                                                                                | **medium** — `saveStore`/`saveAllStores` (905–950) vs `:378–410` and `freeSpell`/`getEffect` (866–900)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `saveStore` faithful branch for branch (`error()` per failing limb, `forgetStore` seam documented GD-1); the `SaveStore` eviction + `delete` is modelled by the seam + `stores.delete`                                                                                                                                                                           |
| `core/Table.js` (110)                      | `TableMgr.h` + `2DAImporter.cpp`           | 12 members                                                                                                                          | **medium** — the query half vs `2DAImporter.cpp:82–185`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `W16-S4-04` fix holds; `queryField`'s `"*"`/missing → default matches `:102–114`                                                                                                                                                                                                                                                                                 |
| `core/SymbolMgr.js` (65)                   | `SymbolMgr.h` (40)                         | 9/9                                                                                                                                 | mechanical (wave 17 read it whole)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | no drift                                                                                                                                                                                                                                                                                                                                                         |
| `core/CombatDetails.js` (117)              | `GUIScript.cpp:12089–12179`                | 2 exports                                                                                                                           | mechanical (wave 17 read it whole vs the whole C function)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | no drift                                                                                                                                                                                                                                                                                                                                                         |
| `core/PolymorphCache.js` (22)              | `PolymorphCache.h`                         | field-only struct                                                                                                                   | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                                                                                                                                                                                               |
| `plugins/FXOpcodes/handlers.js` (6355)     | `FXOpcodes.cpp` (8678)                     | **375 active** descs (376 literals, 1 commented upstream)                                                                           | **mechanical** — registration census re-derived (probe `s4-opcodes.mjs`) + effect-ref census over every ref-position literal (probe `s4-refnames.mjs`); **no new body read this wave** beyond the ones the two probes exercise                                                                                                                                                                                                                                                                                                                                                                 | exact name-set equality; 0 unresolvable refs in this file                                                                                                                                                                                                                                                                                                        |
| `plugins/FXOpcodes/FXOpcodes.js` (8)       | same                                       | metadata stub                                                                                                                       | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                                                                                                                                                                                               |
| `plugins/IWDOpcodes/IWDOpcodes.js` (2736)  | `IWDOpcodes.cpp` (3373)                    | **113 active** (114 literals, `PreventAISlowDown` commented at `:260`)                                                              | **medium** — the §6-ranked bodies of wave 17 this wave: `fx_summon_pomab` (2173–2205) ↔ `:1081–1119`, `fx_mace_of_disruption` (2090–2145) ↔ `:1732–1792`, `fx_rod_of_smithing` (2054–2084) ↔ `:1813–1845`, `fx_cloak_of_fear` body (2335–2378) ↔ `:1196–1243`, `fx_soul_eater` (2283–2334) ↔ `:1350–1405`, `fx_control_undead` (2468–2525) ↔ `:1124–1192`, `fx_control` (2527–2562) ↔ `:2188–2230`, `fx_slippery_mind` (1016–1020) ↔ `:3008–3013`, `applyDamageNearby` (1939–1957) ↔ `:319–341`                                                                                                | seven of those nine are faithful arm for arm; **`W18-S4-01`** is the exception (5 of those functions)                                                                                                                                                                                                                                                            |
| `plugins/PSTOpcodes/PSTOpcodes.js` (970)   | `PSTOpcodes.cpp` (1257)                    | **25/25**                                                                                                                           | **mechanical** + the ref census; the `defaultTicksPerSec`/AC-limb fixes re-read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `W17-S4-05`/`-06` fixes hold; 0 unresolvable refs                                                                                                                                                                                                                                                                                                                |
| `plugins/EFFImporter/EFFImporter.js` (470) | `EFFImporter.cpp` (291)                    | 6 `EFFImporter::` methods, folded onto `importEffect`/`readEffectV1`/`parseEff`/`decodeCreEffect`/`encodeCreEffectV2`/`putEffectV2` | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | fold complete, no invented export                                                                                                                                                                                                                                                                                                                                |
| `plugins/ITMImporter/ITMImporter.js` (585) | `ITMImporter.cpp` (364)                    | 4 → `importItem`/`importExtHeader`/`parseItm`/`findWeaponExtHeader`                                                                 | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | fold complete                                                                                                                                                                                                                                                                                                                                                    |
| `plugins/STOImporter/STOImporter.js` (246) | `STOImporter.cpp` (375)                    | 14 → `parseSto`/`putStore` (both directions)                                                                                        | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `W16-S4-05` cites hold; `InfiniteSupply > 0` trigger build matches `:125–134`                                                                                                                                                                                                                                                                                    |
| `plugins/SPLImporter/SPLImporter.js` (434) | `SPLImporter.cpp` (237)                    | 5 → `parseSpl`/`importSpell`/`importExtHeader`                                                                                      | mechanical only (inherited; **not** re-read)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | no drift visible; §6                                                                                                                                                                                                                                                                                                                                             |
| `plugins/PROImporter/PROImporter.js` (351) | `PROImporter.cpp` (150)                    | 4 → `parsePro`/`readExtension`/`PROImporter`                                                                                        | mechanical only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | no drift visible; §6                                                                                                                                                                                                                                                                                                                                             |
| `plugins/IDSImporter/IDSImporter.js` (240) | `IDSImporter.cpp` (122)                    | 8 → `parseIds`/`IdsTable`                                                                                                           | **medium** — the split law re-read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `W17-S4-03` fix holds (`indexOf(" ")`, tab rows skipped)                                                                                                                                                                                                                                                                                                         |
| `plugins/2DAImporter/2DAImporter.js` (371) | `2DAImporter.cpp` (199)                    | free functions + `Table2da`                                                                                                         | **medium** — the reader head (signature/defVal/colNames/row loop) and the query half (`queryField`/`rowIndex`/`columnIndex`/`findTableValue`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `queryField`'s `"*"` → default, `rowIndex`'s case-insensitive compare and `findTableValue`'s base-zero parse all match `:102–183`                                                                                                                                                                                                                                |
| `data/unhardcoded/*.js` (16 725)           | `unhardcoded/{bg2,bg2ee,iwd2,pst,shared}/` | **1 079 keys**                                                                                                                      | **mechanical this wave** (wave 17 did the byte comparison)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | key counts unchanged and still equal to the checkout: 102/89/474/304/110; upstream `pst/` has 305 entries = 304 files + the `source/` dir (documented r2020)                                                                                                                                                                                                     |
| `data/override/*.js` (863)                 | `override/{bg2,bg2ee,iwd2,shared}/`        | **19 files**                                                                                                                        | mechanical this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | bg2 5/5 · bg2ee 6/6 · shared 5/5 · iwd2 3/4 (`41parena.bcs` allowlisted, r1961) · pst 0/7 (r2020) — unchanged                                                                                                                                                                                                                                                    |

**Honest coverage statement.** I read **9 of 21** `core/` files in this slice this wave at "medium" or
better and re-read four of them (`EffectQueue`'s resistance limb, `Spellbook`'s matrix, `Projectile.doStep`,
`Spell.buildSpellTables`) line by line; **`StorePricing.js`, `SPLImporter`, `PROImporter` and the
`2DAImporter` writer half are inherited from waves 15/16 and were not re-derived** (§6). I read
**9 opcode-handler bodies in full** this wave (listed in the IWD row above) — the three plugin files stay
at **screened, not read**, for ~330 FX / ~97 IWD / ~16 PST bodies, and I say so again in §6. On the
positive side, the two mechanical probes below cover **100 %** of the effect-ref literals and **100 %** of
the opcode registration rows, which is a class previous waves only spot-checked.

**Instruments, re-baselined on `c2a0dbe5`** (all run with `node --max-old-space-size=1024`, no test
suite, no soak):

```
port-methods --audit      1259/1259 methods present, 0 missing across 20 class-based partial files
check-oracle-cites        21 326 cites · 7 875 named · 0 off their definition · no stale cites
check-bare-cites --check  6 752 bare spans · 29 suspects · ceiling 29  (was 32 in wave 17)
port-depth --check        0 drifted, 0 unmeasured, 0 unresolved rows
engine-purity             0 error(s), 0 host-vocabulary warning(s) in 505 engine files
check-found-issues        0 problem(s) — live 170 rows (7 open, 135 fixed), archive 390 rows
check-spec-cites          2 650 cites in 57 spec files, 0 unresolvable
report-unsupplied-services 17 names supplied nowhere (one in this slice: `getSelectedPC`, `core/Store.js:171`)
```

---

## §3 Findings

| #         | Sev    | Kind   | Port (file:line)                                                                                                                                                                                                                                                                                                                            | Oracle cite                                                                                                                                                                                                                                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Conf. |
| --------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W18-S4-01 | **P2** | PARITY | `plugins/IWDOpcodes/IWDOpcodes.js:1949` (`applyDamageNearby`), `:2076`/`:2079` (`fx_rod_of_smithing`), `:2133`/`:2138` (`fx_mace_of_disruption`), `:2322` (`fx_soul_eater`, ×3 in a loop), `:2365` (`fx_cloak_of_fear`) — 8 constructions in 5 functions                                                                                    | `IWDOpcodes.cpp:331`, `:1835`/`:1838`, `:1779`/`:1785`, `:1391`/`:1395`/`:1399`, `:1236` — every one is `EffectQueue::CreateEffect(ref, p1, p2, timing)` (`:307–323`), whose `Effect` starts with **every field 0** (`Effect.h:88–117`)                                             | **eight IWD2 effects are built by cloning the source effect, so they inherit fields upstream leaves zero — `Resistance` above all.** Upstream's `CreateEffect` makes a fresh `Effect` (`Target/Opcode/ProbabilityRangeMax=100/Parameter1/Parameter2/TimingMode/Pos` only); the port calls `createEffectCopy(fx, name, p1, p2)`, which is `oldfx.clone()` + opcode/p1/p2 (`core/EffectQueue.js:446–455`), so the new effect carries the _source_ effect's `Resistance`, `SourceRef`, `PrimaryType`, `Duration`, `Parameter3..6`, `RandomValue`, `ProbabilityRange*`, `IsVariable`, `SavingThrow*`, `DiceThrown/Sides` and `Min/MaxAffectedLevel`. Two consequences are read directly off the consumers: (a) `checkResistances` rolls magic resistance **only** at `fx.Resistance === 1` (`core/EffectQueue.js:1371` ↔ `EffectQueue.cpp:1105`) and `RemoveLevelEffects`' dispel gate is `Resistance & FX_CAN_DISPEL` (`:1017`) — a clone of an ordinary spell/item effect (Resistance 1 = `FX_CAN_RESIST_CAN_DISPEL`, `Effect.h:51`) therefore becomes magic-resistable _and_ dispellable where upstream's is neither; (b) `checkType`'s source/school immunity arms are guarded by `if (!fx.SourceRef.IsEmpty())` / `if (fx.PrimaryType && …)` (`EffectQueue.cpp:789–816`, port `:2021–2065`) — so the cloned `Death`/`Damage` can be blocked by a `Protection:Spell2` on the parent spell's name, or by `Protection:School(N)`, where upstream's empty `SourceRef`/zero `PrimaryType` skips both checks entirely. The correct idiom is used everywhere else in the port (`createEffect` at `IWDOpcodes.js:483, 920, 952`; `handlers.js:1290, 4357–4373, 5385`; `PSTOpcodes.js:389, 453, 639`) and the four genuine `CreateEffectCopy` sites are also correct (`IWDOpcodes.js:517/520/551/554` ↔ `:955/959/1013/1017`; `PSTOpcodes.js:722/734/756` ↔ `:808/819/842`), which is what makes this a slip in one file rather than a convention | `grb-tmp/audit18/s4-createeffect.mjs` — the real `buildIwdOpcodes` + a real `EffectQueue`/`OpcodeRegistry`: calling `MaceOfDisruption` with an on-hit-shaped source effect (`Resistance 1`, `Duration 30`, `SourceRef "SPWI123"`, `PrimaryType 3`, `Parameter3 7`, `Parameter4 9`) yields `IWDVisualSpellHit`(273) and `Death`(74) each with `Resistance=1 Duration=30 Parameter3=7 Parameter4=9 SourceRef="SPWI123" PrimaryType=3 RandomValue=42 ProbMax=100`, where upstream's `CreateEffect` gives `0/0/0/0/""/0/0/100`. Oracle call sites read in place; `CreateEffect`/`CreateEffectCopy` bodies read in full (`EffectQueue.cpp:307–323`, `:366–388`); the port's two helpers read in full (`core/EffectQueue.js:431–455`) | high  |
| W18-S4-02 | **P2** | DEAD   | `core/Store.js:166–178` (`isItemAvailable`), `:180–187` (`getRealStockSize`), `:251–265` (`getItem`), `:267–273` (`findItem`); the "usetrigger" accessors are called with **no** `services` at `core/Store.js:230`, `core/StoreSession.js:174, 247, 257, 358, 383, 455, 569`, `plugins/GUIScript/GUIScript.js:3963, 3967, 4000, 4038, 4469` | `core/Store.cpp:50–63` (`IsItemAvailable`: `const Game* game = core->GetGame(); Scriptable* shopper = game->GetSelectedPCSingle(false); return triggers->Evaluate(shopper) != 0;`), `:65–77` (`GetRealStockSize`), `:162–180` (`GetItem(idx, usetrigger)`), `:182–197` (`FindItem`) | **conditional stock is always evaluated against a `null` shopper.** Upstream reads the selected PC from the process-wide `Game`; the port takes it from an injected `services` bag whose every arm is optional (`services.game?.getSelectedPCSingle?.(false) ?? services.GameGetSelectedPCSingle?.() ?? services.getSelectedPC?.() ?? services.getPC?.() ?? null`), and **not one caller of `getRealStockSize()`/`getItem(…, true)` supplies `services`** — the parameter defaults to `{}`. `report-unsupplied-services` confirms the third and fourth fallbacks have no supplier anywhere in the engine. `StoreSession` builds the `Condition` correctly (`:106–130`) and wires `evaluateCondition` (`boot.js:7999–8000`), so the whole law is present and only the shopper is missing: `runtime.evaluateCondition(condition, null)` (`core/GameScript/GameScript.js:409`) runs every trigger with `sender === null` (`evaluateTrigger`'s log is `sender?.`-guarded, the handler call at `:468` is not). Consequence: for a store item whose `InfiniteSupply > 0` (the PST/GemRB `STOImporter.cpp:125–134` conditional-stock encoding) every condition that reads the shopper answers as if there were none — so the item can be counted as unavailable _and_ the `GetStoreItem` index walk can skip or return it — and a trigger handler that dereferences the sender throws out of `getRealStockSize()`, which runs in the store pane's fill and in `getBagDepositRefusal`. Inert on stock BG2:EE data (`InfiniteSupply` is 0/−1 there, so `HasTriggers` stays false and the function returns at `Store.js:182`), which is why rule 15 grades it P2 not P1                                                                                                                                                                                                                                                                             | `grep -n getRealStockSize packages/engine/src` → 8 call sites, **all** zero-argument; `grep -n "store.getItem(" plugins/GUIScript/GUIScript.js core/StoreSession.js` → `3967, 4000, 4038`, `StoreSession.js:174, 383`, all `(idx, true)` with no bag; `sed -n '159,190p;245,275p' core/Store.js`; `sed -n '100,140p' core/StoreSession.js`; `boot.js:7999–8000`; `core/GameScript/GameScript.js:409–473`; oracle `Store.cpp:50–77, 162–197` read in full; `node scripts/report-unsupplied-services.mjs` → `getSelectedPC … core/Store.js:171`                                                                                                                                                                                   | high  |
| W18-S4-03 | **P3** | PARITY | `core/Spellbook.js:862–893` (`addSpellInfo`, the `services.getSpell?.(spellname, true)` at `:863`)                                                                                                                                                                                                                                          | `core/Spellbook.cpp:1040` (`gamedata->GetSpell(spellname, true)`) with the matching release at `:1079` (`gamedata->FreeSpell(spl, spellname, false)`)                                                                                                                               | **the one upstream `FreeSpell` in `Spellbook` has no port counterpart, so the spell cache's refcount only rises on this path.** Wave 17's `W17-S4-04`/`W17-S4-12` closed exactly this class for `core/Inventory.js`; `Spellbook.js` was outside that row's scope and was never swept. `services.getSpell` is `gameData.getSpell(ref, true)` (`boot.js:3646`) → `RCCache.getResource` → `refCount++` (`core/Cache.js:43–49`), and `decRef` evicts only at exactly 0 (`:70–83`). `addSpellInfo` runs once per memorised spell on every `generateSpellInfo()` — i.e. on every cast/refresh that clears the spellinfo cache — so each memorised spell's cache entry accumulates refcounts that no path releases; a later `getSpell` of the same resref is then pinned for the session. The port has the seam (`gameData.freeSpell`, `core/GameData.js:872`) and uses it at 15 other sites (`core/Game.js:1817`, `core/GameScript/GSUtils.js:1736…1963`, `core/Scriptable/Actor.js:1070, 3484, 10188`, `core/EffectQueue.js:956`, `core/Spell.js:162`), so this is one missing call, not an absent mechanism. Upstream's _other_ `Spellbook` `GetSpell` (in `addKnownSpell`'s name lambda, `:521`) also leaks there, so the port matches upstream at that one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `grep -n "FreeSpell" / "gamedata->GetSpell"` on `core/Spellbook.cpp` → 2 gets, 1 free (`:1079`); the same grep on `core/Spellbook.js` for `getSpell` / `freeSpell` → 2 gets (`:327`, `:863`), 0 frees; `core/Cache.js:43–49, 70–83`; `core/GameData.js:866–875`; the 15 `freeSpell` sites listed above                                                                                                                                                                                                                                                                                                                                                                                                                          | high  |

Totals: **0 P0 · 0 P1 · 2 P2 · 1 P3** — kinds: `PARITY` 2 · `DEAD` 1.

---

## §4 Detail

### W18-S4-01 — eight IWD2 effects clone where upstream creates, so `Resistance`/`SourceRef`/`PrimaryType` are inherited

**Oracle.** `CreateEffect` builds a default-constructed `Effect` and sets only seven fields
(`core/EffectQueue.cpp:307–323`), and `struct Effect`'s member initialisers are all `= 0`
(`core/Effect.h:88–117`, incl. `Resistance = 0`, `Duration = 0`, `ProbabilityRangeMax = 0`,
`IsVariable = 0`):

```cpp
std::unique_ptr<Effect> EffectQueue::CreateEffect(ieDword opcode, ieDword param1, ieDword param2, ieWord timing)
{
	if (opcode == 0xffffffff) return nullptr;
	auto fx = std::make_unique<Effect>();
	fx->Target = FX_TARGET_SELF;
	fx->Opcode = opcode;
	fx->ProbabilityRangeMax = 100;
	fx->Parameter1 = param1;
	fx->Parameter2 = param2;
	fx->TimingMode = timing;
	fx->Pos.Invalidate();
	return fx;
}
```

`CreateEffectCopy` is the deliberate opposite (`:366–378`): `std::make_unique<Effect>(*oldfx)` — the whole
field set — then opcode/p1/p2. The five IWD2 call sites use the **first**:

```cpp
// :1779 fx_mace_of_disruption
auto newfx = EffectQueue::CreateEffect(fx_iwd_visual_spell_hit_ref, 0, 8, FX_DURATION_INSTANT_PERMANENT);
newfx->Target = FX_TARGET_PRESET; newfx->Power = fx->Power;
// :1785
newfx = EffectQueue::CreateEffect(fx_death_ref, 0, 8, FX_DURATION_INSTANT_PERMANENT);
```

```cpp
// :1236 fx_cloak_of_fear          // :1391/1395/1399 fx_soul_eater (str/dex/con)
// :1835/1838 fx_rod_of_smithing   // :331       ApplyDamageNearby
```

**Port.** All eight are `ctx.createEffectCopy(fx, "Name", p1, p2)`, and `createEffectCopy` is the clone:

```js
createEffectCopy(oldfx, opcode, param1, param2) {
	const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
	if (op === 0xffffffff || op < 0) return null;
	const fx = oldfx.clone();          // ← the whole field set, incl. Resistance / SourceRef / PrimaryType
	fx.Opcode = op;
	fx.Parameter1 = param1;
	fx.Parameter2 = param2;
	return fx;
}
```

**Consequence, measured.** Probe output (`grb-tmp/audit18/s4-createeffect.mjs`, the real builder and a
real `EffectQueue`), mace of disruption on a level-3 ghoul with a normal on-hit source effect:

```
applied effects: 2
  opcode=273 Resistance=1 Duration=30 Parameter3=7 Parameter4=9 SourceRef="SPWI123" PrimaryType=3 RandomValue=42 ProbMax=100 Target=2 TimingMode=1
  opcode=74  Resistance=1 Duration=30 Parameter3=7 Parameter4=9 SourceRef="SPWI123" PrimaryType=3 RandomValue=42 ProbMax=100 Target=2 TimingMode=1
upstream CreateEffect would give: Resistance=0 Duration=0 Parameter3=0 Parameter4=0 SourceRef="" PrimaryType=0 RandomValue=0 ProbMax=100
```

Three consumers turn those inherited fields into behaviour:

1. **Magic resistance.** `CheckResistances` gates the roll on `fx->Resistance == FX_CAN_RESIST_CAN_DISPEL`
   (`EffectQueue.cpp:1105`) and the constant is **1** (`Effect.h:51`; `FX_NO_RESIST_NO_DISPEL` is 0 at `:49`) — the port's twin is
   `fx.Resistance === 1` (`core/EffectQueue.js:1371`). Upstream's fresh effect has `Resistance = 0 =
FX_NO_RESIST_NO_DISPEL`, i.e. no MR roll at all; a clone of a normal item/spell effect has 1 and is
   rolled. The mace's `Death` therefore becomes resistable (a drow's or a lich's MR can now save it),
   and the shroud-of-flame aura's `Damage` (`applyDamageNearby`) becomes resistable per victim.
2. **Dispel.** `RemoveLevelEffects` keeps only `fx.Resistance & FX_CAN_DISPEL`
   (`core/EffectQueue.js:1017`); `Resistance 1` passes, `Resistance 0` does not — so the cloned effects
   are dispellable where upstream's are not, and the soul-eater's `+1 Str/Dex/Con` (`Duration =
turn_sec`) becomes a dispellable buff.
3. **Immunity.** `check_type` skips the source-name arm when `fx.SourceRef` is empty and the school arm
   when `PrimaryType` is 0 (`EffectQueue.cpp:813–836`; port `:2021–2065`). The clone carries both, so a
   `Protection:Spell2(<parent spell>)` or `Protection:School(<n>)` on the victim now suppresses a
   `Death`/`Damage` that upstream lets through.

**Why P2 and not P1.** Every affected handler is IWD2-only (`IWDOpcodes`), so the BG2:EE default target
is untouched — rule 15's narrower-path grade. Within IWD2 it is a real combat law, not cosmetics.

**Fix shape.** Use the fresh helper at the eight sites: `ctx.createEffect("Death", 0, 8,
FX_DURATION.INSTANT_PERMANENT)` (the `createEffect` in the same ctx is the static-overload twin and is
already correct at `IWDOpcodes.js:483/920/952`). For `applyDamageNearby`, upstream _does_ copy
`Power/DiceThrown/DiceSides/Resource/SourceRef` by hand — so the fix is `createEffect` **plus** those five
explicit assignments, which the port already writes. Pin the field set (a fresh `Death` from
`MaceOfDisruption` has `Resistance === 0 && SourceRef === "" && PrimaryType === 0`), not the call shape.

### W18-S4-02 — the store's conditional stock is evaluated with a `null` shopper

**Oracle** (`core/Store.cpp:50–63`):

```cpp
bool Store::IsItemAvailable(const STOItem* item) const
{
	const Holder<Condition> triggers = item->triggers;
	if (triggers) {
		const Game* game = core->GetGame();
		Scriptable* shopper = game->GetSelectedPCSingle(false);
		return triggers->Evaluate(shopper) != 0;
	}
	return true;
}
```

`GetRealStockSize` (`:65–77`), `GetItem(idx, usetrigger)` (`:162–180`) and `FindItem` (`:182–197`) are the
callers, and none of them takes a shopper — upstream's process-wide `Game` is the supplier.

**Port** (`core/Store.js:166–187`):

```js
isItemAvailable(item, services = {}) {
	if (item.triggers) {
		const shopper =
			services.game?.getSelectedPCSingle?.(false) ??
			services.GameGetSelectedPCSingle?.() ??
			services.getSelectedPC?.() ??
			services.getPC?.() ??
			null;
		return item.triggers.evaluate(shopper) !== 0;
	}
	return true;
}
getRealStockSize(services = {}) { … this.isItemAvailable(item, services) … }
```

**Every** caller passes nothing — neither for the count nor for the trigger-aware item accessor:

```
core/Store.js:230                                    getBagDepositRefusal
core/StoreSession.js:247, 257, 358, 455, 569         getRealStockSize()
core/StoreSession.js:174, 383                        getItem(slot, true)
plugins/GUIScript/GUIScript.js:3963, 4469            getRealStockSize()
plugins/GUIScript/GUIScript.js:3967, 4000, 4038      getItem(index, true)   ← the store pane's GetStoreItem
```

so `services` is `{}` and `shopper` is `null` on every path. `report-unsupplied-services` reports
`getSelectedPC` — the third fallback — as supplied nowhere, and the fourth (`getPC`) exists nowhere either;
the only live supplier would be a caller that passes `{ game }`, and none does. `StoreSession` builds the
`Condition` faithfully (`core/StoreSession.js:106–130`, mirroring `STOImporter.cpp:125–134`) and
`evaluateCondition` is wired (`boot.js:7999–8000`), so the trigger _text_ is compiled and evaluated — with
a `null` sender:

```js
evaluateTrigger(trigger, sender) { … const result = evaluate(sender, trigger, this) | 0; … }
```

**Consequence.** For a store item whose `InfiniteSupply` is a condition strref (the PST / GemRB-V0.0
encoding), `getRealStockSize`/`isItemAvailable`/`getItem(idx, true)` answer as if no PC were selected:
conditions that read the shopper (`CheckStat`, `HasItem`, any object-parameter trigger) take their
no-sender branch, so the item is counted out of the stock size _and_ shifted out of the `GetStoreItem`
index walk (`GUIScript.js:3963–3967`); a handler that dereferences the sender throws out of both, which
runs inside the store pane's fill and inside `getBagDepositRefusal`. On stock BG2:EE data the field is
0/−1, `HasTriggers` stays false and `getRealStockSize` returns at `Store.js:182` — hence P2 under rule
15, exactly the shape of `W17-S4-01`/`W17-S4-02`.

**Fix shape.** Give `Store` (or `StoreSession`) the game and default the parameter:
`getRealStockSize(services = this.services ?? {})`, or pass `{ game }` from the seven sites that already
hold one. Pin the effect (a triggered item is available with the PC that satisfies the condition and
unavailable with one that does not), not the seam call.

---

## §5 Verified clean (wave 19 need not re-read)

**Wave-17 rows re-checked this wave (all 12 of 12; all still hold).**

| Row                                                    | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `W17-S4-01` (efftext)                                  | **fixed, holding** — `boot.js:5188–5197` loads `gameData.loadTable("efftext", true)` and hands it to `registry.init`; `OpcodeRegistry.js:143` is still the only writer of `strref`; the commenting quirk (`#12 DAMAGE`) is preserved by `lookupEffText`'s `valid_signednumber` on the row name (`:33–45`).                                                                                                                        |
| `W17-S4-02` (spellfocus/spldurat/pstflags)             | **fixed, holding and faithful** — `buildSpellTables` (`core/Spell.js:596–646`) reproduces `SpellTables`' ctor column for column (`TranslateStat(col 0)`, unsigned cols 1/2), `boot.js:3748–3760` spreads the three seams into `fxServices` **and** `actorServices`, `boot.js:5129–5134` feeds the two opcode-plugin ctxs. `adjustPSTDurations` (`:561–574`) matches `Spell.cpp:137–161` including `special`'s `ieWord` narrowing. |
| `W17-S4-03` (IDS separator)                            | **fixed, holding** — `IDSImporter.js:196–200` splits on `indexOf(" ")` with the decision recorded in the comment; the vendored tab-separated IWD2/PST `effects.ids` now bind nothing, as upstream binds nothing.                                                                                                                                                                                                                  |
| `W17-S4-04` + `W17-S4-12` (item refcounts)             | **fixed, holding** — `#releaseItem` (`core/Inventory.js:1220–1222`) and 16 call sites, each `free = false`, each after the last read of `ptr.item`; the two deliberate port-addition releases upstream leaks (`:1734, :1738`) are marked as such. `Cache.decRef` eviction is still `refCount === 0` (`core/Cache.js:70–83`).                                                                                                      |
| `W17-S4-05` (`defaultTicksPerSec`)                     | **fixed, holding** — all ten sites read it as a **value** (`PSTOpcodes.js:277, 316, 317, 334, 511`; the IWD twins), and both builders' fallback ctxs carry the number (`IWDOpcodes.js:2575`).                                                                                                                                                                                                                                     |
| `W17-S4-06` / `-07` / `-08` / `-09` (effect-ref names) | **fixed, holding** — `ACVsDamageTypeModifier` at `PSTOpcodes.js:684, 699, 722, 768, 789`; `State:Hold` at `IWDOpcodes.js:251`; `LevelDrainModifier` at `handlers.js:1458, 5386`; `Protection:String` at `handlers.js:2944`. My independent ref census finds **0 unresolvable ref literals** in the three plugins.                                                                                                                 |
| `W17-S4-10` (effect sounds)                            | **fixed, holding** — every FX/PST site passes a `Point` and names its preset/channel: `handlers.js:1678, 1691, 1696` (`spatial`/`hits`), `:2882`, `:2921` (`actions`), `:3184`, `:4296`, `:5295` (`gui`), `PSTOpcodes.js:716` (`magic`), `IWDOpcodes.js:2156` (`monster`).                                                                                                                                                        |
| `W17-S4-11` (`COND_TIMEOFDAY`)                         | **fixed, holding** — `handlers.js:4572` calls `ctx.timeOfDay(fx.IsVariable)`, supplied at `boot.js:3060` as `timeOfDay(timeStruct.getHour(game.gameTime), which)`; no script string is parsed.                                                                                                                                                                                                                                    |

**Registration census, re-derived from scratch** (probe `grb-tmp/audit18/s4-opcodes.mjs`): oracle
`EffectDesc` literals FX 376 / IWD 114 / PST 25 → port 375 / 113 / 25, **0 extras, 0 duplicates, 513
distinct names**, and both "missing" oracle rows are commented out upstream (`FXOpcodes.cpp:496`
`//EffectDesc("Cure:ImprovedInvisible"…)`, `IWDOpcodes.cpp:260` `//EffectDesc("PreventAISlowDown"…)`, with
the handler-only comment `//439 PreventAISlowDown` at `:2897`). `OPS-1`'s 375/113/25 claim is confirmed.

**`EffectQueue`'s resistance limb — read whole, faithful.** `checkLevel` (`core/EffectQueue.js:1305–1325`)
↔ `EffectQueue.cpp:690–734`: the `EFFECT_DICED` arm with `DiceThrown += CasterLevel` under `IsVariable`,
`DICE_ROLL` expanded to `roll(DiceThrown, DiceSides, (int) Parameter1)` (`EffectQueue.h:80`), the
`SAVE_FOR_HALF` feature vs the `(Parameter2 & 3) == 3` fallback, the `NEG`-prefix resource test, the
`NO_LEVEL_CHECK | NO_ACTOR` skip, `Target == FX_TARGET_SELF`, and both level clamps signed.
`checkProbability` ↔ `:737–744` (inclusive bounds). `checkOpcodeImmunity` ↔ `:746–762` (op 101 → `NOT_APPLIED`,
IWD `Opcode2` → `ABORT`, both with the upstream MESSAGE). `checkResistances` ↔ `:1078–1115`: probability →
level → `pstflags && STATE_ANTIMAGIC` → `SS_ANTIMAGIC` → opcode immunity → the `Resistance == 1` MR gate
with the **sequencer exception** (`Sequencer:Activate`) → saves. `checkMagicResistance` ↔ `:951–991`:
self/`SELECTIVE_MAGIC_RES`, `IsEquipped` exemption, the `iwd2fx` d20 + `CasterLevel` + `2 × SpellPenetration`
against `IE_RESISTMAGIC` with the `ROLL16` display, else `RandomValue < val`, then the
`HCStrings::MagicResisted` line plus the MESSAGE log. `checkSaves` ↔ `:994–1076`: `SavingThrowBonus` +
`BonusForParam2(SpellResistance, PrimaryType)` + `BonusAgainstCreature(ACVsCreatureType)` −
`BonusForParam2(SpellFocus)`, the specialist-mage pair under `!pstflags && !iwd2fx && PrimaryType`, the IWD
druid `+2` on fire/electric `Damage`, the 5-arm save loop with the `iwd2fx` `bonus − SavingThrowBonus`
inversion, then `IsSaveForHalfDamage || (isDamage && IsVariable & SaveForHalf)` → evasion
(`GetThiefLevel() > 1 || GetMonkLevel()`, `Parameter1 = 0`, `Evaded2`/`Evaded1` with the `SourceRef`+`SourceType == 2`
split) or `Parameter1 /= 2`; `FailForHalf` and ImprovedEvasion halve on the failed arm. `removeAllEffects`
(`:901–908`) matches `RemoveAllEffects(EffectRef&)`'s resolve-then-return on `< 0`.

**`Spellbook`'s memorisation matrix — read whole, faithful.** Every method in the §2 row is line-equal to
its oracle definition, including the quirk-bearing ones: `addKnownSpell`'s `ORDERED_KNOWN_SPELLS`
`String::compare > 0` insert position and its `ieWord` `++` wrap on the innate/song slot bump
(`core/Spellbook.js:328–333` ↔ `Spellbook.cpp:525–546`), `learnSpell`'s `CountBits(clsmsk) == 1` →
`log2` arm and `getSpellType` fallback (`:640–667` ↔ `:459–501`), `addSpellInfo`'s **`level` local that is
declared 0 and never assigned** (`core/Spellbook.js:873–876` ↔ `Spellbook.cpp:1046–1051`, so the header
walk breaks at the first non-zero `RequiredLevel` on both sides) plus `CastingTime & 0xffff`
(`:888` ↔ `Spellbook.cpp:1077`),
`findUnchargedSpell`'s inversion (set bits are _exclusions_, `level` is 1-based, `findUnchargedSpell`
`:574–592` ↔ `:815–837`), `depleteLevel`'s `last`-ref ordering and `depleteSpell`'s sorcerer-bit cross-call
(`:491–511` ↔ `:894–905`), `createSorcererMemory`'s `SlotCountWithBonus` inner loop (`:536–550` ↔ `:840–851`),
and `copyFrom`'s `SpecialSpell.NoClone` filter (`:933–958` ↔ `:67–104`). The only drift is `W18-S4-03`'s
missing `FreeSpell`.

**`Projectile::DoStep` — read whole, faithful** (`core/Projectile.js` `doStep` ↔ `Projectile.cpp:681–792`):
the `pathcounter`/`0x7ffe` intro-trail block, the `!path` and `Pos == Destination` early returns, the
`PTF_SMOKE && SmokeSpeed` guard and the per-trail modulo, the `PEF_LINE` arm (explosive vs `SetDelay(100)`
fading phase), `timePerPx = (unsigned)(Ticks2Ms(1) / Speed)`, `timePerStep = 2 * max(1, timePerPx)`, the
`count` walk advancing `timeStartStep` in lockstep, `PEF_CONTINUE` → `lineTarget(start, step + 1)`,
`setOrientation(step.orient, false)`, the `travelData.sound->SetPosition(Pos)`, the `step == last` exit with
`NewOrientation = Orientation`, `PSF_SPARKS` → `drawSpark`, and the two-branch `delta` interpolation with
`Math.trunc` on each division (matching C++ integer division of non-negative operands). The `Speed == 0`
`assert` becomes a once-logged return (documented port addition in place).

**Store/other seams read and clean**: `Store::AcceptableItemType`'s branch order (wave 17) is unchanged and
its `services.hasFeature` default is documented; `GameData.saveStore` ↔ `GameData.cpp:378–402` (every
`error()` limb, the `forgetStore` seam, the `stores.delete` that upstream's `stores.erase` models);
`getSpell` returns the cached object and `freeSpell` decRefs (`:866–875` ↔ `:206–209`); `2DAImporter`'s
`queryField` `"*"`→default, `rowIndex`/`columnIndex` case-insensitive compare and `findTableValue`'s
`valid_signednumber` match (`plugins/2DAImporter/2DAImporter.js:205–284` ↔ `2DAImporter.cpp:102–183`).

**Vendored data (mechanical this wave).** Key counts re-counted from the mount modules and unchanged:
`unhardcoded` bg2 102 · bg2ee 89 · iwd2 474 · pst 304 · shared 110 (`unhardcoded/pst/` has 305 entries: the
304 files plus the `source/` directory, r2020); `override` bg2 5 · bg2ee 6 · iwd2 3 · shared 5 · pst 0
(`41parena.bcs` allowlisted r1961; `pst` unvendored r2020). I did **not** re-run wave 17's byte comparison,
so the "0 missing, 0 extra, 0 content differences" verdict is inherited, not re-earned.

**Rule-12/21 markers in the slice.** `grep -n "TODO|FIXME|XXX|not implemented"` across the 21 core files and
8 plugins returns only upstream's own markers (`Projectile.js:1353` "empirical, upstream TODO kept",
`handlers.js:5669`, `IWDOpcodes.js:918, 1468, 1471, 1828, 1829`) plus one faithful "not implemented
upstream" (`PSTOpcodes.js:402–404` ↔ `PSTOpcodes.cpp:1170–1174`). No `"… is not ported yet"` refusal covers
code that is ported. `check-catch-logs`, `check-refusal-logs` and `check-loop-bounds` are green repo-wide
and were not re-aimed at this slice individually.

---

## §6 Blind spots

1. **~330 FX / ~97 IWD / ~16 PST handler bodies are still screen-only.** This wave read nine of them in
   full; the screen cannot see a swapped `if/else`, a wrong `FX_RESULT` arm, or a right-call/wrong-argument.
   The ranked remainder for wave 19 (highest value first): `fx_puppet_identity` (`FXOpcodes.cpp:~6820–6940`,
   the arm `W17-S4-08` sat in, still never read end to end), `fx_apply_effect_copy`-family tails
   (`:5372–5483`), `fx_set_charmed_state`'s `Parameter2` fallthrough block re-checked against the port's
   grouped `case`s, `PSTOpcodes.cpp:745–1020` (`fx_overlay`, 18 arms — wave 17 read the structure but the
   row it found was in `convertTiming`, so the arms themselves are still unverified), `IWDOpcodes.cpp:2188–2230`
   and `:1124–1192` (now read), then `fx_animal_rage` (`:1508–1563`), `fx_harpy_wail` (`:1880–1909`),
   `fx_call_lightning` (`:3066–3104`) — all three sit beside bodies I did read and share their seams.
2. **`Projectile.js` beyond `doStep`/`setup` (≈2 200 lines).** `payload`, `endTravel`, `getNextExplosionState`,
   `nextTarget`, `setupWall`, `lineTarget`'s path walk and `secondaryTarget` were not read this wave, and the
   normalised token diff is polluted by the `PEF.X` vs `PEF_X` naming split, so it is close to useless for
   this file. The travel/explosion machine remains the least-read large file in the slice (waves 13/14,
   nobody since).
3. **`GameData.js`'s cache and the four inherited importers.** `getConstitutionBonus`/`getCharismaBonus`/
   `getLoreBonus`/`getWisdomBonus`, `readResRefTable`, `getEffect`'s clone path were read in wave 17; this
   wave I read only `saveStore`/`freeSpell`/`getSpell`. `StorePricing.js`, `SPLImporter` (the whole
   `importExtHeader`/`getCastingSound` limb), `PROImporter` (`parsePro`/`readExtension`, incl. the
   `PRO_AREA_EXTENSION` arm) and the `2DAImporter` **writer** half are inherited from waves 15/16 and were
   **not** re-derived here — if wave 19 wants them closed, they need one focused read each, not a census.
4. **`EffectQueue.js`'s remaining ~1 300 unread lines**: `countEffects`' four overloads, `addAllEffects`'
   resistance parameter plumbing, `applyEffectCopy`, `affectAllInRange`, `dump`, and the `SPECIAL_UNDO`
   refresh path at `:930–975` (read only at the flag gate).
5. **`W18-S4-01`'s blast radius is derived, not observed.** I proved the field inheritance with the real
   builder and a real `EffectQueue`, and I proved each consuming gate from source, but I did not boot IWD2,
   so the _frequency_ (how often an IWD2 item effect sets `Resistance 1`, which is what makes the MR roll
   fire) is unmeasured. A one-line probe over a real IWD2 `ITM`/`SPL` set answers it; until then the row is
   filed on the mechanism at P2, ceiling "P1 on an IWD2 mount with spell-MR gear".
6. **`W18-S4-02`'s visible size needs one data probe** — a PST-style `STO` whose `InfiniteSupply > 0`, plus
   the condition text, to see whether the arm answers `false` (item hidden) or throws (store pane broken).
   I did not have the data; the row is filed on the dead seam, like `W17-S4-01`/`02`.
7. **`EffectQueueFactory.js`, `ItemMgr.js`, `ProjectileMgr.js`, `PolymorphCache.js`** remain field/abstract
   census only, as in every prior wave — nothing to read against (upstream is a header contract).
8. **`ProjectileServer.js` (185 lines)** is still mechanical-only; it is small enough to read whole in one
   sitting and is the natural companion to blind spot 2.
