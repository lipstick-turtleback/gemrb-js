# S4 — effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles

**Tree state:** branch `truthfulness-sweep`, `git rev-parse --short HEAD` = **6c98bad5** (r1763).
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only). Report is the only file written.

**Scope (mine alone).**

```
core/Effect.js  EffectQueue.js  EffectQueueFactory.js  OpcodeRegistry.js
core/GameData.js  Table.js  RNG.js  CombatDetails.js
core/Item.js  ItemMgr.js  Inventory.js  Store.js  StorePricing.js  StoreSession.js
core/Spell.js  Spellbook.js  PolymorphCache.js
core/Projectile.js  ProjectileMgr.js  ProjectileServer.js
plugins/FXOpcodes/{handlers.js, FXOpcodes.js}  plugins/IWDOpcodes/IWDOpcodes.js
plugins/PSTOpcodes/PSTOpcodes.js
plugins/{ITMImporter, SPLImporter, STOImporter, PROImporter, EFFImporter, 2DAImporter}
includes/ie_*.js   data/unhardcoded/*
```

---

## §1 Verdict

This slice is a **faithful port with one concrete data-path bug and no structural gap** in the
BG2:EE target. Method coverage is complete in both directions: 62/62 `EffectQueue`, 49/49
`GameData`, 87/87 `Inventory`, 43+ctor/44 `Spellbook`, 63+ctor/64 `Projectile`, 16+ctor/17
`Store`, 13/13 `Item`, 7/7 `Spell`, 6/6 `Effect`, 5/5 `EffectQueue`-globals — **zero missing
names, zero invented names**; the six importer plugins fold `Open/GetX/GetFeature/PutX` into
`parseX/putX` factory functions, which is the documented single-file-importer replacement.

The registration surface is **exactly** at parity and I re-derived it independently rather than
trusting waves 13/14: **375 active FX + 113 active IWD + 25 PST `EffectDesc` rows, 0 missing,
0 invented, 0 flag mismatches** (the two "extra" rows my first pass found — `Cure:ImprovedInvisible`
and `PreventAISlowDown` — are commented out upstream at `FXOpcodes.cpp:496` / `IWDOpcodes.cpp:260`).
BG2 gating also verifies on real data: BG2:EE's `effects.ids` carries **354 rows, max opcode 367,
and every name binds** to one of the 513 registered descriptors, so `Globals::Init` runs without a
single "Couldn't assign effect".

A mechanical sweep I ran over **all 513 registrations** (477 direct handler pairs, comments
stripped) found **no handler that ignores a `Parameter1..6` upstream reads**; the single extra read
(`ForceSurgeModifier` → `Parameter2`) is upstream's `STAT_MOD_VAR` macro, which my extractor cannot
see. That is a materially better coverage statement than waves 13/14 could make.

The dominant failure class is again **truthfulness debt**, not machinery: 7 of 9 rows are stale
cites, and a semantic named-cite sweep of my own files (472 named cites checked, 24 flagged, 16
confirmed by opening both sides) found **16 wrong ranges that the mechanical
`check-oracle-cites` gate cannot see** — filed as five rows (W16-S4-03…07). The one real functional
defect is an importer field that is decoded and then dropped (`ITMExtHeader.MeleeAnimation`), which
silently pins every armed actor's attack-stance distribution to `[0,0,0]`. The one structural gap is
that `data/unhardcoded/` ships only `bg2`, `bg2ee` and `shared`: IWD2 and PST get **no engine tables
at all**, recorded only in a code comment, not in `decisions.md`.

Residual risk is the IWD2/PST opcode bodies (I read ~5 of 138 by hand) and `Projectile.js`
(censused only in this wave).

---

## §2 Coverage

Depth legend: **deep** = read line-by-line against the oracle · **medium** = the whole file at least
once plus a branch-diff of its load-bearing functions · **mechanical** = name/field/registration
census only, stated as such.

| Engine file (loc)                          | Oracle                                                                             | Method census                                                                                                                             | Depth                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Effect.js` (320)                     | `core/Effect.cpp` (186), `Effect.h`                                                | 6/6 defs present                                                                                                                          | **deep** (whole file)                                                                                                                                                                                                                                                                                          | faithful (copy/equals/hasDuration/persistent/prepareDuration limb for limb); 1 stale cite → W16-S4-07                                                                                    |
| `core/EffectQueue.js` (2230)               | `core/EffectQueue.cpp` (2520), `EffectQueue.h` (387)                               | **62/62**                                                                                                                                 | **medium** — read `checkSavingThrow`/`checkSaves`/`bonusForParam2`/`maxParam1`/`bonusAgainstCreature`/`removeAllEffects*`/`applyEffect` head, the W15 arms, and the whole opcode-binding path; **~1 500 of 2 230 lines not read**                                                                              | W15-01/02/03 hold; 6 stale cites → W16-S4-03                                                                                                                                             |
| `core/EffectQueueFactory.js` (26)          | _(none — port addition)_                                                           | n/a                                                                                                                                       | **deep**                                                                                                                                                                                                                                                                                                       | documented in `decisions.md:340` (S4-08 closed)                                                                                                                                          |
| `core/OpcodeRegistry.js` (183)             | `EffectQueue.cpp:34–160` (`Globals`)                                               | folded (`Globals::Init/FindEffect/ResolveEffectRefImp/RegisterOpcodes`)                                                                   | **deep**                                                                                                                                                                                                                                                                                                       | faithful, incl. the FATAL-throwing unregistered-name path (`Logging.js:206` mirrors upstream `error()`); copy-vs-`poi->opcode` nuance is unobservable (nothing reads `Opcodes[].opcode`) |
| `plugins/FXOpcodes/handlers.js` (6223)     | `plugins/FXOpcodes/FXOpcodes.cpp` (8677)                                           | **375/375 registered**, 333 handler defs                                                                                                  | **medium** — full mechanical Parameter/stat/flag diff over 375 rows + ~30 bodies hand-read (`fxSetDiseased`, `fxSetBlind`, `fxApplyEffect`, `fxApplyEffectCurse`, `fxApplyEffectRepeat`, `fxStoreSpellSequencer`, `fxMirrorImageSpell`, `fxChangeBardSong`, `fxForceSurge`, `fxFloatText`, `fxSelectSpell`, …) | bodies faithful on everything read; **`_APPLY_EFFECT_EE_OPS` list re-derived number by number — identical**                                                                              |
| `plugins/FXOpcodes/FXOpcodes.js` (8)       | same                                                                               | metadata stub → `handlers.js`                                                                                                             | mechanical                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                       |
| `plugins/IWDOpcodes/IWDOpcodes.js` (2677)  | `IWDOpcodes.cpp` (3372)                                                            | **113/113 registered**, 112 handler defs                                                                                                  | **mechanical** + 3 bodies (`fx_soul_eater`, `fx_projectile_use_effect_list`, `fx_persistent_use_effect_list`)                                                                                                                                                                                                  | parameter/stat diff clean; **~109 bodies unread** (§6); ledger row says `functions: 0` → W16-S4-09                                                                                       |
| `plugins/PSTOpcodes/PSTOpcodes.js` (970)   | `PSTOpcodes.cpp` (1256)                                                            | **25/25 registered**, 22 defs                                                                                                             | **mechanical** + 2 bodies (`colorBoundInfringed`, `fx_tint_screen`)                                                                                                                                                                                                                                            | clean; `ColorBoundInfringed`'s 77/154/25 zip is reproduced verbatim                                                                                                                      |
| `core/GameData.js` (1820)                  | `GameData.cpp` (1114)                                                              | **49/49**                                                                                                                                 | **medium** — read `loadTable`, `getItem/freeItem`, `getSpell/freeSpell`, `getEffect`, `getStore/saveStore`, `getXPBonus`, `getDifficultyMod`, `getColor/preloadColors/modifyColor`, `getSpecialSpell(s)`, `getSpellAbilityDie`, `getResRefFrom2DA`; **~1 300 of 1 820 lines not read**                         | wave-13 S4-02/S4-15 cites confirmed fixed; no divergence found in what I read                                                                                                            |
| `core/Table.js` (110)                      | `core/TableMgr.h` (94) + `2DAImporter.cpp`                                         | 12 interface members, folded onto `Table2da` (documented)                                                                                 | **deep**                                                                                                                                                                                                                                                                                                       | behaviour faithful; 4 stale cites → W16-S4-04                                                                                                                                            |
| `core/RNG.js` (239)                        | `core/RNG.cpp` (46), `RNG.h` (100)                                                 | 1 def + ctor + free functions                                                                                                             | **deep** (whole file)                                                                                                                                                                                                                                                                                          | `mt19937_64`, `uniform_int_distribution`, `generate_canonical`, the three `rand` quirks, `timeSeed` and `roll` all match; 2 stale cites → W16-S4-06                                      |
| `core/CombatDetails.js` (107)              | `GUIScript.cpp:12089–12179` (`GemRB.GetCombatDetails`)                             | 1 export                                                                                                                                  | **medium**                                                                                                                                                                                                                                                                                                     | faithful incl. the ERROR line and the silent dead-actor return                                                                                                                           |
| `core/Item.js` (540)                       | `core/Item.cpp` (293), `Item.h` (252)                                              | **13/13**                                                                                                                                 | **medium** — read `ITMExtHeader`, `getWeaponHeaderNumber`, `getDamageAmount`, `getWieldedGradient`+cite, the field block vs `Item.h:152–253`                                                                                                                                                                   | field set matches `Item.h` exactly; S4-04 cite fixed                                                                                                                                     |
| `core/ItemMgr.js` (8)                      | `core/ItemMgr.h` (abstract)                                                        | n/a (abstract)                                                                                                                            | mechanical                                                                                                                                                                                                                                                                                                     | ok (contract lives in `GameData`/`CREImporter`)                                                                                                                                          |
| `core/Inventory.js` (2073)                 | `Inventory.cpp` (2236), `Inventory.h` (372)                                        | **87/87**                                                                                                                                 | **medium** — read `dropItemAtLocation` (both overloads), `updateWeaponAnimation`, `updateShieldAnimation`, `addSlotItem/Res`, `whyCantEquip`, `killSlot`, the equip/unequip chain; ~900 lines unread                                                                                                           | drop/gold/stack law faithful; **the MeleeAnimation consumer is fed a `[0,0,0]`** → W16-S4-01                                                                                             |
| `core/Store.js` (406)                      | `Store.cpp` (359), `Store.h` (201)                                                 | **16/16** (+ctor)                                                                                                                         | **deep** (whole file vs whole .cpp)                                                                                                                                                                                                                                                                            | faithful, incl. the `RechargeItem` truth table, `AcceptableItemType` flag algebra, `AddItem` stack rounding, `FindItem` overload split; field set = `Store.h` byte for byte              |
| `core/StorePricing.js` (45)                | `GUISTORE.py:1747–1801` (`GetRealPrice`)                                           | 1 export                                                                                                                                  | **deep**                                                                                                                                                                                                                                                                                                       | re-derived from the Python: markup ±5, depreciation floor 20, jewelry zeroing, `//100` flooring, the 1 gp floor — all exact                                                              |
| `core/StoreSession.js` (647)               | `GUIScript.cpp` `ChangeStoreItem`/`IsValidStoreItem`/`StealFailed` + `GUISTORE.py` | 24 members                                                                                                                                | **medium** — read `steal`, `canSteal`, `sell`/`sellSelected`/`saleQuote`/`#sell`, `identify`, `getRoomPrice`/`rentRoom`, `buyDrink`/`buyCure`, `buy`; `changeStoreItem`/`changeSelectedStoreItem`/`transferBetweenStores` skimmed                                                                              | steal/price/capacity/bag law faithful; 1 borderline cite                                                                                                                                 |
| `core/Spell.js` (648)                      | `Spell.cpp` (385), `Spell.h` (162)                                                 | **7/7**                                                                                                                                   | **medium** — `getEffectBlock` duration/focus/parameter chain read in full                                                                                                                                                                                                                                      | faithful incl. the kept `IE_SPELL_TYPE_SONG=3`-is-PSION quirk (`Spell.cpp:251`)                                                                                                          |
| `core/Spellbook.js` (997)                  | `Spellbook.cpp` (1156), `Spellbook.h` (249)                                        | **43/43** (+ctor)                                                                                                                         | **medium** — `bonusSpells`, `memorizeSpell`, `getMemorizableSpellsCount`, `getSpellLevelCount`, `haveSpell`, `depleteLevel`, `setCustomSpellInfo` read; the memorisation matrix skimmed                                                                                                                        | S4-02/S4-14 fixes hold; S4-05 cites fixed                                                                                                                                                |
| `core/PolymorphCache.js` (22)              | `PolymorphCache.h`                                                                 | 0 methods (field-only struct)                                                                                                             | mechanical                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                       |
| `core/Projectile.js` (2358)                | `Projectile.cpp` (2257), `Projectile.h` (458)                                      | **63/63** (+ctor)                                                                                                                         | **mechanical** in this wave (waves 13/14 deep-read `DoStep`/`GetNextExplosionState` and all 65 methods)                                                                                                                                                                                                        | S4-06 cites fixed; not re-read here                                                                                                                                                      |
| `core/ProjectileMgr.js` (30)               | `ProjectileMgr.h` (abstract)                                                       | n/a                                                                                                                                       | mechanical                                                                                                                                                                                                                                                                                                     | ok                                                                                                                                                                                       |
| `core/ProjectileServer.js` (185)           | `ProjectileServer.cpp` (243), `.h`                                                 | **9/9** (+ctor)                                                                                                                           | medium — AP_RESCNT/MAX_PROJ_IDX/PAF_VVC + the constructor's `gemprjtl` load                                                                                                                                                                                                                                    | S4-06 (`Interface::Setup`) cite gone; no divergence                                                                                                                                      |
| `plugins/ITMImporter/ITMImporter.js` (581) | `ITMImporter.cpp` (364)                                                            | 4 class defs → folded into `parseItm`/`importItem`/`importExtHeader`/`getProficiency`/`zzWeaponMap`/`addZzFeatures`/`findWeaponExtHeader` | **medium-deep** — main header + ext header decode compared field by field, plus `GetProficiency`, `AddZZFeatures`, the `ProjectileType` UB note                                                                                                                                                                | **W16-S4-01** (MeleeAnimation dropped) + **W16-S4-08** (comment offsets) ; S4-10/S4-11 records hold                                                                                      |
| `plugins/SPLImporter/SPLImporter.js` (434) | `SPLImporter.cpp` (237)                                                            | 5 defs → `parseSpl`/`importSpell`/`importExtHeader`/`getCastingSound`                                                                     | **medium** — header sizes (114/40), ext-header chain, `GetFeature` stamping                                                                                                                                                                                                                                    | faithful; `GetFeature` cite is a body-range cite (not a finding)                                                                                                                         |
| `plugins/STOImporter/STOImporter.js` (246) | `STOImporter.cpp` (375)                                                            | 14 defs → `parseSto`/`putStore`                                                                                                           | **medium** — whole header vs `STOImporter.cpp:57–110`, the V9.0 branch, item/drink/cure records                                                                                                                                                                                                                | S4-12 (STORV9.0) record holds; 3 stale cites → W16-S4-05                                                                                                                                 |
| `plugins/PROImporter/PROImporter.js` (351) | `PROImporter.cpp` (150)                                                            | 4 defs, `class PROImporter extends ProjectileMgr`                                                                                         | **mechanical** (wave 15 read it field for field; not re-read)                                                                                                                                                                                                                                                  | no new finding                                                                                                                                                                           |
| `plugins/EFFImporter/EFFImporter.js` (470) | `EFFImporter.cpp` (291)                                                            | 6 defs → `parseEff`/`importEffect`/`readEffectV1`/`decodeCreEffect`/`putEffectV2`                                                         | **mechanical** + V1/V2 size constants verified (48 / 16+256)                                                                                                                                                                                                                                                   | S4-13 record holds                                                                                                                                                                       |
| `plugins/2DAImporter/2DAImporter.js` (369) | `2DAImporter.cpp` (199)                                                            | free functions + `Table2da` methods (upstream `p2DAImporter` methods)                                                                     | **medium-deep** — `explodeSpace`, `readLines`, `parse2da` token law, the query pair                                                                                                                                                                                                                            | faithful to `Open()`/`QueryField`; no divergence                                                                                                                                         |
| `includes/ie_*.js`                         | `includes/*.h`                                                                     | token census                                                                                                                              | mechanical                                                                                                                                                                                                                                                                                                     | `ie_feats.js` 31/64 spot-verified against `ie_feats.h`; `IE_SPL.*` == `Spell.h:42–47`                                                                                                    |
| `data/unhardcoded/*` (8223)                | `unhardcoded/{bg2,bg2ee,shared}`                                                   | 102 + 89 + 110 keys = 301/301 files                                                                                                       | **census** + key-set checks                                                                                                                                                                                                                                                                                    | byte-identical key sets; **iwd2 (474) / pst (305) absent** → W16-S4-02                                                                                                                   |
| `includes/ie_stats.js`                     | `ie_stats.h`                                                                       | spot only                                                                                                                                 | mechanical                                                                                                                                                                                                                                                                                                     | not audited beyond the SPL/feat constants I needed                                                                                                                                       |

---

## §3 Findings

| #         | Sev    | Kind            | Port (file:line)                                                                                             | Oracle cite                                                                                                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Evidence                                                                                                                                                                                                                                                         | Conf. |
| --------- | ------ | --------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W16-S4-01 | **P2** | BUG             | `plugins/ITMImporter/ITMImporter.js:28–80` (`importExtHeader`), consequence at `core/Inventory.js:1996,2016` | `ITMImporter.cpp:314–346`, `Inventory.cpp:1982`, `Movable.cpp:78–82`                                                                                    | the ext header's three `MeleeAnimation` words are decoded (`:503`) but never copied onto `ITMExtHeader`, so `header.MeleeAnimation` is always the ctor default `[0,0,0]` and `AttackMovements` is zeroed for every armed actor: the stance roll can never pick BACKSLASH or SLASH, so every attack plays JAB                                                                                                                                                   | decoded `meleeAnimation: [readWord(),readWord(),readWord()]` at `ITMImporter.js:503`; `ITMExtHeader` ctor `MeleeAnimation=[0,0,0]` `Item.js:119`; `importExtHeader` assigns 20 fields and not this one; live data probe: `sw1h01.itm` ext0 `meleeAnim=[50,50,0]` | high  |
| W16-S4-02 | **P2** | MISSING-FEATURE | `data/unhardcoded/` (3 files), `core/Resources/game-sources.js:163–166`                                      | `unhardcoded/iwd2/` (474 files), `unhardcoded/pst/` (305), `unhardcoded/bg1/` (163), `bgee/` (183), `iwd/` (387), `how/` (390); `Interface.cpp:388–399` | the vendored engine-table set covers only `bg2`/`bg2ee`/`shared`, so `UNHARDCODED_BY_TYPE[gameType]` is `null` for iwd2/pst and those boots mount **no** type tables — `effects.ids`, `gemprjtl.ids`, `classes.2da`, `itemtype.2da`, `clskills.2da`… all resolve only from `shared`, where those names do not exist; the deferral is stated in a code comment but has **no `decisions.md` entry**                                                              | `Object.keys` census: shared 110 / bg2 102 / bg2ee 89; `effects.ids` lives in `unhardcoded/bg2/only`; `UNHARDCODED_BY_TYPE` has exactly two keys; `grep unhardcoded docs/engine/decisions.md` → 0 hits                                                           | high  |
| W16-S4-03 | P3     | STALE           | `core/EffectQueue.js:514, 574, 582, 667, 680, 856`                                                           | `EffectQueue.cpp:2069`, `2145`, `2229`, `2340`, `1823/1841`, `2173`                                                                                     | six named cites land on a **different function** inside the same file: `HasOpcodeWithResource` cites `2296–2307` (that is `check_type`'s tail), `HasAnyDispellableEffect` cites `2157–2165` (that is `dump`), `HasHostileEffects` cites `2145–2155` (that is `HasAnyDispellableEffect`), `GetEffectOrder` cites `2250–2261` (that is `GetSavedEffectsCount`), `DecreaseParam1OfEffect` cites `2263–2280`, `HackColorEffects` cites `2472–2482` (actual `2173`) | each range opened in the oracle; e.g. `sed -n '2250,2261p'` is `GetSavedEffectsCount`, `GetEffectOrder` is at `2229`                                                                                                                                             | high  |
| W16-S4-04 | P3     | STALE           | `core/Table.js:35, 40, 51, 66`                                                                               | `2DAImporter.cpp:82, 87, 102, 116`                                                                                                                      | four cites are shifted +5/+6: `GetRowCount` cites `88–91` (def `82–86`), `GetColNamesCount` cites `93–96` (def `87–90`), `QueryField` cites `107–118` (def `102–114`), `QueryDefault` cites `120–123` (def `116–118`)                                                                                                                                                                                                                                          | `grep -n` on the oracle gives 82/87/102/116; the cited lines hold the next function's opening                                                                                                                                                                    | high  |
| W16-S4-05 | P3     | STALE           | `plugins/STOImporter/STOImporter.js:70, 216, 236`                                                            | `STOImporter.cpp:22`, `264`, `316`                                                                                                                      | `Open` cites `38–155` (def `22–46`, and `:48` is `GetStore`), `PutHeader` cites `315–321` (def `264–312`), `PutItems` cites `340–353` (def `316–344`) — every cite points past the function it names                                                                                                                                                                                                                                                           | `grep -n "bool STOImporter::Open\|PutHeader\|PutItems"`                                                                                                                                                                                                          | high  |
| W16-S4-06 | P3     | STALE           | `core/RNG.js:229, 236`                                                                                       | `RNG.h:82`, `RNG.h:90`                                                                                                                                  | `RandomPoint` cites `RNG.h:88–94` (def `82–86`), `RandomFlip` cites `RNG.h:96–99` (def `90–92`)                                                                                                                                                                                                                                                                                                                                                                | `grep -n "RandomPoint\|RandomFlip" _blobs_/…/core/RNG.h`                                                                                                                                                                                                         | high  |
| W16-S4-07 | P3     | STALE           | `core/Effect.js:269`                                                                                         | `Effect.cpp:150–177`                                                                                                                                    | `Persistent` cites `Effect.cpp:157–183`: the range starts 7 lines into the body and ends 6 lines **past the closing brace** — the same "cited end is not the brace" class as wave-15 W15-26                                                                                                                                                                                                                                                                    | `grep -n "bool Effect::Persistent"` → 150; `sed -n '174,180p'` shows the closing brace at 177                                                                                                                                                                    | high  |
| W16-S4-08 | P3     | STALE           | `plugins/ITMImporter/ITMImporter.js:410–440` (decode comments)                                               | `ITMImporter.cpp:129–215`                                                                                                                               | the main-header hex offsets in the decode comments are uniformly **+8** wrong (`itemType` "0x1c" vs real `0x14`, `usabilityBitmask` "0x1e" vs `0x16`, `animationType` "0x22" vs `0x1a`, `minLevel` "0x24" vs `0x1c`, …), while the sequential reads are correct — so the comment mis-documents the format it decodes                                                                                                                                           | raw `SW1H01.itm`: `0x10`=flags dword, `0x14`=itemType word `0x14` (long sword), `0x16`=usability dword, `0x1a`="S0"                                                                                                                                              | high  |
| W16-S4-09 | P3     | STALE           | `port-manifest.json` → `plugins/IWDOpcodes/IWDOpcodes.js` row                                                | `IWDOpcodes.cpp` (3372 lines, 112 `fx_` definitions, 113 registrations)                                                                                 | the ledger row carries `"functions": 0` against a 3372-line source, while `FXOpcodes` (`666`) and `PSTOpcodes` (`44`) carry real counts — the row cannot be used to size the remaining work, and its own `notes` describe dozens of ported handlers                                                                                                                                                                                                            | row printed from `port-manifest.json`; opcode census 113/113                                                                                                                                                                                                     | high  |

Totals: **0 P0 · 0 P1 · 2 P2 · 7 P3** — kinds: `BUG` 1 · `MISSING-FEATURE` 1 · `STALE` 7.

---

## §4 Detail (P0/P1/P2)

### W16-S4-01 — `ITMExtHeader.MeleeAnimation` is decoded and then dropped

**Oracle** (`plugins/ITMImporter/ITMImporter.cpp:314–320`) reads three words into the header and
`core/Inventory.cpp:1982` consumes them:

```cpp
for (unsigned short& i : eh->MeleeAnimation) { str->ReadWord(i); }      // :314-316
...
if (header) meleeAnimation = header->MeleeAnimation;                    // Inventory.cpp:1982
Owner->SetUsedWeapon(AnimationType, meleeAnimation, WeaponType);        // :1985
```

`Actor::SetUsedWeapon` hands them to `Movable::SetAttackMoveChances` (`Actor.cpp:10048`) →
`AttackMovements = amc` (`Movable.cpp:114`), which is the _only_ consumer and drives the stance
roll at `Movable.cpp:75–84`:

```cpp
int random = RAND(0, 99);
if (random < AttackMovements[0]) SetStanceDirect(IE_ANI_ATTACK_BACKSLASH);
else if (random < AttackMovements[0] + AttackMovements[1]) SetStanceDirect(IE_ANI_ATTACK_SLASH);
else SetStanceDirect(IE_ANI_ATTACK_JAB);
```

**Port.** `plugins/ITMImporter/ITMImporter.js:503` decodes the words correctly:

```js
meleeAnimation: [ms.readWord(), ms.readWord(), ms.readWord()], // 0x2c, 0x2e, 0x30
```

but `importExtHeader` (`:28–80`) copies 20 fields and **not this one**, so every
`ITMExtHeader` keeps the constructor default from `core/Item.js:119`:

```js
this.MeleeAnimation = [0, 0, 0];
```

`core/Inventory.js:2016` then reads the empty default:

```js
const header = itm.getWeaponHeader?.(false);
if (header?.MeleeAnimation) meleeAnimation = header.MeleeAnimation; // always [0,0,0]
this.Owner?.setUsedWeapon?.(animationType, meleeAnimation, weaponType);
```

**Consequence.** With `AttackMovements = [0,0,0]`, `random < 0` and `random < 0+0` are both false
for every `RAND(0,99)`, so `SetStanceDirect` always takes the `IE_ANI_ATTACK_JAB` arm. Upstream
BG2:EE authors a distribution per weapon — the real `SW1H01.itm` (long sword) ext header 0 is
`meleeAnim=[50,50,0]`, i.e. 50 % backslash / 50 % slash and never jab. Every armed actor in the
port therefore attacks with the wrong animation, on the default target, for every weapon. Only the
attack _stance_ is affected (`AttackStance` is set separately at `Actor.js:9675`), which is why this
is P2 and not P1: no damage, to-hit or timing law changes.

**Fix shape.** Assign `eh.MeleeAnimation = [...(h.meleeAnimation ?? [0,0,0])];` in
`importExtHeader`, and pin it from a real ITM ext header (or a synthetic 56-byte header) plus an
`Inventory.updateWeaponAnimation` case that reaches `setUsedWeapon` with a non-zero array.

### W16-S4-02 — IWD2 and PST have no `unhardcoded` engine tables

**Oracle.** GemRB ships `unhardcoded/<type>/` per game and mounts its own type's directory plus
`shared` below the game files (`core/Interface.cpp:388–399`). File counts in the blob:
`bg1 163 · bg2 102 · bg2ee 89 · bgee 183 · how 390 · iwd 387 · iwd2 474 · pst 305 · shared 110`.

**Port.** `packages/engine/src/data/unhardcoded/` vendors three sets (`bg2.js` 102 keys,
`bg2ee.js` 89, `shared.js` 110 = 301/301 of the three it claims) and
`core/Resources/game-sources.js:163–166` maps only two game types:

```js
const UNHARDCODED_BY_TYPE = Object.freeze({ bg2ee: UNHARDCODED_BG2EE, bg2: UNHARDCODED_BG2 });
```

`createGameSources` then passes `unhardcoded: UNHARDCODED_BY_TYPE[settings.GameType] ?? null`
(`:218`, `:242`) and `initializeSearchPath` mounts `shared` alone. The tables those boots lose are
not optional decorations: `unhardcoded/bg2/effects.ids` and `gemprjtl.ids` are the symbol tables
`Globals::Init` (`EffectQueue.cpp:80–84`) and `ProjectileServer` need, and `classes.2da`,
`clskills.2da`, `itemtype.2da` are rule tables. The consequence on an iwd2/pst boot is the whole
effect system failing its own "A critical scripting file is missing!" check and every opcode left
unbound — loudly, so rule 12 is satisfied, but totally.

**Why P2 and not P1.** Rule 15 makes IWD2:EE/PST:EE _later_ targets and the BG2:EE default path is
untouched. What makes it a finding rather than an accepted deferral is the record: the deferral is
only in a code comment ("the port vendors the types it targets"), and `docs/engine/decisions.md`
contains no `unhardcoded` entry at all — so nothing in the ledger tells a future round that the
`iwd2`/`pst` mount is intentionally empty rather than forgotten. Either vendor the two sets (1.4 MB
of text) or record the deferral with its reason.

---

## §5 Verified clean (wave 17 need not re-read)

**Opcode registration surface (independently re-derived, not taken from waves 13/14).**

- `EffectDesc` row census: **375** active FX rows, **113** active IWD rows, **25** active PST rows
  (comment lines skipped). The two apparent extras my first pass saw — `Cure:ImprovedInvisible`
  (`FXOpcodes.cpp:496`) and `PreventAISlowDown` (`IWDOpcodes.cpp:260`) — are **commented out**
  upstream, so the port's 375/113/25 is exact.
- Name-set equality both ways: **0 missing, 0 invented** in all three tables; no duplicate names;
  no name overlap between the three plugins (so `qsort`/bsearch tie-breaking is moot).
- Flag equality per name: **0 differences** over 513 rows against `EffectQueue.h:145–153`
  (`DICED 1 · NO_LEVEL_CHECK 2 · NO_ACTOR 4 · REINIT_ON_LOAD 8 · PRESET_TARGET 16 ·
SPECIAL_UNDO 32 · TAMING 64`).
- BG2 gating on real data: BG2:EE `effects.ids` = **354 rows, max opcode 367**, and **every name
  binds** to one of the 513 registered names → no "Couldn't assign effect" and no unbound opcode on
  the default path.
- `OpcodeRegistry` vs `Globals::Init` + `EffectQueue_RegisterOpcodes` + `FindEffect` +
  `ResolveEffectRefImp` (`EffectQueue.cpp:34–160`): faithful, including the `clear` gate on the
  "Clashing Opcodes" error, the efftext reverse scan, `pstflags`/`iwd2fx` from `GFFlags`, and the
  FATAL-throwing unregistered-name path.
- `boot.js:4618–4705` registers FX, IWD and PST into **one** registry and binds from
  `effects.ids` — upstream's single merged `effectnames` table (`EffectQueue.cpp:34–48`).

**Handler bodies — mechanical sweep over all 513 registrations.**

- `fx->ParameterN` (1–6) read sets compared per handler (477 direct `wrap(fxXxx)` pairs, comments
  stripped before brace matching): **no row where the port ignores a parameter upstream reads**.
  The one extra read, `fxForceSurge`'s `fx.Parameter2`, is upstream's `STAT_MOD_VAR(IE_FORCESURGE,
MOD_ABSOLUTE)` → `NewStat(stat, mod, fx->Parameter2)` (`EffectQueue.h:102`). Correct.
- Stat-token (`IE_*`) diffs were run and **all 24 apparent gaps resolved to naming or helper
  indirection** (e.g. `IE_SPL.WIZARD` vs `IE_SPL_WIZARD` in `fxMirrorImageSpell`; `IE.STATE_BLIND`
  guards moved into `eyeOfFortitude`; `EXTSTATE_ID` reads moved into the eye/cure helpers).

**Wave-15 fixes (W15-01…03, W15-18, W15-38) hold.**

- `EffectQueue.js:1384` uses `Feat.SpellPenetration` = **64**, `:1505` uses
  `Feat.ImprovedEvasion` = **31**; both values re-derived from the enumerator order in
  `includes/ie_feats.h:14–79` (0-based) and matched against `includes/ie_feats.js:46,79`.
- `EffectQueue.js:1531` `sum = (sum + fx.Parameter1) | 0` is upstream's `int sum += ieDword`
  (`EffectQueue.cpp:1942–1952`); sibling `maxParam1` sign-extends as upstream does
  (`ieDwordSigned param1 = signed(fx.Parameter1)`, `:1963–1977`) and, like upstream, does **not**
  filter on `Parameter2`.
- The missing pin W15-38 asked for now exists: `test/r1759-wave15-b1.test.js`.
- `removeAllEffectsBySource` remains the single complete `RemoveAllEffects` port (W15-18).

**Files read whole and found faithful (with the one cite nit each).**

- `core/Effect.js` ↔ `Effect.cpp:9–186`: `SetPosition`/`SetSourcePosition` only write an invalid
  Point; the copy/equals field lists match term for term (incl. the `IsVariable` union branch);
  `HasDuration` returns true only for `INSTANT_LIMITED/DELAY_LIMITED/DELAY_PERMANENT`;
  `Persistent` keeps the `Variable:StoreLocalVariable` escape and the `Duration == gameTime + 1`
  ABSOLUTE exemption with the `>>> 0` wrap; `PrepareDuration` is `(d ? d*tps : 1) + gameTime`.
- `core/Store.js` ↔ `Store.cpp`/`Store.h`: whole class. Field set matches `Store.h:129–180`
  byte for byte (`unknown[8]`, `unknown2[36]`, `unknown3[80]`, `version`, `StoreOwnerID`);
  `AcceptableItemType` reproduces the flag algebra in the same order (undroppable → None, steal/ID
  bits, store Sell/Buy gates, the pc-only destructible/critical/`SELLABLE_CRITS_NO_CONV`/stolen
  block, then the purchased-category loop); `RechargeItem`'s bag/flag truth table, `IdentifyItem`'s
  `LoreToID <= Lore`, `AddItem`'s stack rounding (`newAmount = usages[0]/temp.usages[0]`, +1 on
  remainder), `FindItem(CREItem, exact)`'s infinite-supply and charge-count rules,
  `RemoveItemByName`'s `count && > count` branch, and `CountItems`' `>>> 0` are all exact.
  `GetOwner()` is declared upstream and never defined — the port says so.
- `core/StorePricing.js` ↔ `GUISTORE.py:1747–1801`: re-derived limb by limb (see §2). The
  mercantile ±5, `mod = max(mod, 20)`, jewelry zeroing of `count`, `mod * repMod // 100` and the
  1 gp floor all match, including which pc the feat is read from (the bartering pc, not the
  best-charisma pc that supplies `chrBonus` — `boot.js:7230–7236` gets this right).
- `core/RNG.js` ↔ `RNG.cpp`/`RNG.h`: `mt19937_64` init/twist/temper constants, the
  `uniform_int_distribution` downscale-with-rejection, `generate_canonical<double,53>` for
  `randPct`, the three `rand` quirks (min==max no draw, `(0, negative)` sign rescue, min>max
  log-and-roll — a recorded deviation), `timeSeed`'s 257-multiply hash, and `roll`
  (`Interface.cpp:2250–2265`, incl. the `dice > 100` shortcut and the `int*int` wrap).
- `core/Table.js` ↔ `TableMgr.h`: all query members, `npos` = -1, `"*"`/out-of-range →
  `QueryDefault`; the extra mixed (string row, numeric column) overload is a documented caller
  convenience.
- `core/Inventory.js` `dropItemAtLocation` (both overloads) ↔ `Inventory.cpp:794–891`: the
  `((flags ^ UNDROPPABLE) & item.Flags) != flags` test, the FIST/MAGIC exemption, the empty-resref
  "drop everything + gold" arm (with `CreateItemCore(gold, GoldResRef, gold, 0, 0)` argument
  position verified against `GSUtils.h:88`), the `~EQUIPPED` mark before `AddItemToLocation`, and
  the first-match-only break for a named resref.
- `core/Spell.js` `getEffectBlock`'s duration law ↔ `Spell.cpp:247–258`: the
  `IE_SPELL_TYPE_SONG`(=3) comparison is upstream's own quirk kept verbatim and documented, and the
  `fx->Duration = fx->Duration * factor / 100` wrap is preserved with `>>> 0`.
- `core/Spellbook.js:665–687` `bonusSpells`: the wave-13 S4-14 guard (log + return instead of a
  debug-only `assert`) is in place and matches `Spellbook.cpp:660–676`.
- `plugins/ITMImporter`: `GetProficiency` (`proftype.2da`, lazy cache, `& 0xff` = the `ieByte`
  truncation), the `1 → 0` `MaxStackAmount` hack, `kitUsability`'s byte assembly, the PST V1.1
  header block and its 26-byte skip, `DamageBonus` read **signed**
  (`ReadScalar<ieWordSigned>`) while `THAC0Bonus` stays unsigned (the S4-10 record), the
  `ProjectileType` one-byte read with its recorded-UB note (S4-11), `targetNumber || 1`, the
  dagger/short-sword `USEDEXTERITY` XOR, the melee `ProjectileAnimation = 78` hack, and the
  arrow/xbow/bullet `ProjectileQualifier` build incl. Nordom's crossbow.
- `plugins/STOImporter`: header read order and the `STORV9.0` branch
  (`capacity = readDword() & 0xffff` = upstream's `(ieWord) tmp`, `unknown3` 80 bytes, zeroed for
  non-V9), the 36-byte `unknown2`, and the `SaveAsOriginal` version mapping in
  `StoreSession.storeFromRecord`.
- `plugins/2DAImporter`: `explodeSpace`'s cap/trailing-token law, the `#`/`/` comment test on the
  raw first char, `2DA V1.0` warn-but-continue, and the `"*"`→default query rule.
- Wave-13/14/15 rows I re-checked in place and confirm **fixed**: S4-01 (EffectQueue cites —
  _partially_: the seven named there are right, six others are not, W16-S4-03), S4-02
  (`GameData` colour/special-spell cites), S4-03 (`Inventory.js:394` → `Interface.cpp:3019–3022`),
  S4-04 (`Item.js:257` → `Item.h:224–227`), S4-05 (`Spellbook.js:486,944` → `894–905`, `1082–1106`),
  S4-06 (`Projectile.js:204,213` → `Projectile.h:35–41`, `43–53`; `ProjectileServer.js` no longer
  cites the non-existent `Interface::Setup`), S4-08 (`EffectQueueFactory` in `decisions.md:340`),
  S4-12 (`STORV9.0`), S4-13 (`EFF_V2_FILE_SIZE = 16 + 256`), S4-14 (`bonusSpells` guard).

**Gates I ran (read-only).** `node scripts/check-oracle-cites.mjs` → 17 560 cites, no stale ranges;
`node scripts/engine-purity.mjs` → 0 errors / 0 host-vocabulary warnings in 436 files.

---

## §6 Blind spots — what still needs a read, and why

1. **IWD2 + PST opcode bodies** — the biggest hole in this slice. I hand-read **5 of 138** bodies
   (`fx_soul_eater`, `fx_projectile_use_effect_list`, `fx_persistent_use_effect_list`,
   `colorBoundInfringed`, `fx_tint_screen`). The mechanical sweep proves no parameter is ignored and
   the flags/names are exact, but timing modes, per-game branches and the `Parameter3 = 1` marker
   conventions inside `IWDOpcodes.js` (2 677 lines) and `PSTOpcodes.js` (970) are unverified. A
   wave-17 pass should start with `fx_turn_undead2/3`, `fx_eye_of_*`, `fx_prayer/curse/recitation`,
   `fx_tenser_transformation`, `fx_resilient_sphere`, `fx_energy_drain`, `fx_blink`, `fx_disguise`.
2. **`Projectile.js` (2 358 lines) — censused only in this wave.** Waves 13/14 deep-read
   `DoStep`/`GetNextExplosionState` and the method surface; nothing in this wave re-read a body. The
   travel/explosion machine is the least-tested large file in my scope.
3. **`EffectQueue.js`'s ~1 580 unread lines** — I read the resistance/saving-throw/query cluster and
   the opcode-binding path, not `applyEffect`'s body, the timing/decrement walk, `dump`, or the
   bounce/immunity tables. This is where wave 13 fixed S4-09 (the `Protection:String` guard); the
   neighbouring branches deserve the same treatment.
4. **`FXOpcodes/handlers.js`: ~345 of 375 bodies** are mechanically diffed, not read. The sweep
   covers parameters and stats, **not** branch order, timing defaults, `FX_RESULT` values or the
   `ctx.*` calls inside them.
5. _*`GameData.js`'s RCCache/Free* paths and `SaveStore` error limbs_* (1820 lines, ~1 200 skimmed):
   cache eviction, `SaveAsOriginal` bookkeeping and the `factory` resource path are unverified.
6. **`Inventory.js`'s memorisation/quick-slot/container cluster** (~900 lines) — not read; only the
   drop and weapon-animation laws were.
7. **`PROImporter` (351) and `EFFImporter` (470)** — wave 15 read PRO field for field and S4-13
   covered the EFF size constants, but I did not re-read either decode in this wave, so their
   "clean" status here is inherited, not re-derived.
8. **IWD2/PST data-table _contents_.** I verified that `unhardcoded` keys match upstream file sets
   and that BG2:EE's `effects.ids` binds, but I did not validate row keys inside more than a handful
   of tables (`itemtype` GEM/RING/AMULET, `proftype`, `effects`). A row-key diff of every table the
   engine reads (≈40 names) against the four targets is a mechanical job I did not do.
9. **`PolymorphCache.js`, `ItemMgr.js`, `ProjectileMgr.js`** — field/abstract census only.
10. **Two "probably" items, deliberately not filed as findings** (they need a live probe or a
    debatable reading, so they are not claims): (a) `DirectoryImporter.js:30` throws
    `TypeError: type.getExt is not a function` when a caller passes a _string_ extension to
    `ResourceManager.getResource` (I hit it while probing; every in-tree caller passes a TypeID
    array, so it may be pure misuse); (b) `StoreSession.js:292`'s `BuyPressed (GUISTORE.py:1075–1077)`
    cite lands 3–4 lines above the `if Price <= 0: Price = Slot['Purchased']` law it describes —
    inside my ±3 tolerance window, so I did not file it, but a stricter cite gate would.
