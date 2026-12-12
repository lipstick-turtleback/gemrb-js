# S4 — effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles, unhardcoded data

**Tree state:** branch `truthfulness-sweep`. The audit started at `44c07ab9` (r2175) with the WIP on top
(`core/GUI/GameControl.js`, `core/Scriptable/Scriptable.js` — the AddAction string-overload fix — its four
test files, `decisions.md` and a regenerated `port-status.md`/`port-manifest.json`). **That WIP landed
mid-audit as `6e79864a`** ("AddAction's string overload, and the decision log put back together"); its
`--numstat` is exactly those nine files, **none of them in this slice**, so the tree content I verified is
unchanged and every cite below resolves on `6e79864a` as well as on `44c07ab9`+WIP. Oracle:
`_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only). The report is the only file this slice wrote.

**Scope (mine alone).**

```
core/  Effect.js EffectQueue.js EffectQueueFactory.js OpcodeRegistry.js
       Spell.js Spellbook.js
       Item.js ItemMgr.js Inventory.js
       Store.js StorePricing.js StoreSession.js
       Projectile.js ProjectileMgr.js ProjectileServer.js
       CombatDetails.js PolymorphCache.js SymbolMgr.js
       GameData.js Table.js
data/  override/{bg2,bg2ee,iwd2,shared,index}.js  unhardcoded/{bg2,bg2ee,iwd2,pst,shared,index}.js
plugins/FXOpcodes/{handlers.js,FXOpcodes.js}  IWDOpcodes/IWDOpcodes.js  PSTOpcodes/PSTOpcodes.js
plugins/{ITMImporter,SPLImporter,STOImporter,EFFImporter,IDSImporter,2DAImporter,PROImporter}
```

Out of scope here (owned elsewhere): `core/GameScript/**` link tables (S6), `core/Scriptable/Actor.js` (S3),
`core/RNG.js` and `core/Cache.js` (S1 this wave — the two are cited below only as evidence for an
Inventory-side finding).

---

## §1 Verdict

This slice is a **faithful port with four narrow divergences and no structural gap**. The registration
surface was proven exact in wave 16 and was not re-derived; what this wave adds is **body-level** evidence:
a normalised token diff of every paired handler (375 FX / 112 IWD / 22 PST), plus ~55 bodies read in full
against the oracle, plus the first byte-exact verification of all five `unhardcoded` sets and all four
`override` sets (a total of **1 079 vendored files, 0 missing, 0 extra, 0 content differences**), and the
method censuses of the three files whose censuses were weakest (`EffectQueue` 60/60, `Inventory` 88/88,
`SymbolMgr` 9/9).

Wave-16's `W16-S4-02` (IWD2/PST get no engine tables) is **closed and verified fixed**: `iwd2.js` (474
files) and `pst.js` (304 files) are byte-identical to `unhardcoded/{iwd2,pst}` and both game types are
wired in `UNHARDCODED_BY_TYPE`. Four other wave-16 rows I re-checked (`-01`, `-03`, `-04`, `-05`) hold.

The dominant failure class this wave is **dead wiring at a `ctx`/service seam** — a fully ported law that no
caller feeds. Two rows are exactly that, and both went unnoticed by two waves:

- `W17-S4-01` — `Globals::Init`'s `efftext` half is ported _exactly_ (`OpcodeRegistry.init` takes the table,
  `lookupEffText` implements the row scan) and **no caller passes it**, so `Opcodes[i].Strref` is `INVALID`
  for all 375 opcodes and the "effect applied" feedback line never prints.
- `W17-S4-02` — `Spell.getEffectBlock`'s `spellfocus` and `spldurat` seams have no supplier either, so the
  IWD2 spell-focus save bonus and **PST's only duration/onset override** are unreachable.

The two P3s are a permissive parser deviation (`W17-S4-03`, IDS whitespace) and a reference-count drift that
makes the item cache's `free(true)` half unreachable (`W17-S4-04`).

Residual risk is **concentration, not breadth**: the FX _branch order_ of the ~343 bodies I screened but did
not read, `GameData`'s cache/`saveStore` limbs, and `Spellbook`'s memorisation matrix.

**Round 2 → §7.** The ranking above was then executed: 13 units read line by line, **7 new rows** (`W17-S4-05`…`-11` — one P2 `BUG` in the effect context's `Time` seam, **four** unresolvable effect-ref names that kill real limbs (two P2, two P3), one audio call-site row and one condition-arm parity nit), plus the call-side proof that `W17-S4-01` is a **one-line** fix with no second dead hop. Slice totals: 0 P0 · 0 P1 · 5 P2 · 6 P3.

---

## §2 Coverage

Depth legend — **deep**: read line-by-line against the oracle, both sides open · **medium**: the whole file
at least once plus a branch-diff of its load-bearing functions · **mechanical**: name/field/registration
census, or an automated token diff, with **no body read** — stated as such.

| Engine file (loc)                                          | Oracle (loc)                                                         | Census                                                                                                                                | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Result                                                                                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Effect.js` (320)                                     | `core/Effect.cpp` (186), `Effect.h`                                  | 6/6 + ctor                                                                                                                            | **medium** — `persistent`, `prepareDuration`, `clone`, field block vs `Effect.h:73–178`, the whole `FX_DURATION`/`FX_RESIST`/`SF` constant block                                                                                                                                                                                                                                                                                                                                                                           | faithful; the `FX_DURATION` set (0…10, `JUST_EXPIRED` 11, `ABSOLUTE` 0x1000) is digit-for-digit `Effect.h:33–46`                        |
| `core/EffectQueue.js` (2246)                               | `core/EffectQueue.cpp` (2520), `.h` (387)                            | **60/60** named methods (+14 helpers/ctor)                                                                                            | **deep** for `applyEffect` (the whole timing transition + dispatch), `addEffect`, `removeEffect`, `applyAllEffects`, `cleanup`, `getSavedEffectsCount`, `getNextSavedEffect`, `getEffectOrder`, `decreaseParam1OfEffect`, `decreaseParam3OfEffect`, `hasOpcodeWithSource`/`hasEffectWithSource`/`hasHostileEffects`/`hasAnyDispellableEffect`, `svc()`; **~1 600 lines mechanical**                                                                                                                                        | faithful; 6 wave-16 cites now land (spot-check below)                                                                                   |
| `core/EffectQueueFactory.js` (26)                          | — (port addition)                                                    | n/a                                                                                                                                   | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | documented (`decisions.md` r1746 S4-08)                                                                                                 |
| `core/OpcodeRegistry.js` (185)                             | `EffectQueue.cpp:34–160` (`Globals`)                                 | folded (`Globals::Init/FindEffect/ResolveEffectRef/RegisterOpcodes`)                                                                  | **deep** (whole file)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | faithful **except** that its `efftext` option is never supplied → **W17-S4-01**                                                         |
| `plugins/FXOpcodes/handlers.js` (6351)                     | `plugins/FXOpcodes/FXOpcodes.cpp` (8677)                             | 375 upstream bodies ↔ 358 port functions (folds); `port-depth` bound 333/334 (the 334th is a `NULL` table row at `FXOpcodes.cpp:780`) | **medium** — normalised token diff over all 375; **~32 bodies read in full** (`fxDamage`, `fxDispelEffects`, `fxSetPanic`, `fxAlterAnimation`, `fxSelectSpell`, `fxCreateContingency`, `fxApplyEffectRepeat`, `fxSpecialEffect` (via PST), `fxSmiteEvil`, `fxBarbarianRage`, `fxDisguise`, `handleMainStatBonus`, `makeMainStatModifier`, `strPre`/`dexPre`/`chrPre`, `handlePercentageDamage`, `makeSaveModifier`, `makeStatModApplied`, `applyHitterExtension`, `fxAcVsDamageTypePerType` head, `fxApplyEffect` head, …) | faithful on everything read; **no handler ignores a `Parameter1..6` that upstream reads** (independent of wave-16)                      |
| `plugins/FXOpcodes/FXOpcodes.js` (8)                       | same                                                                 | metadata stub                                                                                                                         | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | ok                                                                                                                                      |
| `plugins/IWDOpcodes/IWDOpcodes.js` (2738)                  | `IWDOpcodes.cpp` (3372)                                              | **112/112** definitions (7 eye handlers folded into one factory), 113 registrations                                                   | **medium** — token diff over all 112; **~15 bodies in full** (`handleBonus`, `handleSaveBoni`, `fx_recitation`, `fx_recitation_bad`, `fx_draw_upon_holy_might`, `fx_ironskins` head, `fx_avatar_removal`, `fx_remove_seven_eyes`, `eyeHandler`, `fx_use_magic_device_modifier`, `fx_projectile_use_effect_list`, `fx_disguise`, `fx_barbarian_rage`, `fx_smite_evil`, `fx_suppress_hp`, `fx_unconsciousness` head)                                                                                                         | faithful; the eye-handler factory is an exact fold of `IWDOpcodes.cpp:1249–1338`                                                        |
| `plugins/PSTOpcodes/PSTOpcodes.js` (970)                   | `PSTOpcodes.cpp` (1256)                                              | **22/22** definitions, 25 registrations                                                                                               | **medium** — token diff over all 22; **~8 bodies in full** (`fx_set_status`, `fx_move_view`, `fx_stop_all_action`, `fx_retreat_from`, `fx_special_effect`, `fx_change_background`, `fx_multiple_vvc`, `fx_prayer` head)                                                                                                                                                                                                                                                                                                    | faithful                                                                                                                                |
| `core/GameData.js` (1842)                                  | `GameData.cpp` (1114)                                                | 49/49 (wave 16; not re-derived)                                                                                                       | **medium** — `getItem`/`freeItem`/`getSpell`/`freeSpell`/`getEffect`/`readResRefTable`/`getConstitutionBonus`/`getCharismaBonus`/`getLoreBonus`/`getWisdomBonus` read against the oracle; ~1 400 lines mechanical                                                                                                                                                                                                                                                                                                          | faithful on everything read                                                                                                             |
| `core/Table.js` (110)                                      | `TableMgr.h` + `2DAImporter.cpp`                                     | 12 members, folded onto `Table2da`                                                                                                    | **medium** — cite block only this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | wave-16 `W16-S4-04` cites confirmed fixed                                                                                               |
| `core/CombatDetails.js` (117)                              | `GUIScript.cpp:12089–12179`                                          | 2 exports                                                                                                                             | **deep** (whole file vs the whole C function)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | faithful, incl. the `NumDice` key the C++ struct spells `DiceThrown`, the silent dead-actor return and the `DamageOpcodes`-absent shape |
| `core/Item.js` (540)                                       | `Item.cpp` (293), `Item.h` (252)                                     | 13/13                                                                                                                                 | **medium** — `useCharge` (whole truth table), `getCastingDistance`, the `ITMExtHeader`/`Item` field block vs `Item.h:129–253`                                                                                                                                                                                                                                                                                                                                                                                              | field set identical; `useCharge`'s `& 0xffff` and the `0x1fffff`/`MaxStackAmount` header fold match                                     |
| `core/ItemMgr.js` (8)                                      | `ItemMgr.h` (abstract)                                               | n/a                                                                                                                                   | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | ok                                                                                                                                      |
| `core/Inventory.js` (2096)                                 | `Inventory.cpp` (2236), `.h` (372)                                   | **88/88**                                                                                                                             | **medium-deep** — `whyCantEquip` (whole, vs `Inventory.cpp:2017–2071`), `hasItemInSlot`, `isSlotEmpty`, `hasItemType`, `getEquipExclusion`, `#getItemPointer` + its 8 callers, `setEquippedSlot`, `updateShieldAnimation`, `breakItemSlot`, `dump`, the `Weight_add` wrap; ~1 000 lines mechanical                                                                                                                                                                                                                         | `whyCantEquip` faithful branch for branch; **refcount drift** → **W17-S4-04**                                                           |
| `core/Spell.js` (648)                                      | `Spell.cpp` (385)                                                    | 7/7                                                                                                                                   | **deep** for `getEffectBlock` (whole), `addCastingGlow` (whole vs `Spell.cpp:80–133`), `adjustPSTDurations` (`:137–161`), `addSpellFocusBonus` (`:163–182`); `getProjectile` mechanical                                                                                                                                                                                                                                                                                                                                    | faithful incl. the `IE_SPELL_TYPE_SONG`-is-PSION quirk; **both table seams dead** → `W17-S4-02`                                         |
| `core/Spellbook.js` (1012)                                 | `Spellbook.cpp` (1156)                                               | 43/43 (wave 16)                                                                                                                       | **mechanical** — token diff only, no body read this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | no divergence visible to the token diff; **not re-verified** (§6)                                                                       |
| `core/Store.js` (409)                                      | `Store.cpp` (359), `Store.h` (201)                                   | 16/16                                                                                                                                 | **deep** — `acceptableItemType` vs `Store.cpp:84–143` (whole), `getBagDepositRefusal`, `getCure`/`getDrink`/`getItem` heads                                                                                                                                                                                                                                                                                                                                                                                                | faithful, branch order included (`UNDROPPABLE`→None, steal/ID bits, store Sell/Buy gates, pc-only block, purchased-category loop)       |
| `core/StorePricing.js` (45)                                | `GUISTORE.py:1747–1801`                                              | 1 export                                                                                                                              | **mechanical** — not re-derived this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | inherited clean (wave 16 re-derived it limb by limb) → §6                                                                               |
| `core/StoreSession.js` (655)                               | `GUIScript.cpp` `ChangeStoreItem`/`IsValidStoreItem` + `GUISTORE.py` | 24 members                                                                                                                            | **medium** — `isValidStoreItem` vs `GUIScript.cpp:7245–7285` (whole), `price`, `stock`, `purchasePrice`, `buy` head, `storeFromRecord` head                                                                                                                                                                                                                                                                                                                                                                                | the r1918–r1924 store law holds together; one recorded bag-arm deviation (`decisions.md` r1886 INV-5)                                   |
| `core/Projectile.js` (2398)                                | `Projectile.cpp` (2257), `.h` (458)                                  | **70 oracle bodies** ↔ 86 port members                                                                                                | **medium** — `setup()` read in full against `Projectile.cpp:215–338`; the rest token-diffed only                                                                                                                                                                                                                                                                                                                                                                                                                           | `setup` faithful (`PEF_TEXT`, WALL, CONE, DELAY, TINT/PAL32, POP, COLOUR, LIGHT, missile sound, ITERATION)                              |
| `core/ProjectileMgr.js` (30)                               | `ProjectileMgr.h` (abstract)                                         | n/a                                                                                                                                   | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | ok                                                                                                                                      |
| `core/ProjectileServer.js` (185)                           | `ProjectileServer.cpp` (243), `.h`                                   | 9/9 (+ctor)                                                                                                                           | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | no divergence visible; not re-read                                                                                                      |
| `core/PolymorphCache.js` (22)                              | `PolymorphCache.h`                                                   | field-only struct                                                                                                                     | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | ok                                                                                                                                      |
| `core/SymbolMgr.js` (65)                                   | `core/SymbolMgr.h` (40)                                              | **9/9**                                                                                                                               | **deep** (whole file both sides)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | faithful; all nine cites land                                                                                                           |
| `plugins/ITMImporter` (585)                                | `ITMImporter.cpp` (364)                                              | 4 class defs folded                                                                                                                   | **medium** — `importExtHeader` (whole) vs `:314–346`, the decode block `:430–520`                                                                                                                                                                                                                                                                                                                                                                                                                                          | `W16-S4-01` (MeleeAnimation) **confirmed fixed**                                                                                        |
| `plugins/SPLImporter` (434)                                | `SPLImporter.cpp` (237)                                              | 5 defs folded                                                                                                                         | **mechanical**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | inherited clean; not re-read (§6)                                                                                                       |
| `plugins/STOImporter` (246)                                | `STOImporter.cpp` (375)                                              | 14 defs folded                                                                                                                        | **medium** — cite block + `PutHeader`/`PutItems` heads                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `W16-S4-05` cites **confirmed fixed**                                                                                                   |
| `plugins/EFFImporter` (470)                                | `EFFImporter.cpp` (291)                                              | 6 defs folded                                                                                                                         | **medium** — `putEffectV2` vs `:197–266` (whole)                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | faithful; the library-mode un-expiry and `FAKE_VARIABLE_OPCODE 187` both reproduced                                                     |
| `plugins/IDSImporter` (235)                                | `IDSImporter.cpp` (122)                                              | 9 methods + `parseIds`                                                                                                                | **deep** (whole file both sides)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | faithful **except the separator** → **W17-S4-03**                                                                                       |
| `plugins/2DAImporter` (371)                                | `2DAImporter.cpp` (199)                                              | free functions + `Table2da`                                                                                                           | **mechanical**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | inherited clean; not re-read (§6)                                                                                                       |
| `plugins/PROImporter` (351)                                | `PROImporter.cpp` (150)                                              | 4 defs                                                                                                                                | **mechanical**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | inherited clean; not re-read (§6)                                                                                                       |
| `data/unhardcoded/{bg2,bg2ee,iwd2,pst,shared}.js` (16 725) | `unhardcoded/{bg2,bg2ee,iwd2,pst,shared}/`                           | **1 079 keys** (102 + 89 + 474 + 304 + 110)                                                                                           | **deep for the data** — every key and every byte compared against the checkout (Node script, decoded through the same `{ b64 }` / template-string shapes the engine reads)                                                                                                                                                                                                                                                                                                                                                 | **0 missing, 0 extra, 0 content differences**; the only absences are `pst/source/baldur.baf` (a directory entry, documented r2020)      |
| `data/override/{bg2,bg2ee,iwd2,shared}.js` (863)           | `override/{bg2,bg2ee,iwd2,shared}/`                                  | **19 files** (5 + 6 + 3 + 5)                                                                                                          | **deep for the data** — same byte comparison                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | bg2 5/5 · bg2ee 6/6 · shared 5/5 · **iwd2 3/4** (`41parena.bcs` allowlisted out, documented r1961) · **pst 0/7** (documented r2020)     |

**Honest coverage statement.** I read **~13 of 21** `core/` files in this slice to "medium" or better and
**2** (`Spellbook.js`, `StorePricing.js`) only mechanically; I read **~55 of ~509** opcode handler bodies in
full (**≈11 %**) but screened **100 %** of them with a normalised token diff (parameters, constants, calls,
numbers) — that is a _screening_ result, not a reading result, and §6 says so. `Projectile.js` was read at
one entry point (`setup`) and screened elsewhere. The vendored-data verification is exhaustive and is the
strongest part of this slice.

---

## §3 Findings

| #         | Sev    | Kind   | Port (file:line)                                                                                                                                                                  | Oracle cite                                                                                                                                                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                  | Conf. |
| --------- | ------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W17-S4-01 | **P2** | DEAD   | `boot.js:5109` (`registry.init(effectsIds.valueToSymbol, { hasFeature: hf })`); `core/OpcodeRegistry.js:112,143`; `core/EffectQueue.js:1247`                                      | `core/EffectQueue.cpp:83` (`LoadTable("efftext")`), `:108–118` (row scan → `Opcodes[i].Strref`), `:1242–1244` (display on `FirstApply`), `core/DisplayMessage.cpp:345` (`INVALID` → return) | **`efftext` is never loaded, so every `EffectDesc.strref` stays `INVALID` and the effect feedback line never prints.** `OpcodeRegistry.init` implements upstream's `efftext` half exactly (the option, the reverse row scan, `queryFieldAsStrRef(row,1)`), but the only production caller passes `{ hasFeature: hf }` and nothing else; `makeEffectDesc` therefore leaves `strref: ieStrRef.INVALID` (`OpcodeRegistry.js:29`) and `applyEffect`'s `displayStringName(ed.strref, …)` is called with `-1`, which upstream's own `DisplayStringName` refuses. On BG2:EE this silently removes five messages (opcodes 13 Death, 25 Poison, 39 Sleep, 68 Unsummon, 134 Petrification) that GemRB's vendored `override/bg2ee/efftext.2da` supplies and that a real boot displays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | byte-compared `override/bg2ee/efftext.2da` (5 active rows; `#12 DAMAGE` is a `#` comment) ↔ vendored `data/override/bg2ee.js`; `grep -rn efftext packages/engine/src packages/engine/test apps` → the option and two mounts only, **no `init` caller and no test**; `OpcodeRegistry.js:143` is the only writer of `strref`                                                                                                                | high  |
| W17-S4-02 | **P2** | DEAD   | `core/Spell.js:328–329` (the defaults), `:366` (`pstflags` gate), `:385`, `:411` (calls), `:561–574`, `:577–590` (bodies); bags at `Scriptable.js:1287`, `boot.js:3236,3423,6992` | `core/Spell.cpp:20–60` (`SpellTables` ctor → `LoadTable("splfocus", true)`), `:137–161` (`AdjustPSTDurations` → `LoadTable("spldurat", true)`), `:163–182` (`AddSpellFocusBonus`)           | **`Spell.getEffectBlock`'s two table seams are supplied by nobody, so `AddSpellFocusBonus` and `AdjustPSTDurations` are unreachable.** Upstream reads both tables itself: `SpellTables`'s constructor loads `splfocus` once and `AdjustPSTDurations` loads `spldurat` per call. The port folds them into `services: { spellfocus[], spldurat(name)→row }` with no-op defaults (`[]`, `() => null`), and **no caller passes either** — the four `getEffectBlock` call sites (`boot.js:3236`, `Scriptable.js:1287`, `IWDOpcodes.js:835,891`) spread `fxServices` / `this.services`, which contain neither key. With `spellfocus = []`, `addSpellFocusBonus` returns on its first line (`fx.PrimaryType >= 0`); with `spldurat` returning null, `adjustPSTDurations` returns at `if (!row)`. Losing `spldurat` removes PST's _only_ duration/onset override ("pst did some nasty hardcoding", `Spell.cpp:136`); losing `splfocus` removes IWD2's spell-school save bonus. Adjacent limb: the **same bag lacks `pstflags`** on the cfb path (`Scriptable.js:1287` spreads `actorServices`, which has no such key), so `pstFriendly` is never set even on PST and a PST "friendly" damage spell is marked `SF_HOSTILE` where upstream suppresses it — while the `applySpell` path (`boot.js:3236`, spreading `fxServices`) _does_ have the flag. | `grep -rn "spellfocus\|spldurat" packages/engine/src` → Spell.js (docs + defaults + bodies) and the two vendored data files, **nothing else**; the four `getEffectBlock` bags read in full; `unhardcoded/iwd2/splfocus.2da` and `unhardcoded/pst/spldurat.2da` are vendored byte-exact; `Spell.js` is their only would-be engine reader (`splfocus` also has a ported GUI consumer, `GUIScripts/iwd2/IDLUCommon.js:143`, a different law) | high  |
| W17-S4-03 | P3     | PARITY | `plugins/IDSImporter/IDSImporter.js:196` (`const sep = line.search(/\s/);`)                                                                                                       | `plugins/IDSImporter/IDSImporter.cpp:26–29` (`Explode<std::string,std::string>(line, ' ', 1)` + `parts.size() < 2` → skip); `core/Strings/String.h:121–153` (splits on `delim` only)        | the port splits an IDS line at the first **whitespace**; upstream splits on a single **space** (after skipping leading whitespace). A tab-separated line is therefore one token upstream → `parts.size() < 2` → **the line is dropped**, while the port parses it. Both vendored `effects.ids` fallbacks are tab-separated on every data line: `unhardcoded/iwd2/effects.ids` (**370** lines) and `unhardcoded/pst/effects.ids` (**215**), so a mount whose `effects.ids` resolves to the vendored copy binds 370 / 215 effect names in the port and **0** upstream. The port's answer is the useful one, but it is an unrecorded divergence in the effect-binding surface.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `od -c` of both vendored files (`0x0\tACVsDamageTypeModifier…`); `ids.mjs` scan over all five sets: bg2 0 / bg2ee 0 / shared 0 / iwd2 370 / pst 215 tab-separated data lines; `Explode`'s `str[cur] == delim` read in `String.h:128`                                                                                                                                                                                                      | high  |
| W17-S4-04 | P3     | PARITY | `core/Inventory.js:1200–1208` (`#getItemPointer`) and its 8 callers `:1212, :1221, :1229, :1301, :1321, :1335, :1388, :1548`; comment at `:1178–1180`                             | `core/Inventory.cpp:1685` (`GetShieldItemType`), `:1701` (`GetArmorItemType`), `:1107` (`FindRangedProjectile`), `:1896–1909` (`GetEquipExclusion`), `:173–200` (`AddSlotEffects`)          | **the item-cache refcount only rises, so `freeItem(…, true)` can never evict.** Upstream pairs every `GetItemPointer` with `gamedata->FreeItem(itm, …, false)`; the port loads through `svc().getItem` → `GameData.getItem` → `RCCache.getResource`, which increments `refCount` (`core/Cache.js:43–49`), and only `breakItemSlot` (`Inventory.js:1404`) ever frees. Because `RCCache.decRef` evicts only at **exactly 0** (`Cache.js:70–83`), the one eviction path in the inventory (killSlot) now decrements to `N−1` and never releases. The in-code comment records the choice but on the premise that "the engine cache owns the lifetime" — upstream's refcount _is_ the lifetime, so the premise understates the effect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `grep -n FreeItem` on `Inventory.cpp` → 12 free sites, incl. all five named functions; `Inventory.js` `freeItem` appears only at `:523, :778, :805, :1404`; `Cache.js:70–83` read in full; `boot.js:3466–3467` shows `getItem`→`gameData.getItem`                                                                                                                                                                                         | high  |

Totals: **0 P0 · 0 P1 · 2 P2 · 2 P3** — kinds: `DEAD` 2 · `PARITY` 2.

---

## §4 Detail

### W17-S4-01 — `Globals::Init`'s `efftext` half is ported and never fed

**Oracle** (`core/EffectQueue.cpp:83–118`) loads the table once and, for every bound opcode, writes a strref
into the descriptor it just copied:

```cpp
AutoTable efftextTable = gamedata->LoadTable("efftext");                    // :83
for (int i = 0; i < MAX_EFFECTS; i++) {
    ...
    Opcodes[i] = *poi;                                                      // :101
    ...
    if (!efftextTable) continue;
    TableMgr::index_t row = efftextTable->GetRowCount();
    while (row--) {                                                         // :108
        const char* ret = efftextTable->GetRowName(row).c_str();
        int val;
        if (valid_signednumber(ret, val) && (i == val)) {
            Opcodes[i].Strref = efftextTable->QueryFieldAsStrRef(row, 1);
            break;
        } else {
            Opcodes[i].Strref = ieStrRef::INVALID;
        }
    }
}
```

and `ApplyEffect` is the only consumer (`:1242–1244`):

```cpp
if (target && fx->FirstApply) {
    if (!target->fxqueue.HasEffectWithParamPair(fx_protection_from_display_string_ref, fx->Parameter1, 0)) {
        displaymsg->DisplayStringName(ed.Strref, GUIColors::WHITE, target, STRING_FLAGS::SOUND);
```

`DisplayMessage::DisplayStringName(ieStrRef, …)` refuses `INVALID` on its first line (`DisplayMessage.cpp:345`),
so the strref is the _whole_ switch for that line.

**Port.** The machinery is there and correct — `core/OpcodeRegistry.js:112` destructures
`{ efftext = null, hasFeature = () => false, clear = false }`, `:143` calls
`this.opcodes[i].strref = lookupEffText(efftext, i)`, and `lookupEffText` (`:33–60`) reproduces the
backward row scan, `valid_signednumber` on the row **name**, and the `INVALID` default. The single
production call site passes no table:

```js
const effectsIds = cache.peekIds("effects");
if (effectsIds) registry.init(effectsIds.valueToSymbol, { hasFeature: hf }); // boot.js:5109
```

so `opcodes[i].strref` is whatever `makeEffectDesc` set — `ieStrRef.INVALID` (`OpcodeRegistry.js:29`) — and
`EffectQueue.js:1247` calls `s.displayStringName(ed.strref, GUIColors.WHITE, target, STRING_FLAGS.SOUND)`
with `-1` for every opcode in the game.

**Consequence.** On the default BG2:EE path the vendored `override/bg2ee/efftext.2da` gives five live rows
(13 Death 14026, 25 Poison 14017, 39 Sleep 20438, 68 Unsummon 14065, 134 Petrification 14127; the
`#12 DAMAGE` row is a `#` comment and is skipped by both 2DA readers). Upstream prints those five feedback
messages when the effect first applies to an actor; the port prints none — silently, because the refusal is
inside upstream's own `INVALID` guard, so not even a rule-12 log fires. On IWD2 the same hole swallows 30+
3ED rows (`override/iwd2/efftext.2da`, e.g. 400 Hopelessness, 401 ProtectionFromEvil, 406 FireShield).

**Why P2 and not P1.** No combat, save or stat law changes: the effect applies, only its text is missing.
It is a user-visible feedback loss on the default target, i.e. a narrower path.

**Fix shape.** `registry.init(effectsIds.valueToSymbol, { hasFeature: hf, efftext: cache.peekTable("efftext") })`
(with the table read through the same search path, so `override/<type>/efftext.2da` wins), then pin
`opcodes[25].strref === 14017` from the vendored override and `opcodes[12].strref === INVALID` for the
commented row. A test that supplies the table already exists nowhere — `grep efftext packages/engine/test`
returns only a mount-presence assertion (`unhardcoded.test.js:140`) and a KEY-listing fixture.

### W17-S4-02 — `Spell.getEffectBlock`'s two table seams have no supplier

**Oracle.** Both tables are read by `core/Spell.cpp` itself. `splfocus` once, in the `SpellTables`
constructor (`Spell.cpp:22–70`, the load at `:45`):

```cpp
struct SpellTables {
    struct SpellFocus { ieDword stat; ieDword val1; ieDword val2; };
    std::vector<SpellFocus> spellfocus;
    ...
    AutoTable tm = gamedata->LoadTable("splfocus", true);    // :45
```

and `spldurat` per call, inside `AdjustPSTDurations` (`:137–161`):

```cpp
AutoTable durationOverride = gamedata->LoadTable("spldurat", true);   // :142
if (!durationOverride) return;
auto row = durationOverride->GetRowIndex(spl->Name);
```

`AddSpellFocusBonus` (`:163–182`) is the consumer of the first:

```cpp
const auto& tables = SpellTables::Get();
if (fx.PrimaryType >= tables.spellfocus.size()) return;
ieDword stat = tables.spellfocus[fx.PrimaryType].stat;
```

**Port.** Both reads are folded into `getEffectBlock`'s `services` bag with no-op defaults
(`core/Spell.js:328–329`):

```js
spellfocus = [],
spldurat = () => null,
```

consumed at `:411` (`addSpellFocusBonus(fx, caster, spellfocus)`) and `:385`
(`adjustPSTDurations(this, fx, i, spldurat)`), whose bodies (`:561–574`, `:577–590`) are faithful
transcriptions of the two upstream functions. **No caller supplies either key.** All four
`getEffectBlock` call sites spread an existing bag and add only `makeQueue`:

- `boot.js:3236` — `{ ...fxServices, makeQueue: …, applyEffectQueue: … }`
- `core/Scriptable/Scriptable.js:1287` — `{ ...this.services, makeQueue: … }`
- `plugins/IWDOpcodes/IWDOpcodes.js:835` and `:891` — the `fx_projectile_use_effect_list` /
  `fx_area_effect` paths

and `grep -rn "spellfocus\|spldurat" packages/engine/src` returns exactly Spell.js's own doc block, its
two defaults, the two consumer bodies, and the two vendored data files — **no supplier anywhere**, and no
test. `SpellTables` exists in the port only as a comment (`Spell.js:13`).

**A second, adjacent limb: `pstflags` is missing from the actor bag too.** `getEffectBlock` also reads
`pstflags` from the same bag (default `false`; `Spell.js:366` gates `pstFriendly` on it, `:385` guards
`adjustPSTDurations`). Upstream reads a process-wide latch (`SpellTables::Get().pstflags`,
`Spell.cpp:44`); the port keeps the latch on the _actor_ (`Scriptable.js:286` `this.pst_flags`, exposed as
`Actor.svc().pstflags`, `Actor.js:2998`) but the casting path hands `getEffectBlock` the raw
`this.services` bag (`Scriptable.js:1287`), which is `actorServices` (`new Actor(actorServices)`,
`boot.js:6992`) and carries no `pstflags` key. So on the cfb path the default `false` wins even on PST:
`pstFriendly` is never computed (`Spell.js:366` vs `Spell.cpp:206`), i.e. a PST spell whose ext header sets `Hostile & 4`
would have `SPL_FLAGS.HOSTILE` attached to its damage opcode where upstream suppresses it, and
`adjustPSTDurations` would be skipped even if `spldurat` were supplied. (`boot.js:3236`'s `applySpell` path
_does_ spread `fxServices`, which has `pstflags: hf(GFFlags.PST_STATE_FLAGS)` at `:3090`, so the two
casting paths disagree with each other as well as with upstream.)

**Consequence, and why it is invisible.** `spellfocus = []` makes `addSpellFocusBonus` return on its first
comparison for every effect (`fx.PrimaryType >= 0` is always true when the array is empty), and
`spldurat() === null` makes `adjustPSTDurations` return at `if (!row)`. Neither path logs, because both are
guarded defaults rather than refusals — the lesson-46 shape ("an optional call to a missupplied name is a
silently dead law"), here on an array and a function value instead of a method. What is lost:

- **IWD2**: `unhardcoded/iwd2/splfocus.2da` (vendored, byte-exact) is the whole spell-school save-bonus
  law — a caster with a spell-focus feat gets no `SavingThrowBonus` against that school. (The file has a
  second consumer, `GUIScripts/iwd2/IDLUCommon.py:166`'s focus-picker, which _is_ ported
  (`IDLUCommon.js:143`); this row is only about `Spell.cpp:45`/`:163–182`.)
- **PST**: `unhardcoded/pst/spldurat.2da` (vendored, byte-exact) is upstream's _only_ duration/onset
  override for PST's hardcoded spells — `Spell.cpp:136` introduces it with "pst did some nasty hardcoding",
  and it rewrites `Duration`, the per-level term, the `maxDuration` clamp and the `IsVariable` onset. Every
  PST spell therefore keeps its raw file duration.

**Why P2.** Both tables exist only per game type (`splfocus` in `unhardcoded/iwd2/` only, `spldurat` in
`unhardcoded/pst/` only — 0 files in bg2/bg2ee/shared), so rule 15 makes this a later-target defect and
the BG2:EE default path is untouched. On BG2:EE `pstflags` is false by definition, so the missing key and
the missing tables are all inert there.

**Fix shape.** Load `splfocus` once where `SpellTables` would be built and `spldurat` through the same
search path, then thread both into the two bags at the four call sites; pin
`spellfocus[2] = { stat, val1, val2 }` from the vendored iwd2 table and one `spldurat` row
(`Duration`/`perLevel`/`maxDuration`/`special`). The regression test should assert the _effect_ (a PST
spell's `fx.Duration` after `getEffectBlock`) rather than the seam call, per lesson 50.

### W17-S4-03 — the IDS reader accepts tab separators upstream rejects

**Oracle** (`plugins/IDSImporter/IDSImporter.cpp:26–29`):

```cpp
auto parts = Explode<std::string, std::string>(line, ' ', 1);
if (parts.size() < 2) {
    continue; // bad data?
}
```

`Explode` (`core/Strings/String.h:121–153`) skips leading whitespace, then splits **only** where
`str[cur] == delim` (`:128`) with `delim = ' '`. A line whose separator is `\t` therefore never splits:
`elements` is the whole (right-trimmed) line, `parts.size() == 1`, and the row is dropped.

**Port** (`plugins/IDSImporter/IDSImporter.js:190–210`) trims and then splits at the first run of any
whitespace:

```js
const line = lines[i].trim();
...
const sep = line.search(/\s/);          // :196
if (sep === -1) continue;
const token = line.slice(0, sep);
const value = strtosigned(token, 32, 0).val;
```

**Evidence that the two differ on shipped data.** Every data line of the two vendored effect tables is
tab-separated:

```
$ head -5 unhardcoded/pst/effects.ids | od -c
0000000   I   D   S  \n   0   x   0  \t   A   C   V   s   D   a   m   a ...
```

`unhardcoded/iwd2/effects.ids`: **370** such lines; `unhardcoded/pst/effects.ids`: **215**; the bg2, bg2ee
and shared sets: **0**. So a mount whose `effects` symbol resolves to the vendored copy binds 370/215 names
in the port and zero upstream, and `Globals::Init`'s `effectname.empty() → continue` would leave every
opcode unbound on the upstream side.

**Why P3.** The default BG2:EE path is untouched (its `effects.ids` comes from the game, and the port and
oracle agree on it — 354 names, all bound). The divergence is confined to the fallback tables and to any
tab-separated `.ids` a mod ships. Note the direction: the port is _more_ permissive, and a "fix" that
matched upstream byte-for-byte would make an iwd2/pst mount with no game copy worse — which is exactly why
this needs a `decisions.md` row rather than a silent patch.

**Shape.** Either record the deviation ("whitespace-separated IDS accepted; upstream requires a space",
with the two vendored files and their line counts as the justification) or split strictly on `' '` and
let the mount fail loudly. Do not do both.

### W17-S4-04 — the item cache's refcount only rises

**Oracle.** `Inventory::GetItemPointer` (`Inventory.cpp:66–72`) is a `gamedata->GetItem`, and _every_
caller gives it back with `free=false`: `GetShieldItemType` `:1685`, `GetArmorItemType` `:1701`,
`FindRangedProjectile` `:1107`, `FindTypedRangedWeapon` (inside `:1142–1164`), `GetEquipExclusion` `:1904`,
`AddSlotEffects` (`:173–200`), `BreakItemSlot` `:1719`. `GameData.cpp:174–177` is
`ItemCache.DecRef(name, free)`, and `RCCache::DecRef` evicts at `refCount == 0` (`Cache.h:66–86`).

**Port.** `#getItemPointer` (`Inventory.js:1200–1208`) asks `this.svc().getItem(...)`, which is
`gameData.getItem(ref, true)` (`boot.js:3466`) → `ItemCache.getResource` → `refCount++`
(`Cache.js:43–49`). Of its nine callers only `breakItemSlot` frees (`:1404`). The comment at
`:1178–1180` states the position:

```js
// Upstream frees the loaded Item via gamedata->FreeItem after each read;
// that is RCCache plumbing — the engine cache owns the lifetime, so the
// port only loads (same convention as killSlot/countItems above).
```

**Consequence.** `ItemCache` entries survive (they are in the `Map`) and their counters grow by one per
inspection; the only eviction path — `freeItem(itm, ref, true)` in `killSlot`/`breakItemSlot` — decrements
`N → N−1` and can never reach 0 once a slot has been inspected twice. An item destroyed by chunking or by a
`ReplacementItem` break therefore stays in memory for the session, and a later `getItem` of the same resref
serves the cached copy rather than re-reading the ITM. Nothing in the slice is unbounded (the key set is
the game's item list), so this is a retention/parity nit, not the wave-16 `W16-S1-01` file-cache class.

**Why P3.** The user-visible law (what the item _is_) is unaffected; the drift is a lifetime/observability
difference, and `RCCache.refCount()` is not read by the inventory. It is filed because the recorded reason
is a false parity claim — the kind rule 19 asks to fix at the comment, not in silence.

---

## §5 Verified clean (wave 18 need not re-read)

**Vendored engine data — exhaustive, byte-exact (the wave-16 `W16-S4-02` closure).**

- `data/unhardcoded/`: **iwd2 474/474 · pst 304/304 · shared 110/110 · bg2 102/102 · bg2ee 89/89** keys, each
  value decoded through the same shape the engine reads (`{ b64 }` for binary, template string for ASCII)
  and compared byte-for-byte with `unhardcoded/<type>/` @ `cf82209`. **0 missing, 0 extra, 0 content
  differences** (`iwd2` 404 binary / 70 text; `pst` 235/69; `shared` 61/49; `bg2` 22/80; `bg2ee` 22/67).
  The only upstream entry not vendored is `unhardcoded/pst/source/` (a directory holding upstream's own
  `baldur.baf`), which is not a resref `ResourceManager` can open — recorded in `decisions.md` r2020.
- `data/override/`: **bg2 5/5 · bg2ee 6/6 · shared 5/5** byte-exact. `iwd2` 3/4 (`41parena.bcs`, 781 KB of
  compiled bytecode, allowlisted out with its reason and the one-line change to include it, `decisions.md`
  r1961; `unhardcoded.test.js` asserts both halves). `override/pst` (7 files) deliberately unvendored —
  four are plainly game resources and three are engine tables that get their own allowlisted row with the
  PST milestone (`decisions.md` r2020). **`W16-S4-02` is closed, verified, and the closure is recorded.**
- **Congruence between the two mount tiers**: `OVERRIDE_BY_TYPE` and `UNHARDCODED_BY_TYPE`
  (`core/Resources/game-sources.js:178–201`) carry the same four keys (`bg2ee`, `bg2`, `iwd2`, `pst`) and
  `createGameSources` passes `?? null` for both, which is upstream's "own type, then `shared`"
  (`Interface.cpp:347–360` above, `:388–402` below).
- **Vendored-but-unread tables are symmetric with upstream.** 36 of the 326 vendored `.2da`/`.ids` files are
  named nowhere in `packages/engine/src` (`denyspl`, `dsclass`, `dsrace`, `k_bn_*` ×9, `k_m_*` ×4,
  `island00`, `iwdshtab`, `avprefs`, `chost`, `foundry`, `lstorm`, `pcmaze`, `sigil`, `mbas2`, `mwyv2`).
  I checked each against the oracle: **none is read by any upstream `.cpp`/`.py` either** (the three hits —
  `iwdshtab`, `foundry`, `sigil` — are comments at `Actions.cpp:7478`, `docs/en/Tables/avatars.txt:4`,
  `Triggers.cpp:4274–4275`). So "vendored and unread" is GemRB's own state, not a port omission.

**Effects / opcodes.**

- `EffectQueue.js` **60/60** upstream `EffectQueue::`-qualified names present. The 17 extra names the port
  carries are none of them inventions, and they account for all 17 exactly: **6** helpers upstream defines
  as file-static (`CheckLevel:690`, `CheckProbability:737`, `CheckOpcodeImmunity:746`,
  `CheckMagicResistance:951`, `CheckSaves:994`, `CheckResistances:1078`) plus `checkType` (upstream's
  `#define MATCH_*`-driven IDS matcher, a method there) and two port-side extractions
  (`iwdStatTarget`, `addEffectToTarget`); **6** members of the object limb (`constructor`, `svc`,
  `getOwner`, `setOwner`, `hasEffects`, `getEffectsCount`); and **2** overload folds
  (`removeAllEffectsBySource` = `RemoveAllEffects(const ResRef&)` at `:1421`,
  `removeAllEffectsByResource` = the `(const ResRef&, ieByte timing)` overload at `:1473`).
- `applyEffect` (`EffectQueue.js:1116–1275`) ↔ `EffectQueue.cpp:1127–1284`: read whole, branch for branch —
  the `JUST_EXPIRED` short-circuit, `Opcode >= MAX_EFFECTS`, `FirstApply` position write, the
  `ProbabilityRangeMin == 100` stat read **with the `ieWord` truncation** (`& 0xffff`, upstream's
  `static_cast<ieWord>`), the resistance call and its `JUST_EXPIRED` + return, `SF_HOSTILE` → `AttackedBy`,
  the `NeedPrepare` block (including the `pstflags`/`IsVariable` onset override and the `INSTANT_LIMITED →
ABSOLUTE` rewrite), the `inTicks ? (Duration?Duration:1)+GameTime : PrepareDuration` split with `>>> 0`,
  the `DelayType` switch (Delayed/Duration/Permanent + the FATAL `error` arm), the `EFFECT_NO_ACTOR`
  message, the `Protection:String` suppression, `SF_LIMIT_EFFECT_STACKING`, and the five-arm result switch.
  `SF_HOSTILE 0x400` (`Spell.h:27`) and `SF_SIMPLIFIED_DURATION 0x40` (`Spell.h:38`) are the values used.
- `Globals::Init` latches: `pstflags = PST_STATE_FLAGS`, `iwd2fx = ENHANCED_EFFECTS`
  (`EffectQueue.cpp:67–68`) ↔ `OpcodeRegistry.js:113–114`; the queue-side twins are supplied
  (`boot.js:3090–3091`) and the comment there records that they were once missing everywhere.
- `decreaseParam1OfEffect` / `decreaseParam3OfEffect` (`:688–736`) ↔ `EffectQueue.cpp:1823–1886`: the
  `> amount / > 0` clamp pair and the `value > amount ? … : …` absorption are identical, including the
  `if (value) return 0` early exit.
- `getSavedEffectsCount`/`getNextSavedEffect`/`getEffectOrder` ↔ `:2254–2269`, `:2186–2209`, `:2229–2241` —
  the `Persistent(gameTime)` filter, the iterator-return shape and the 1-based count with the `&fx == fx2`
  break all match; **their cites now resolve to those definitions.**
- `Effect.persistent` (`Effect.js:277–292`) ↔ `Effect.cpp:150–178`: the `Variable:StoreLocalVariable`
  escape, the four `return false` timing modes, and `ABSOLUTE && Duration == gameTime + 1` with the
  `(gameTime + 1) >>> 0` wrap. `prepareDuration` is `(d ? d*ticks : 1) + gameTime` wrapped.
- `FX_DURATION`/`FX_RESIST`/`SF` (`Effect.js:39–74`) are digit-for-digit `Effect.h:33–64`: the eleven
  timing modes 0–10 with `JUST_EXPIRED = INSTANT_LIMITED_TICKS + 1 = 11` and `ABSOLUTE = 0x1000`, the eight
  resistance bits, and the five `SF_*` save flags (incl. `LIMIT_EFFECT_STACKING 0x800000` and
  `IGNORE_DIFFICULTY 0x2000000`). The three `FX_DURATION.ABSOLUTE` uses in `handlers.js` (`:1764, :1817,
:5525`) are all **writes**, matching the oracle's three writes (`FXOpcodes.cpp:2389, :6014, :6260`) — no
  handler compares a timing mode against `0x1000`, so `DelayType`'s FATAL default arm stays as unreachable
  as it is upstream.
- **Handler parameter coverage, re-derived independently of wave 16**: over all 375 FX + 112 IWD + 22 PST
  bodies, no handler ignores a `Parameter1..6` the oracle reads and no handler invents one (normalised
  comparison of `->ParameterN` reads per paired body). The only _apparent_ extra reads resolve to upstream
  macros (`STAT_MOD_VAR`, `DICE_ROLL`, `EXTSTATE_SET`, `STATE_SET/CURE`, `BASE_STATE_*`,
  `HANDLE_SAVE_BONI`), all of which the port expands.
- Handler bodies read in full and found faithful, with the specific law that made them worth reading:
  `fxDamage` (`FXOpcodes.cpp:1372–1413`) — the `Parameter2 >> 16` type / `& 3` mod type, the
  `modtype == 3 → &= ~3` save-for-half note, `FistOnly → FX_ABORT`, the `Parameter3` hitter extension
  (`applyHitterExtension`, `handlers.js:5742–5756`, reproduces upstream's ERROR + `LastHitter = target`),
  and the 3ED `MC_INVULNERABLE` skip; `fxDispelEffects` (`:2645–2683`) — the magic-slot upper word
  (`>>16` = 0/1/2 with `IE_INV_ITEM_NO_DISPEL` and `GetAnyActiveCasterLevel`), then `Parameter2 & 3` →
  `RemoveLevelEffects(0xffffffff, RL_DISPELLABLE)` / `DispelEffects(CasterLevel)` /
  `DispelEffects(Parameter1)`; `fxCreateContingency` (`:6722–6745`) — cutscene veto,
  `HasEffectWithSource("CastSpellOnCondition", SourceRef)` + `HCStrings::ContingencyDupe`, the dictionary
  P0/P1/P2 write, `EF_SEQUENCER` (32, `Interface.h:159`) and `objects.LastSpellOnMe`; `fxSelectSpell`
  (`:6093–6116`) — `ActionLevel` 5 vs 11, `SetCustomSpellInfo(ReadResRefTable, SourceRef, 0)`, `Type = -1`
  and `EF_ACTION` (8, `Interface.h:157`); `fxApplyEffectRepeat` (`:7412–7463`) — the longer-duration veto,
  the `(Parameter4||1) * defaultTicksPerSec` round and all four frequency arms; `fxAlterAnimation`
  (`:8568–8601`) — the `BeginsWith` prefix (case-insensitive, `ResRef = FixedSizeString<8, strnicmp>`,
  `ie_types.h:104`), the `IsVariable` distance veto, `SetBits(sequence, Parameter1>>16, BitOp(Parameter1 &
0xffff))` (BitOp is `SET 0 · AND 1 · OR 2 · XOR 3 · NAND 4`, `includes/globals.h:219–225` ↔
  `globals.js:175–181`) and the `frame = 0 / animation.clear() / InitAnimation` restart;
  `fx_set_panic_state` (`:1868–1918`) — bloodrage veto, the eye-of-mind abort, the two state writers, the
  `FirstApply || Ticks % round_size` flee gate and the `ENHANCED_EFFECTS` portrait icon;
  `HandleMainStatBonus` (`:895–940`) — the 3ED highest-bonus-wins rule with the `CountEffects == 1` early
  return, `MaxParam1` both directions and the `Parameter1 = 0; Parameter3 = bonus` annul/stash;
  `fx_special_effect` (`PSTOpcodes.cpp:602–631`), `fx_multiple_vvc` (`:635–672`), `fx_change_background`
  (`:676–684`), `fx_stop_all_action` (`:1144–1152`), `fx_retreat_from` (`:88–116`, incl. `IF_RUNNING = 128`,
  `Scriptable.h:68` and `SetRunFlags`' mask algebra `Actor.cpp:8287–8291`), `fx_projectile_use_effect_list`
  (`IWDOpcodes.cpp:2666–2695`, the `Spell` copy → `getEffectBlock` → `SetCaster` → `AddProjectile` with the
  `target ? GlobalID : origin` overload pick), `fx_eye_of_*` (`:1249–1338`, one `eyeHandler` factory is an
  exact fold of seven identical bodies), `fx_recitation`/`fx_recitation_bad` (`:750–780`), `fx_disguise`
  (`:2854–2879`, `BASE_GET` → `getBase`), `fx_barbarian_rage` (`:2904–2919`, `GetBarbarianLevel >= 20`,
  the `GameTime + 1 == Duration` trigger and `ApplySpell("FATIGUE", …, 0)`), `fx_smite_evil` (`:3016–3026`).
- `port-depth`'s one `FEATURE-DROP` (`State:Panic`, `FXOpcodes.cpp:1868–1918`) is a **false positive**: the
  `IWD_MAP_DIMENSIONS` branch lives in `boot.js:3056–3071` (`panicFlee`), which reproduces
  `RunAwayFrom([-1],300)` vs `RunAwayFromNoInterrupt([-1],300)` and the `RandomWalk()` caster-less arm.

**Spells / items / inventory / stores.**

- `Spell::GetEffectBlock`'s `adjustPSTDurations` (`Spell.js:561–574`) ↔ `Spell.cpp:137–161`: the
  `TimingMode 0|3` gate, the `Opcode == 195` exclusion, `skipFx == ignoreFx`, `Duration = base + perLevel *
CasterLevel` wrapped, the `maxDuration` clamp and the `special → IsVariable` onset override. The seam is
  `spldurat(name) → row` and it is **dead** — see `W17-S4-02` (the same holds for `spellfocus`).
- `addCastingGlow` (`Spell.js:443–505`) ↔ `Spell.cpp:80–133`: the `cgsound >= 0 && duration > 1` gate, the
  `0x100` background-sound rule with `'s'`, the gender switch incl. `SEX_SUMMON_DEMON` and `SEX_BOTH`, the
  `t`/`g` selection, `CAS_P{t}{min(cgsound,9)}{g}` vs `CHA_{g}{t}{min(cgsound&0xff,99):02}`, the
  `PlayDirectional` on the caster's position/orientation, and the `CastingGlow` effect with
  `FX_DURATION_ABSOLUTE`, `Duration = GameTime + duration`, `InventorySlot 0xffff`, `Projectile 0`.
- `Item::UseCharge` (`Item.js:321–337`) ↔ `Item.cpp:179–206`: the `header >= CHARGE_COUNTERS || < 0 ||
MaxStackAmount → 0` fold, the `Charges == 0 → CHG_NONE` escape, `--ccount` **written into an `ieWord`**
  (`& 0xffff`), the `ccount > 0` early return and the `type == CHG_NONE → charges[0] = 0` cleanup.
- `ITMExtHeader` field set == `Item.h:129–151` (`useIcon … ProjectileQualifier`, incl. `MeleeAnimation[3]`
  and `features`) and `Item`'s == `Item.h:162–224` (`equipping_features`, `Name`, the two strref pairs,
  `unknown[26]`, `ItemExcl`).
- `Inventory::WhyCantEquip` (`Inventory.js:2045–2071`) ↔ `Inventory.cpp:2017–2071`: the IWD2
  `LAST_MELEE + 1` window, `MagicSlotEquipped → MagicWeapon`, the shield-slot loop with `i+1` vs
  `SLOT_LEFT`, `CanUseShieldSlot`, the twohanded `(slot - SLOT_MELEE) & 1` offhand test and
  `IsSlotBlocked → OffhandUsed`.
- `Store::AcceptableItemType` (`Store.js:193–223`) ↔ `Store.cpp:84–143`: read whole, in order —
  `UNDROPPABLE → None`, `UNSTEALABLE → ~Steal`, `!IDENTIFIED → |ID`, the store-Flags Sell/Buy gates, the
  `pc && Type < BG2Cont` block (`!DESTRUCTIBLE`, `CRITICAL && !BuyCrits`,
  `critical && !CONVERSABLE && SELLABLE_CRITS_NO_CONV → |Sell`, `STOLEN && !Fence`), the `!pc` early return
  and the purchased-category loop ending in `ret & ~Sell`.
- `StoreSession.isValidStoreItem` (`:217–265`) ↔ `GUIScript.cpp:7245–7285`: the `Invalid resource
reference` ERROR, `type == 0 || type == 2` for the pc-side gates, the pickpocket gate, bag-into-itself,
  the `IE_INV_ITEM_SELECTED → |Select` report hack, the capacity rewrite
  `(ret | Capacity) & ~Sell`, and the `rhstore && type != 0` cross-check with its three clauses. The bag arm
  (`getBagDepositRefusal ? None : Sell`) is a **recorded** deviation with its consequence spelled out
  (`decisions.md` r1886 INV-5: `SHOP_FULL` becomes unreachable for a container and the switch is kept as
  written, with the unreachability pinned).
- `SymbolMgr` 9/9 (`SymbolMgr.js`) ↔ `SymbolMgr.h:27–40`; all nine cites land on their declarations.
- `CombatDetails.getCombatDetailsReport` ↔ `GUIScript.cpp:12089–12179`: read whole — the `leftorright & 1`
  fold with `IsDualWielding`, the dead-actor silent `{}`, `getCombatDetails(20, hand, …)`, the
  `Serious problem in GetCombatDetails` ERROR, every key name (`Slot`…`HitHeaderDiceBonus`), the `AC` and
  `ToHitStats` sub-dicts (`Generic` = `GetGenericBonus() + GetFxBonus()`), the missing-item WARNING with the
  `DamageOpcodes` key **absent** (not `[]`), and the `NumDice` key over the `DiceThrown` field.

**Rule-12/21 instruments, this slice's files.** `check-catch-logs` 145 bodies / 0 silent ·
`check-refusal-logs` 37 sites / 0 unlogged · `check-loop-bounds` 20 loops / 0 without `bound:` ·
`port-depth --check` 0 drifted, 0 unmeasured · `engine-purity` 0 errors / 0 host-vocabulary warnings in 505
files · `check-oracle-cites` 21 137 cites, no stale ranges · `check-bare-cites` 32 suspects against a
ceiling of 32 (two in my slice: `EffectQueue.js:1982` and `GameData.js:1595`, both a **bare span** whose
line number is a blank line in every candidate file — a pre-existing, ratcheted baseline, not a new
regression; I did not file them because the baseline is explicitly accepted at this count).

**Wave-16 rows re-checked (5 of 9, more than the 2–4 asked).**

| Row                                | Verdict                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `W16-S4-01` (MeleeAnimation)       | **fixed and holding** — `ITMImporter.js:65` `eh.MeleeAnimation = [...(h.meleeAnimation ?? [0,0,0])];`, decode at `:506`, consumer at `Inventory.js:2039`; the read order still matches `ITMImporter.cpp:303–316`.                                                                                                                                                                                 |
| `W16-S4-02` (IWD2/PST unhardcoded) | **fixed and verified** — see the data section above (474/304 byte-exact, both keys wired).                                                                                                                                                                                                                                                                                                        |
| `W16-S4-03` (EffectQueue cites)    | **fixed** — all six named cites now land: `hasEffectWithParamPair` `:1813–1820` (def 1813), `hasEffectWithSource` `:2139–2143` (def 2139), `hasHostileEffects` `:2340–2352` (def 2340), `getEffectOrder` `:2229–2241` (def 2229), `getSavedEffectsCount` `:2254–2269` (def 2254), `decreaseParam1/3` `:1823–1848`/`:1850–1883` (defs 1823/1841 and 1852/1876 — both ranges cover both overloads). |
| `W16-S4-04` (Table.js cites)       | **fixed** — `Table.js:35,40,51,66` cite `82–85`, `87–90`, `102–114`, `116–119`; `2DAImporter.cpp` defines `GetRowCount` at 82, `GetColNamesCount` at 87, `QueryField` at 102, `QueryDefault` at 116.                                                                                                                                                                                              |
| `W16-S4-05` (STOImporter cites)    | **fixed** — `Open` `22–46` + `GetStore` `48–152` (defs 22/48), `PutHeader` `264–314` (def 264), `PutItems` `316–334` (def 316).                                                                                                                                                                                                                                                                   |

**One `port-depth`-visible hole closed while reading.** The 334-row FXOpcodes pairing's single unbound row
is `NULL` at `FXOpcodes.cpp:780` — a table entry with a null handler pointer, not a missing port.

---

## §6 Blind spots

1. **~343 of 375 FX bodies, ~97 of 112 IWD, ~14 of 22 PST are _screened_, not read.** The screen compares
   the set of `ParameterN` reads, identifier calls, `#CONSTANTS` and numeric literals per paired body; it
   cannot see **branch order**, a swapped `if/else`, a wrong `FX_RESULT` on one arm, or a correct-looking
   call with the arguments in the wrong order. The families most worth a wave-18 read, in this order:
   `fx_cast_spell_on_condition` (oracle 257 lines, port 165 — the largest remaining ratio gap),
   `fx_apply_effect` (`:5372–5450`, the EE-ops list), `fx_set_charmed_state` (`:1141–1261`),
   `fx_death` (`:1418–1512`), `fx_overlay` (`PSTOpcodes.cpp:745–1020`), `fx_tint_screen` (`:447–598`),
   `fx_play_bam_not_blended` (`:218–318`), `fx_turn_undead2/3` (`IWDOpcodes.cpp:1566–1700`),
   `fx_control_undead` (`:1124–1192`), `fx_control` (`:2188–2230`), `fx_mace_of_disruption`
   (`:1732–1792`), `fx_area_effect` (`:2424–2476`), `fx_cloak_of_fear` (`:1196–1243`),
   `fx_summon_pomab` (`:1081–1119`), `fx_day_blindness` (`:2793–2841`), `fx_restoration`
   (`:3029–3049`), `fx_cleave` (`:2924–2965`).
2. **`Spellbook.js` (1 012 lines) was not read this wave** — only token-diffed. The memorisation matrix
   (`memorizeSpell`, `getMemorizableSpellsCount`, `depleteLevel`, `setCustomSpellInfo`,
   `removeBonusMemorizations`) is the one subsystem in this slice whose law I have never opened against the
   oracle. Its 43/43 census is wave-16's.
3. **`StorePricing.js`, `2DAImporter`, `PROImporter`, `SPLImporter`: inherited, not re-derived.** Each was
   read field-by-field by waves 15/16; I re-checked no line of them in this wave, so their "clean" status
   here is inherited rather than re-earned.
4. **`GameData.js`'s cache and `saveStore` limbs** (~1 400 lines unread): RCCache interaction, `SaveStore`'s
   `SaveAsOriginal` bookkeeping, `getXPBonus`/`getDifficultyMod` tables, and the `getEffect` clone path.
5. **`Projectile.js` beyond `setup()`** — `DoStep`, `GetNextExplosionState`, `Payload`, `EndTravel`,
   `NextTarget`, `SetupWall`, `CreateIteration` were token-diffed only, and that diff is heavily polluted by
   the `PEF.X` vs `PEF_X` naming split, so it is close to useless for this file. The travel/explosion
   machine is still the least-read large file in the slice (wave 13/14 read it, nobody since).
6. **`EffectQueue.js`'s ~1 600 unread lines**: `checkSaves`' full body, `checkResistances`,
   `checkOpcodeImmunity`, `addEffectToTarget`, `weaponImmunity`, `sumDamageReduction`, `checkType` (the
   230-line spell-prot/IDS matcher), `dump`.
7. **Behaviour under a live iwd2/pst mount.** `W17-S4-03`'s consequence ("the port binds 370 names, upstream
   0") is derived from the parser law and the file bytes; I did not boot either game type, so the _observable_
   difference (whether a real iwd2 install ships its own `effects.ids` and shadows the fallback) is
   unverified — a mount-level probe would settle it.
8. **Whether `W17-S4-02`'s `pstflags` limb is _observable_ needs one data probe.** The mechanism is proven
   (the bag lacks the key, so the default `false` wins), but the visible half depends on PST spells whose
   ext header sets `Hostile & 4`: if none does, only the duration override is affected. A probe over the
   vendored `unhardcoded/pst/*.spl` (or a PST install's keys) answers it; I did not run one, so the row is
   filed on the mechanism, not on a measured difference.
9. **Two "probably" items, deliberately not filed as findings.**
   (a) `Inventory.js:1178–1180`'s comment is the only record of the refcount convention; if wave 18 decides
   the drift is harmless, the comment should say so explicitly rather than assert cache ownership (this is
   the _comment_ half of `W17-S4-04`, filed as one row).
   (b) `EffectQueue.js`'s `displayStringName` seam is called for **every** first-apply with a descriptor
   strref; with `W17-S4-01` unfixed the port pays a call into `DisplayMessage` per effect that upstream
   short-circuits one frame earlier. Harmless, but a fix at the registry removes it for free.
10. **`EffectQueueFactory.js`, `ItemMgr.js`, `ProjectileMgr.js`, `PolymorphCache.js`** — field/abstract census
    only, as in every prior wave; nothing to read against (upstream is a header contract).

---

## §7 Deep-read round 2

Round 2 executed the read order §6 ranked, plus the call-side end-to-end check on `W17-S4-01` the
coordinator asked for. Nothing in §1–§6 was rewritten; §1 gained one pointer line. Tree state and oracle
are unchanged (`6e79864a`; `_blobs_/gemrb-master/gemrb/` @ `cf82209`) — no file in this slice moved between
the two rounds, so every cite below resolves on both.

**Method.** Bodies were paired by hand, line by line (not by the token screen), with the port's helper
callees opened too (`withinPersonalRange`, `getSpellDistance`, `ticksPerSecond`, `colorBoundInfringed`,
`convertTiming`, `Attack*.js` not needed). Two cheap read-only probes were run and are quoted where they
are evidence: a handler-level call probe (`/tmp/probe.mjs`, builds the real `buildIwdOpcodes`/`buildPstOpcodes`
tables and calls two handlers) and an effect-ref name scan (`/tmp/refnames.mjs`, every string in an effect-ref
position checked against the 513 registered `EffectDesc` names). **No test suite, no soak script, nothing
written outside this report.**

### §7.1 What this round read

| #   | handler / unit                                                                    | oracle span                                                                                 | port span                                                                    | depth                                    | result                                                                                             |
| --- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | `fx_cast_spell_on_condition`                                                      | `FXOpcodes.cpp:6449–6694` (246 lines)                                                       | `handlers.js:4483–4647` (165)                                                | **full, arm by arm**                     | 22/22 `COND_*` arms and all 4 `Parameter1` arms match; `W17-S4-11` (one arm's mechanism)           |
| 2   | `fx_cast_spell`                                                                   | `FXOpcodes.cpp:4741–4783`                                                                   | `handlers.js:3088–3125`                                                      | full                                     | clean                                                                                              |
| 3   | `fx_apply_effect` (+`_curse`,`_repeat`,`_item`,`_item_type`)                      | `FXOpcodes.cpp:5372–5450`, `:5460–5483`, `:7412–7461`, `:7618–7644`                         | `handlers.js:3754–3930`, `:3812–3866`                                        | full                                     | clean (EE-ops list digit-for-digit, 30 entries)                                                    |
| 4   | `fx_set_charmed_state`                                                            | `FXOpcodes.cpp:1141–1261`                                                                   | `handlers.js:1825–1913`                                                      | full                                     | clean                                                                                              |
| 5   | `fx_death` (+ the GORE/explode path)                                              | `FXOpcodes.cpp:1418–1512`                                                                   | `handlers.js:1655–1718`                                                      | full                                     | logic clean; audio limb → `W17-S4-10`                                                              |
| 6   | `fx_overlay` (PST)                                                                | `PSTOpcodes.cpp:745–1020` (275)                                                             | `PSTOpcodes.js:669–911` (243)                                                | full, all 18 `Parameter2` arms           | structure clean; `W17-S4-05` + `W17-S4-06` make it unrunnable/partial in a live boot               |
| 7   | `fx_flash_screen` (PST)                                                           | `PSTOpcodes.cpp:378–387`                                                                    | `PSTOpcodes.js:194–200`                                                      | full                                     | clean (byte unpack `r=p1&0xff…` matches the `unsigned char*` cast on LE)                           |
| 8   | `fx_tint_screen` (PST)                                                            | `PSTOpcodes.cpp:447–598` (152)                                                              | `PSTOpcodes.js:227–352` (126)                                                | full, all 12 `type` arms                 | clean except `W17-S4-05` (6 sites)                                                                 |
| 9   | `fx_turn_undead2` (IWD)                                                           | `IWDOpcodes.cpp:1566–1643`                                                                  | `IWDOpcodes.js:663–747`                                                      | full                                     | clean (incl. the `(check-9)/3` truncation and the `, 0, 50` clamp)                                 |
| 10  | `fx_lich_touch` (IWD)                                                             | `IWDOpcodes.cpp:784–799`                                                                    | `IWDOpcodes.js:237–253`                                                      | full                                     | `W17-S4-07`                                                                                        |
| 11  | `fx_area_effect`, `fx_bleeding_wounds`, `fx_cloak_of_fear`, `fx_play_bam_blended` | `IWDOpcodes.cpp:2424–2476`, `:2383–2420`, `:1196–1243`, `PSTOpcodes.cpp:151–208`            | `IWDOpcodes.js:805–830`, `:1082–1110`, `:2337–2360`, `PSTOpcodes.js:494–526` | the `Parameter3/4` + duration limbs only | all four are `W17-S4-05` sites                                                                     |
| 12  | `fx_generic_effect`                                                               | `FXOpcodes.cpp:3558–3563`                                                                   | `handlers.js:2247–2249`                                                      | full                                     | clean — and **there are no PST/IWD branches in it**: both sides are a two-line `return FX_APPLIED` |
| 13  | refresh-path stat writes (`IE_STONESKINS`, `AC.HandleFxBonus`, opcode rewrite)    | `PSTOpcodes.cpp:975`, `IWDOpcodes.cpp:1612`, `:1794`, `core/Scriptable/Actor.cpp:2740–2770` | `PSTOpcodes.js:863`, `IWDOpcodes.js:715`, `:251`, `Actor.js:3805`            | medium (the interaction only)            | parity — see §7.4 item 6                                                                           |

Everything else in the three plugin files stays at the phase-1 screen depth; §7.5 says what that still
hides.

### §7.2 New findings

| #         | Sev    | Kind   | Port (file:line)                                                                                                                                                                                                                                                                                                                       | Oracle cite                                                                                                                                                                                                                                                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Conf.  |
| --------- | ------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| W17-S4-05 | **P2** | BUG    | `plugins/PSTOpcodes/PSTOpcodes.js:621` (`convertTiming`), `:277,:316,:317,:334` (`fx_tint_screen`), `:511` (`fx_play_bam_blended`); `plugins/IWDOpcodes/IWDOpcodes.js:810–811` (`fx_area_effect`), `:1101` (`fx_bleeding_wounds`), `:2351` (`fx_cloak_of_fear`); supplier `boot.js:2963`, `:3083`, `:5043`+`:5062`; `core/Core.js:230` | `PSTOpcodes.cpp:738` (`ConvertTiming`), `:502,:565–566,:586`, `:186`; `IWDOpcodes.cpp:2447,2449`, `:2409`, `:1218` — every one reads `core->Time.defaultTicksPerSec` as a **value**                                                                                                                        | **`ctx.defaultTicksPerSec` is supplied as the number `15`, but ten handler sites call it as a function, so those handlers throw `TypeError` at the call.** boot's `fxctx` gets `defaultTicksPerSec: timeStruct.defaultTicksPerSec` (a number, `Core.js:230`), and the seam-copy loop copies the same number off `fxServices`. The two builders' _fallback_ bags define it as `() => 15` (`PSTOpcodes.js:932`, `IWDOpcodes.js:2577`), and `ctx` spread last wins, so only a bare build (and the two unit pins) see a callable. Blast radius on PST/IWD2: `convertTiming` is the duration gate of 13 call sites (all of `fx_overlay`'s timed arms, `fx_prayer`-class arms at `:444`), plus `fx_tint_screen`, `fx_play_bam_blended`, `fx_area_effect`, `fx_bleeding_wounds`, `fx_cloak_of_fear`. `EffectQueue.applyEffect` calls `ed.fn(...)` with **no `try`** (`core/EffectQueue.js:1262`), so the throw leaves the effect pass.                                                                                                                   | probe: `buildPstOpcodes({defaultTicksPerSec: 15, …})` → `Overlay` prints `TypeError: ctx.defaultTicksPerSec is not a function`; `buildIwdOpcodes(…)` → `AreaEffect` the same; `grep -c "ctx.defaultTicksPerSec()"` = 10 sites in 6 functions; `fxServices` has `roundSec: () => …` (`:3149`) and `turnSec: () => …` (`:3166`) but `defaultTicksPerSec: 15` (`:3083`) — the only value in a function-shaped bag; pins `batch57-pstopcodes.test.js:342` and `batch58-iwdopcodes.test.js:775,791` pass `() => 15`, which is why the suite is green; `effectqueue.test.js:372` records the _opposite_ convention for the queue-side svc ("is a NUMBER (was called as a function)") | high   |
| W17-S4-06 | **P2** | PARITY | `plugins/PSTOpcodes/PSTOpcodes.js:684, :699, :722, :768, :789` (`"ArmorClassModifier"`)                                                                                                                                                                                                                                                | `PSTOpcodes.cpp:688` (`fx_armor_ref = { "ACVsDamageTypeModifier" }`), used at `:766, :775, :833–838, :856, :866`; the only registered desc name is `FXOpcodes.cpp:407`                                                                                                                                     | **PST's `fx_overlay` passes an effect name that does not exist, so four overlay spells lose their AC limb and log an ERROR.** The oracle's `fx_armor_ref` resolves through `EffectDesc("ACVsDamageTypeModifier", …)`; the port writes `"ArmorClassModifier"`, which is not one of the 513 registered desc names and is not in any vendored `effects.ids`, so `resolveEffect` returns `-2`, `createEffectCopy` returns `null` (`core/EffectQueue.js:448`) and `Actor.applyEffectCopy` logs `"Failed to create effect copy for {}"` (`Actor.js:2127–2134`) and applies nothing. Affected: shield (`Parameter2 1`, AC 3 vs type 16), black barbed shield (`2`), protection from evil (`12`), submerge the will (`15`), and the hand-fixed AC effect of `case 7` (which upstream deliberately rewrites to `INSTANT_LIMITED`, `0xffff`, `FX_NO_RESIST_CAN_DISPEL`, `Parameter3 = 8+CasterLevel` — all of that bookkeeping is built and then thrown away).                                                                                              | `/tmp/refnames.mjs`: 5 unresolvable names in effect-ref position across the three plugins, of which this one is 5 sites; `grep -rn "ArmorClassModifier" packages/engine/src` → only the five PST call sites, nothing registers it; `grep` of all vendored `unhardcoded/*` + `override/*` → no such effect name upstream either                                                                                                                                                                                                                                                                                                                                                 | high   |
| W17-S4-07 | **P2** | PARITY | `plugins/IWDOpcodes/IWDOpcodes.js:251` (`ctx.resolveEffect("HoldCreature")`)                                                                                                                                                                                                                                                           | `IWDOpcodes.cpp:299` (`fx_hold_creature_ref = { "State:Hold" }`), used at `:794`; desc row `FXOpcodes.cpp:727`                                                                                                                                                                                             | **IWD2 `LichTouch` (0xfb) converts itself into a non-existent opcode, so the hold half of the spell is dead.** Upstream rewrites the effect to `State:Hold` and keeps it (`FX_APPLIED`, `INSTANT_LIMITED`, `Duration = Parameter1`); the port rewrites `fx.Opcode = -2` and re-enters the queue as an unknown opcode, which `applyEffect` refuses (`EffectQueue.js:1203–1216`, one WARNING per opcode) — the cold damage lands, the hold never does. The registry spells the same name correctly at two other call sites (`handlers.js:5734–5735`, `"State:Hold"`), which is what makes this a slip rather than a decision.                                                                                                                                                                                                                                                                                                                                                                                                                       | name scan (as above); `grep -n "State:Hold"` on both sides; the `-2` path read in `OpcodeRegistry.resolveEffect` (`:164–170`) and `EffectQueue.applyEffect` (`:1203`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | high   |
| W17-S4-08 | P3     | PARITY | `handlers.js:5382` (`ctx.resolveEffect("LevelDrain")`, `fx_puppet_identity` / simulacrum arm)                                                                                                                                                                                                                                          | `FXOpcodes.cpp:826` (`fx_leveldrain_ref = { "LevelDrainModifier" }`), used at `:6863`; desc row `:583`                                                                                                                                                                                                     | the simulacrum's "healable level drain" is created with an unresolvable name, so `createEffect` gets `-2`/`null` and the copy never receives the half-level drain upstream gives it. The sibling restore handler in the **same file** uses the right name (`handlers.js:1458` `"LevelDrainModifier"`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | name scan; oracle `:6863` vs port `:5379–5386`; `grep -c LevelDrain` on both                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | high   |
| W17-S4-09 | P3     | PARITY | `handlers.js:2944` (`ctx.resolveEffect("Protection:DisplayString")`, `fx_display_string`)                                                                                                                                                                                                                                              | `FXOpcodes.cpp:830` (`fx_protection_from_display_string_ref = { "Protection:String" }`), used at `:4552`; desc row `:659`                                                                                                                                                                                  | the guard that suppresses a repeated `DisplayString` while a matching string-protection effect sits on the queue can never match, because the port asks for an effect name that does not exist. Upstream stays silent where the port prints again — the mass-cure/narration case the guard exists for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | name scan; `Protection:String` is registered (`handlers.js:5867`) and is what the oracle's ref resolves to                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | high   |
| W17-S4-10 | P3     | PARITY | `handlers.js:1678, :1691, :1696` (`fx_death`), `:3185` (`playRemoveEffect`), `:4296` (`fx_sparkle`), `:2882`, `:2921`, `:5291`; `PSTOpcodes.js:716`; `IWDOpcodes.js:663`, `:2158`                                                                                                                                                      | `FXOpcodes.cpp:1453,1467,1472` (GORE/GORE2), `:934–939` (`PlayRemoveEffect`), `:4602` (sparkle), `:5305,5307` (`fx_playsound`), `:4536` (display-string block), `:3753,3755` (item-gone), `PSTOpcodes.cpp:803`, `IWDOpcodes.cpp:1569, :1894` — all `Play(res, AudioPreset::X, SFXChannel::Y, target->Pos)` | **the effect handlers misuse the `playSound` seam's argument slots: six sites pass the Actor where the `Point` belongs, and the preset/channel arguments are dropped or passed as lowercase names where the audio layer expects the `AudioPreset`/`SFXChannel` numbers.** `playSound(ref, pos, preset, channel)` forwards straight to `AudioPlayback.playAt` → `configPresetByChannel(channel, point)` → `AudioPoint.fromPoint(p)` reads `p.x`/`p.y`, so an Actor yields `(undefined, undefined)`; `getVolumeByChannel("hits")` reads `this.channels["hits"]` = `undefined`, and a missing channel becomes `0` (Narrator) instead of `SFXChannel::Hits` (18) / `Monster` / `GUI`. The engine-side convention is proven by `Actor.js:8609` (`AudioPreset.SPATIAL, SFXChannel.HITS`) and by two correct-shaped sites in the same file (`handlers.js:2882, :2921` pass `target.Pos`). Auditor's honest limit: the audible result depends on the driver's handling of a `NaN` channelVolume, which is S1's `plugins/SDLAudio` line, not this slice's. | seam read at `boot.js:2982–2983` → `playSoundRes` `:3184–3205` → `Playback.js:107–113` → `PlaybackConfig.js:26–28`; `AudioSettings.js:44` (`HITS: 18`) and `:132–135` (`channels[channel]`); all ten call sites read in place                                                                                                                                                                                                                                                                                                                                                                                                                                                  | high   |
| W17-S4-11 | P3     | PARITY | `handlers.js:4566–4569` (`COND_TIMEOFDAY` arm)                                                                                                                                                                                                                                                                                         | `FXOpcodes.cpp:6585–6590` (hand-built `Trigger`, `int0Parameter = fx->IsVariable`, `GameScript::TimeOfDay(nullptr, parameters)`); `GameScript/Triggers.cpp:3965–3981` (the band law reads `int0Parameter` only)                                                                                            | the oracle calls the trigger function directly with a synthesised `Trigger`; the port **re-parses a generated script string** (`TimeOfDay(<IsVariable>)`) through `runtime.generateTrigger` and also passes `target` as the Sender where upstream passes `nullptr`. Where the parse succeeds the result is identical (the port's own `timeofday` handler reads `trigger.int0Parameter`, `StatTriggerLinks.js:844–850`), but the arm now depends on the install's `trigger.ids` prototype text: a prototype without an `I` slot drops the argument, `int0Parameter` stays 0, and the condition becomes "daytime" forever instead of the requested band — a silent difference, not a crash.                                                                                                                                                                                                                                                                                                                                                         | both arms read; `ParseText.#generate` (`ParseText.js:334–361`) and `evaluateString` (`GameScript.js:664–667`) read; `GameScript::EvaluateString` (`GameScript.cpp:2004–2018`) for the _other_ `EvaluateString` arm (`COND_DIED_ANY`), which the port does mirror exactly                                                                                                                                                                                                                                                                                                                                                                                                       | medium |

Totals for round 2: **0 P0 · 0 P1 · 3 P2 · 4 P3** — kinds: `BUG` 1 · `PARITY` 6. Slice totals including §3:
**0 P0 · 0 P1 · 5 P2 · 6 P3**.

### §7.3 Detail (the three P2s)

#### W17-S4-05 — the effect context carries `defaultTicksPerSec` as a value; ten handlers call it

Oracle (`PSTOpcodes.cpp:735–743`):

```cpp
static inline void ConvertTiming(Effect* fx, int Duration)
{
	// GameTime will be added in by EffectQueue
	fx->Duration = Duration ? Duration * core->Time.defaultTicksPerSec : 1;
```

Port (`PSTOpcodes.js:619–624`):

```js
function convertTiming(fx, duration, ctx) {
	// GameTime is added by the EffectQueue, not here.
	fx.Duration = (duration ? duration * ctx.defaultTicksPerSec() : 1) >>> 0;
```

The call shape is the only difference — and it is fatal. `core->Time.defaultTicksPerSec` is a `tick_t`
member (`core/Core.js:230` sets it to `15`), so upstream multiplies by a number; the port invokes a
property that boot fills with that same number:

- `boot.js:2963` — inside the `fxctx` literal: `defaultTicksPerSec: timeStruct.defaultTicksPerSec,`
- `boot.js:3083` — inside `fxServices`, copied onto `fxctx` by the seam loop at `:5043` (`"defaultTicksPerSec"`)
  → `:5062` (`fxctx[key] = fxServices[key]`).
- `core/Core.js:230` — `this.defaultTicksPerSec = 15;` (the `TimeStruct`).
- the builders' fallbacks (`PSTOpcodes.js:932`, `IWDOpcodes.js:2577`) spell it `() => 15`, and because
  `...ctx` is spread **last** (`PSTOpcodes.js:940`, `IWDOpcodes.js:2602`) the live number wins.

Probe (`/tmp/probe.mjs`, the real builders, a ctx shaped exactly like boot's):

```
overlay THREW: TypeError - ctx.defaultTicksPerSec is not a function
areaeffect THREW: TypeError - ctx.defaultTicksPerSec is not a function
```

Consequence. `convertTiming` is the duration gate of the whole PST overlay family: 13 call sites
(`PSTOpcodes.js:444, 679, 683, 698, 705, 709, 754, 767, 777, 782, 788, 799, 840`; the oracle site for the first is `PSTOpcodes.cpp:1181`), i.e. every timed arm of
`fx_overlay` plus `fx_detect_evil`'s helper path. With it throwing, six more handlers die outright
(`fx_tint_screen`, `fx_play_bam_blended`, `fx_area_effect`, `fx_bleeding_wounds`, `fx_cloak_of_fear`) — and
`EffectQueue.applyEffect` does not catch (`core/EffectQueue.js:1262` `res = ed.fn(this.Owner, target, fx);`),
so the exception leaves the pass that `Actor.refreshEffects` (`Actor.js:3805`) is running.

Why no wave caught it. The two pins that cover these files supply the function shape themselves
(`packages/engine/test/batch57-pstopcodes.test.js:342`, `batch58-iwdopcodes.test.js:775,791`
`defaultTicksPerSec: () => 15`), and `effectqueue.test.js:372` documents the _value_ convention for the
queue-side services — the two convention halves never met a test. A boot-level PST/IWD2 effect smoke test
would have caught it in one line; that is the `TEST-GAP` half of this row.

Fix shape (one line per choice, not zero): either make the seam a function everywhere (`fxctx.defaultTicksPerSec
= () => timeStruct.defaultTicksPerSec`) or read it as a value at the ten sites (`ctx.defaultTicksPerSec`,
the way `ticksPerSecond(ctx)` already reads `ctx.time?.defaultTicksPerSec` at `handlers.js:301–313`). The
second is the smaller diff and matches the FX file's own law.

#### W17-S4-06 — `"ArmorClassModifier"` is not an effect

Oracle (`PSTOpcodes.cpp:688`):

```cpp
static EffectRef fx_armor_ref = { "ACVsDamageTypeModifier", -1 };
```

used in `fx_overlay` as `target->ApplyEffectCopy(fx, fx_armor_ref, Owner, 3, 16);` (`:766`), `(2, 0)` at
`:775`, `(2, 0)` at `:856`, `(2, 16)` at `:866`, and rebuilt by hand at `:833–838`:

```cpp
newfx = EffectQueue::CreateEffectCopy(fx, fx_armor_ref, 6, 16);
newfx->TimingMode = FX_DURATION_INSTANT_LIMITED;
newfx->Duration = 0xffff;
newfx->Resistance = FX_NO_RESIST_CAN_DISPEL;
newfx->Parameter3 = 8 + fx->CasterLevel;
```

Port (`PSTOpcodes.js:684` and the four siblings):

```js
target.applyEffectCopy(fx, "ArmorClassModifier", owner, 3, 16);
```

`resolveEffect("ArmorClassModifier")` → `findEffect` misses (no such `EffectDesc` in any plugin, no such
name in any vendored `effects.ids`) → `-2` (`OpcodeRegistry.js:148–170`) → `createEffectCopy` returns `null`
(`EffectQueue.js:448`) → `Actor.applyEffectCopy` logs `ERROR "Failed to create effect copy for
ArmorClassModifier!"` and applies nothing (`Actor.js:2114–2135`). Four PST spells therefore lose their AC
component **and** each cast emits 1–2 ERROR lines, which matters for the "no silent failure" rule in the
opposite direction: the log is correct, the name is wrong.

#### W17-S4-07 — `"HoldCreature"` is not an effect either

Oracle (`IWDOpcodes.cpp:790–798`, inside `fx_lich_touch`):

```cpp
///convert to hold creature
fx->Opcode = EffectQueue::ResolveEffect(fx_hold_creature_ref);   // { "State:Hold", -1 }, :299
fx->Duration = fx->Parameter1;
fx->TimingMode = FX_DURATION_INSTANT_LIMITED;
```

Port (`IWDOpcodes.js:250–253`):

```js
// convert to hold creature.
fx.Opcode = ctx.resolveEffect("HoldCreature");
```

`"State:Hold"` is registered (`handlers.js` → `makeEffectDesc("State:Hold", …)`; the oracle's desc row is
`FXOpcodes.cpp:727`) and binds to `0xaf`; `"HoldCreature"` exists only as a C++ _function_ name, never as a
desc name, so the port writes `-2`. Consequence: IWD2 `LichTouch` deals its cold damage, then re-queues
itself as an unknown opcode; upstream holds the target for `Parameter1` seconds. Note the port keeps
`return FX_RESULT.APPLIED`, so the broken effect also stays in the queue instead of expiring.

### §7.4 Confirmations, the W17-S4-01 end-to-end answer, and item 6

**confirms W17-S4-01 — and the table is the only missing link.** The coordinator's question was whether
`boot.js` passing the vendored `efftext.2da` would be a one-line fix or would expose a second dead hop. I
walked every hop from the loader to the pixel:

1. `boot.js:5109` — `registry.init(effectsIds.valueToSymbol, { hasFeature: hf })` — the only caller.
2. `OpcodeRegistry.init` (`:108–150`) takes `efftext` from the options and stamps
   `this.opcodes[i].strref = lookupEffText(efftext, i)` (`:143`) on the **bound copy** — the same object
   `getOpcodeDesc` hands out.
3. `lookupEffText` (`:33–60`) needs only `getRowCount`/`getRowName`/`queryFieldAsStrRef`, all three present
   on `core/Table.js` (`:36`, `:87`, `:107`) and on the wrapper `gameData.loadTable` builds
   (`boot.js:2059–2063`).
4. `cache.peekTable("efftext")` resolves the vendored file: `createGameSources` mounts `OVERRIDE_BG2EE`
   above the game (`core/Resources/game-sources.js:179`) and `data/override/bg2ee.js:17` carries
   `efftext.2da` with the five live rows.
5. `EffectQueue.applyEffect` reads `const ed = s.getOpcodeDesc(fx.Opcode)` (`:1203`) and, on the target +
   `FirstApply` gate, calls `s.displayStringName(ed.strref, GUIColors.WHITE, target, STRING_FLAGS.SOUND)`
   (`:1247`); `s` is the queue's services, and the actor queue is built with `fxServices`
   (`boot.js:3484`).
6. `fxServices.displayStringName` (`boot.js:3113–3114`) → `displaymsg.displayStringNameRef`
   (`core/DisplayMessage.js:314–317`) → `getString` (`boot.js:2782–2787`) → `displayStringName`
   (`DisplayMessage.js:301–311`) → `displayString` (`:268–295`: message label → inventory TextArea →
   message TextArea → overhead on the target). Every hop is implemented; **there is no second missing
   link**.

What would print, exactly: for each of the five bound opcodes a white, speaker-prefixed line
(`"<name>: <text>"`, `formatName` at `DisplayMessage.js:305–310`) carrying `STRING_FLAGS.SOUND`, on the
first apply only — Death `14026`, Poison `14017`, Sleep `20438`, Unsummon `14065`, Petrification `14127`
(`data/override/bg2ee.js:17–26`; `#12 DAMAGE 14027` is a `#` row and `valid_signednumber` rejects it on both
sides). Today it prints **nothing at all**: `makeEffectDesc` writes `strref: ieStrRef.INVALID` =
`0xffffffff` (`OpcodeRegistry.js:29`, `core/ie_types.js:23`), the TLK path treats `0xffffffff` as a
reserved/override ref and returns `""` (`TLKImporter.js:450–470`), and `displayStringName` returns on the
empty text (`DisplayMessage.js:304`) — so the defect is silent, which is why two waves of
`displayStringName` reads did not surface it.

Two notes the fixer should carry:

- The DisplayMessage guard compares against `-1` (`STRREF_INVALID`, `DisplayMessage.js:33`) while the
  registry writes `0xffffffff`; upstream compares against `ieStrRef::INVALID` (`DisplayMessage.cpp:345`).
  Harmless today only because the TLK layer returns `""`; it is S1's file, so it is recorded here rather
  than filed. It does mean the port pays one `getString` per first-apply that upstream short-circuits
  (§6 item 9b).
- Wire the **wrapper**, not the bare parse: `efftext: gameData.loadTable("efftext")` reproduces
  `gamedata->LoadTable` (`EffectQueue.cpp:83`) and satisfies `lookupEffText`'s duck-typed branch.

**confirms W17-S4-02** — unchanged by this round: `spellfocus`/`spldurat`/`pstflags` still have no
supplier; nothing in the newly read bodies feeds them.

**`fx_cast_spell_on_condition` / `fx_cast_spell` — read clean, with one exception (W17-S4-11).** Both sides
agree on: the `FirstApply && Parameter3` deplete loop and its `IE_SPL_CLASS_ID` existence gate
(`FXOpcodes.cpp:6470–6485` ↔ `handlers.js:4486–4491`); `AddPortraitIcon(PI::CONTINGENCY)`
(`:6487–6489` ↔ `:4492`); the `!map` early return; all four `Parameter1` arms including the
"don't attack yourself" guard on `LastHitter` (`:6501–6505` ↔ `:4503–4506`); all 22 `COND_*` arms, with the
`P.COND_*` values identical to `includes/opcode_params.h:44–65` (`COND_GOTHIT 0 … COND_SPELLSTATE 21`);
the **argument order** of the range arms, `WithinPersonalRange(target, actor, 4)` — upstream's own odd
order (`:6563`, `:6568`) is preserved, and the port's `withinPersonalRange(a, b, dist)` computes
`personalDistanceScriptables(b, a)` (`core/Core.js:190–197`), i.e. the same orientation; the `per_round`
law including `Owner->Ticks % act->GetAdjustedTime(core->Time.round_size)` and the `Parameter4/5` reset
(`:6608–6626` ↔ `:4600–4616`, plus a port-only `roundSize &&` guard that only skips a divide-by-zero);
the fire-shield de-dupe (`entry && actor->GetGlobalID() == fx->Parameter4 && GameTime - fx->Parameter5 <
defaultTicksPerSec/2`, `:6627–6634`); the four-ref cast loop with `GetSpellDistance` + range check + the
`ContingencyFail` line (`:6668–6685` ↔ `:4630–4642`); `SetSpellResRef` restore and
`Parameter3 → FX_NOT_APPLIED` (`:6690–6694`). `fx_cast_spell` matches branch for branch including the
`ForceSpellRES("{res}",[-1],{p1})` string, the re-fetch for a non-actor position and the
`Parameter2 == 2` "ees" arm (`:4741–4783` ↔ `:3088–3125`).

**`fx_apply_effect` — read clean.** `match_ids(target, Parameter2, Parameter1)` first; the `bypass`
default and its two feature arms; `GetEffect(Resource, -1, Pos)` (the `-1` level, hence no `Power` write);
the seven inherited fields (`RandomValue` re-rolled 1–100, `Target = FX_TARGET_PRESET`, timing, duration,
caster, source, `Parameter6`); the 30-entry EE ops list — compared element by element
(`FXOpcodes.cpp:5404` ↔ `handlers.js:3809–3812`, both sides `3,36,127,213,323,5,37,129,218,325,15,39,135,
233,330,33,44,145,236,331,34,53,210,241,335,35,71,211,246,342`); the `FirstApply && (IsVariable ||
INSTANT_PERMANENT_AFTER_BONUSES)` queue-replacement hack; the targetless twin queue with `SetOwner(Owner)`;
the write-back of `Parameter3/4/IsVariable` and the one-shot resistance marker. `_curse`
(`:7618–7644`) and `_repeat` (`:7412–7461`, incl. the `Parameter4` frequency multiplier and the
`GetAdjustedTime` modulo, plus `case 4`) match. The shared-object worry is answered: `GameData.getEffect`
returns `clone()` on both the hit and the miss path (`core/GameData.js:880–887`), so `myfx` mutation cannot
poison the cache.

**`fx_set_charmed_state` — read clean.** Blood-rage and protection-from-evil refusals; the
`Parameter1 && STAT_GET(IE_GENERAL) != Parameter1` gate; the `EXTSTATE_EYE_MIND` abort
(`RemoveAllEffects(fx_eye_mind_ref)` where the port's `"EyeOfTheMind"` **is** the oracle's name,
`FXOpcodes.cpp:842`); the newest-effect suppression via `CountEffects`/`GetEffectOrder`; the
`DiceThrown`/`DiceSides` latches; all six `Parameter2` arms with their intentional fallthroughs reproduced
as grouped `case`s (identical because the display is `FirstApply`-gated and case 1000/1002/1005 have no
body); `STATE_SET(STATE_CHARMED)` and the `STAT_SET_PCF` pair (`EffectQueue.h:92` `SetStat(stat, mod, 1)` ↔
`Actor.js:2642` `setStat(stat, value, pcf)`).

**`fx_death` — logic clean; only the audio limb diverges (W17-S4-10).** Eye-of-the-spirit abort; the
`DeathWard` guard restricted to `Death2` (`fx_death_ward_ref`/`fx_death_magic_ref` = `"DeathWard"`/
`"Death2"`, `FXOpcodes.cpp:832–833` — both names registered on the port side); the 10-arm damage-type
switch with `DISABLECHUNKING` gating on arms 1/64/128; the chunking mask clear; the
`damagetype != DAMAGE_COLD` state cure; `ShouldModifyMorale → BASE_SET(IE_MORALE, 10)`; `InCutSceneMode →
giveXP`; `Damage(0, type, killer)` then `Die(killer, giveXP)`; and `onEveryoneDead`
(`GUIWORLD`/`DeathWindowPlot`, installed at `boot.js:5008`).

**`fx_overlay` — every `Parameter2` arm matches; see W17-S4-05 and W17-S4-06 for why it cannot run
faithfully.** All 18 arms were compared statement by statement (including `Parameter3 = RAND(3,12)+level`,
the black-barbed-shield projectile de-dupe, antimagic's `1..9` protection loop and `STATE_ANTIMAGIC`, flame
walk's `0x23` delay effect, the strength-spell branch's three projectile exclusions and its
`HasEffectWithSource(fx_colorpulse_ref, fx_SourceRef)` timing fix-up, and the trailing VVC block with
`DetachTwin` before `AddVVCell`). The two `ctx` seams it needs beyond the broken one are real:
`ctx.hourSec` (`boot.js:5083`), `ctx.getSpellAbilityDie` (`:5003`), `fxqueue.hasEffectWithSource`
(`EffectQueue.js:577`).

**`fx_flash_screen`, `fx_tint_screen`, `fx_generic_effect`.** `fx_flash_screen` is exact, including the
little-endian byte unpack and the `SetFadeFromColor(2)` floor. `fx_tint_screen` matches all twelve `type`
arms, `ColorBoundInfringed`'s deliberately swapped `b`/`g` weights (`PSTOpcodes.js:208–212` ↔
`PSTOpcodes.cpp:431–445`), the `Parameter3/4/5` first-apply latching and both `case 101` exits; its one
deviation is recorded in the body (a `div === 0` guard where upstream divides unchecked). `fx_generic_effect`
has **no** PST/IWD branches on either side — it is `return FX_APPLIED` (`FXOpcodes.cpp:3558–3563` ↔
`handlers.js:2247–2249`); the descriptor census is 23 rows upstream vs 22 in the port, the missing name
being `ACVsCreatureType`, which the port registers to an inline clone of the same one-line body
(`handlers.js:5883–5891`) — behaviour identical, so not filed.

**Item 6 — handlers that write a stat the refresh path re-applies.** `Actor.refreshEffects`
(`Actor.js:3805`) ends in `fxqueue.ApplyAllEffects`, i.e. **every queued effect's handler runs again** on
each refresh, with `FirstApply` clear. The three stat-writing handlers on my §6 list behave the same as
upstream under that law, so they are parity rather than findings: `fx_overlay`'s cloak of warding writes
`IE_STONESKINS = 1` **unguarded** (`PSTOpcodes.js:863` ↔ `PSTOpcodes.cpp:975`, both outside `FirstApply`);
`fx_turn_undead2`'s rebuke arm calls `AC.HandleFxBonus(-2, …)` **unguarded** (`IWDOpcodes.js:715` ↔
`IWDOpcodes.cpp:1612`), so it accumulates per refresh on both sides (upstream quirk preserved);
`fx_lich_touch`'s opcode rewrite is `FirstApply`-independent on both sides. The genuinely unguarded
divergence I did find in that class is W17-S4-07, where the rewrite lands on `-2` instead of `0xaf`.

### §7.5 remaining blind spot

1. **~330 FX / ~97 IWD / ~16 PST bodies are still screen-only.** Round 2 read 13 units in full; the screen
   cannot see a swapped `if/else`, a wrong `FX_RESULT` on one arm, or arguments in the wrong order — and it
   demonstrably missed all seven rows above, four of which are _single string literals_. The next rank for
   wave 18: `fx_puppet_identity` (the arm W17-S4-08 sits in, 120 lines unread), `fx_control`/`fx_control_undead`
   (IWD `:2188–2230`, `:1124–1192`), `fx_mace_of_disruption` (`:1732–1792`), `fx_summon_pomab`
   (`:1081–1119`), `fx_day_blindness` (`:2793–2841`), `fx_restoration` (`:3029–3049`), `fx_cleave`
   (`:2924–2965`), `fx_cloak_of_fear`'s body proper (`IWDOpcodes.cpp:1196–1243` — only its duration limb was
   read here), then the FX stat-set cluster (`fx_strength_modifier`, `makeMainStatModifier`'s `*Pre` hooks)
   against `Actor.js`'s readers.
2. **Effect-ref names are only now machine-checked once.** `/tmp/refnames.mjs` covers the four
   `applyEffectCopy`/`createEffectCopy`/`resolveEffect`/`hasEffect*` call shapes and double-quoted literals.
   A ref built by concatenation, a `ref` object literal (`{ name: "X", opcode: -1 }`), or a name passed
   through a variable would still slip by; a one-off `scripts/check-effectrefs.mjs` in the coordinator's
   gate (like `check-oracle-cites`) would make this class non-recurring. I filed the four misses I found;
   the class is not exhausted.
3. **`W17-S4-05`'s blast radius is derived, not observed.** I proved the `TypeError` on two handlers with
   the real builders; I did **not** boot PST or IWD2, so how far the uncaught throw travels in a live
   `refreshEffects` (one effect, the whole queue pass, or the tick) is unmeasured. A PST mount plus one
   `TintScreen` cast answers it; until then the row is filed at P2 with "P1 on any PST/IWD2 mount" as the
   honest ceiling.
4. **`W17-S4-10`'s audibility is S1's line.** Whether `channelVolume: undefined` silences a chunk
   (`SDLAudio.js:145` `Math.trunc((MIX_MAX_VOLUME * undefined) / 100)`) or merely mis-volumes it depends on
   the driver seam I do not own; I filed the call-site defect and left the acoustic consequence unnamed.
5. **Still not read this wave, unchanged from §6:** `Spellbook.js`'s memorisation matrix, `StorePricing.js`
   and the four importers inherited from waves 15/16, `GameData.js`'s cache/`saveStore` limbs,
   `Projectile.js` beyond `setup()`, and `EffectQueue.js`'s ~1 600 unread lines (`checkSaves`,
   `checkResistances`, `checkOpcodeImmunity`, `checkType`, `dump`). Round 2 touched
   `applyEffect`/`countEffects`/`hasEffect*` only.
6. **`COND_TIMEOFDAY` (W17-S4-11) needs one data probe** — the `trigger.ids` prototype for `TimeOfDay` on a
   real BG2:EE install — before anyone decides whether it is cosmetic or a silent always-false arm. I did
   not have the install.
