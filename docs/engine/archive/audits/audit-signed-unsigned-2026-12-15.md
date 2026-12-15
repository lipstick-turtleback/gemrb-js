# Audit — signed/unsigned reads and comparisons (2026-12-15)

Scope: the owner reported that the item window shows _Leather Armor AC 8_ next to _Mail of the Dead +2
AC 3_ and read it as "armor class calculated in reversed order", then asked whether the same class of
mistake — signed/unsigned integer conversions — is present elsewhere. This audit answered both
questions: the report itself, the whole armor-class pipeline, every numeric field read by the binary
importers, and the places where the engine compares a stat that C++ stores as an `ieDword`.

Method: three read-only readers, one per area, each diffing the port against
`_refs_/gemrb-master/gemrb` line by line; the AC reader additionally ran the real BG2:EE data through
the ported opcode handlers to produce numbers. Every finding below quotes a port line **and** the
oracle line it must reproduce; every fix has a pinning test
(`packages/engine/test/r2085-signed-reads.test.js`).

Corpora: BG2:EE install under `_blobs_/` (2,867 ITM, 4,735 CRE, 1,648 SPL, 423 ARE, 611 2DA referenced
below only where a law is reachable).

## The report: AC is not reversed — the text is the game's own

| id        | severity | subsystem · port location                   | oracle cite                             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | status |
| --------- | -------- | ------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-DESC-1 | none     | items · `GUIScripts/InventoryCommon.js:917` | `GUIScripts/InventoryCommon.py:244–275` | **Disproven.** The item window's STATISTICS block is not computed: `getItemDescription` returns `svc.getString(item.getItemDesc(identified))`, the ITM's stored `ItemDescIdentified` strref. BG2:EE's own `dialog.tlk` carries `LEAT01`/`VISLEAT1` = "Armor Class: 8 (10 vs. piercing and missile) … Weight: 15" and `CHAN03` = "Armor Class: 3 (1 vs. slashing, 5 vs. crushing) … Weight: 10" — byte-identical to the screenshots. AD&D armor class is **descending**: 3 is better than 8, so the two items are in the correct order. | closed |

The unit is effect-driven, not header-driven, and the port reproduces both: `LEAT01` equips
`opcode 0 p2=16 p1=8` (natural) plus `p1=-2` for piercing and missile (`p2=4`, `p2=2`); `CHAN03` equips
`p2=16 p1=3` plus `p1=2` for slashing (`p2=8`) and `p1=-2` for crushing (`p2=1`). Run through the
ported handler chain on the real data with `ReverseToHit` on (BG2:EE's vendored `gemrb.ini:1305` =
`unhardcoded/bg2ee/gemrb.ini:146`), the totals are plate **3**, chain **5**, leather **8**, Ring of
Protection +1 **9**, Shield **4** (**2** vs missile), and a re-equip refresh is idempotent — i.e. the
descending-AD&D numbers. With the flag off the same data would give the ring **11** and plate
slashing **6**; that path is not taken for BG2:EE. `CombatInfo::HandleFxBonus`, the `type == 16`
natural-AC arm, `HandleBonus`'s `BASE_SUB`/`STAT_SUB` inversion, the to-hit test
(`Actor.js:1299` ↔ `Actor.cpp:7573`, same direction and the same strict `>`) and every AC label
(`displayAC`, GUIINV/GUIREC/LevelUp) are faithful. Nothing to fix; do not re-audit.

## Findings

| id     | severity | subsystem · port location                                                                                                   | oracle cite                                                                      | finding                                                                                                                                                                                                                                                                                                                                                                                                | status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SIGN-1 | P4       | resources · `plugins/AREImporter/AREFormat.js:398` (info point bbox)                                                        | `plugins/AREImporter/AREImporter.cpp:575` → `core/Streams/DataStream.cpp:99–108` | `str->ReadRegion(bbox, true)` is `ReadPoint` (two **signed** words) + `ReadSize` (two **unsigned** words). The origin was read signed (right), the second corner signed too (wrong): a stored `0xFFFF` became −1 instead of 65535, so `w = max - origin` went negative and the `bbox.w <= 0` fallback (`AREImporter.cpp:626–632`) swapped a 16×12 box for the authored trigger. Fixed to `readWord()`. | fixed r2085                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SIGN-2 | P4       | resources · `plugins/AREImporter/AREFormat.js:505` (container bbox)                                                         | `plugins/AREImporter/AREImporter.cpp:736` → `DataStream.cpp:99–108`              | Same field, same defect, on the container (a ground pile's click box). Fixed to `readWord()`.                                                                                                                                                                                                                                                                                                          | fixed r2085                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SIGN-3 | P4       | resources · `plugins/AREImporter/AREFormat.js:583–588` (door bboxes)                                                        | `plugins/AREImporter/AREImporter.cpp:851–852` → `DataStream.cpp:99–108`          | Same field on `Door::OpenBBox`/`ClosedBBox`, four words. The `w -= x` / `h -= y` fold is signed in C++ (`Region::w` is an `int`) and stays signed; only the read type changed.                                                                                                                                                                                                                         | fixed r2085                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SIGN-4 | P4       | resources · `plugins/PROImporter/PROImporter.js:247–248` (`tileCoord`)                                                      | `plugins/PROImporter/PROImporter.cpp:132` → `DataStream.cpp:76–82`               | The opposite direction: `str->ReadPoint(e->tileCoord)` is two **signed** words, the port read `u16`. A `.pro` authoring `0xFFFF` (−1) became 65535, which changes the fragment grid (`Projectile.cpp:1469–1481` steps by `tileCoord` and scatters by `±/2`). Fixed with `(u16(off) << 16) >> 16`, the idiom this file already uses for the other signed words.                                         | fixed r2085                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SIGN-5 | P3       | engine · `core/Scriptable/Actor.js:1588, 6898`, `plugins/FXOpcodes/handlers.js:5670`, `plugins/GUIScript/GUIScript.js:2031` | `Actor.cpp:8165, 6168`, `FXOpcodes.cpp:1654`, `GUIScript.cpp:10447`              | A **downed** actor's hit points are stored as a negative JS number (`pcf_hitpoint` writes `hp                                                                                                                                                                                                                                                                                                          | 0`into`BaseStats[IE_HITPOINTS]`/`Modified[IE_HITPOINTS]`), where C++ stores an `ieDword` (`0xFFFFFFF6`) because `SetBaseHP(Actor*, ieDword)`. Four call sites then compared/added that value as a signed number, so a dead member diverged: (a) `Actor::Heal`— C++'s`stat_t newHp = BaseStats + hp`wraps,`std::min`picks the maximum, so healing a corpse restores it to full; the port kept it at −5; (b)`GetHpAdjustment`'s "don't kill them" guard — C++'s unsigned `<= 0`is only reachable at exactly 0, so every downed member took the 1hp/level branch and gained max HP on any effect refresh; (c)`MaximumHpModifier`refused to apply to a downed member; (d)`GemRB.LeaveParty`skipped`Stop()` + the farewell dialogue when dismissing a dead companion. Each site now folds the stored value to unsigned (`>>> 0`), reproducing C++'s conversion; living actors are unchanged. | fixed r2085 |

The remaining `>>> 0`-style comparisons in the HP paths were audited and are already faithful
(`Actor.js:4409, 4420, 4422, 4511`, `Rest.js:39`, `ScriptLinks.js:393–395`), because the value is
folded at the point of use exactly as C++ converts.

Known deviation, recorded rather than silently normalized: stats live in a plain JS array, not an
`ieUint32Array`, so a value written below zero stays negative until a consumer folds it. Making the
storage itself unsigned (one law, no per-site folds) would force an oracle check of ~45 HP readers —
a scoped slice of its own, not a same-round fix. The four sites above are the only ones where the
difference was observable.

## Verified clean (do not re-audit)

- **Importers, whole-corpus.** Every numeric read of ITM, SPL, CRE (v1.0 fake-v1.1 block: signed HP,
  four signed AC words, signed THAC0/attacks/saves/resists/luck), STO, ARE (all 25 `ReadPoint` sites,
  area animations, header, spawns, ambients, notes, variables, traps), PRO, EFF v1/v2.0 (including
  `InventorySlot` as `ieDwordSigned`), GAM (`Happiness` `ieWordSigned`), BAM (`ReadSize` vs
  `ReadPoint`), CHU, WED, MOS, BMP, PVRZ, TIS, WMP, PLT, SAV — matches the oracle's typed read in
  width **and** signedness, apart from the four rows above.
- **Stat arithmetic.** `ClampStat`, `SetBase`/`SetBaseNoPCF` diff wrap, `NewStat`/`NewBase` percent and
  multiplicative arms, `pcf_stat`, `pcf_hitpoint`'s clamps and hurt cry, `GetAbilityBonus`, `GetSkill`
  int64 widening, `LuckyRoll`, `STAT_*`/`BASE_*` macros, `DecreaseParam1/3OfEffect`,
  `Effect::Persistent`, `fx_cure_*`/`uncanny_dodge`/`familiar_constitution_loss`/`leveldrain`, and the
  whole damage/damage-resistance/saving-throw pipeline (`Actor.js:4049–4097, 4409–4530, 6777–6805`,
  `EffectQueue.js:1803–1820`).
- **AC pipeline** (see AC-DESC-1): opcode 0 all three arms, `HandleBonus`, `ArmorClass` class,
  `ResetStats` ordering, `GetDefense`, `GetToHit`, `GetCreatureStat`/`GetPlayerStat` (`> 0x80000000` →
  int32, identical), every AC label, `game_flags` order and the vendored `gemrb.ini` / `effects.ids`.
- **Display.** `TypeSetStats` `'p'` rows, `Progressbar::DrawSelf`, `Slider` positions,
  `GameControl::TooltipText` (C++ narrows on purpose, port matches).

## Reproduce

```sh
node --max-old-space-size=1024 --test packages/engine/test/r2085-signed-reads.test.js
# SIGN-1…SIGN-4 patch a stored 0xFFFF corner / tile size into the demo AR0100 (and a synthetic .pro)
# and assert the unsigned / signed law; SIGN-5a…d exercise heal(), getHpAdjustment(),
# MaximumHpModifier and GemRB.LeaveParty on a member stored at -10 HP.
```

The AC evidence was produced with throwaway probes under `grb-tmp/` (real `LEAT01`/`CHAN03`/`PLAT01`
opcode dumps and the `dialog.tlk` descriptions quoted above); they are gitignored and reproducible
from the tables in this document.
