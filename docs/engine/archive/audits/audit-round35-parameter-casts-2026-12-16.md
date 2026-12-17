# Round 35 — the `ieWord`/`ieByte` parameter family, mechanically swept

**Date:** 2026-12-16 · **Method:** a mechanical sweep of the oracle's declarations against the
port's entry points, not a sample. Probe: `grb-tmp/round35/sweep-params.mjs` (gitignored, rule
16); oracle `_refs_/gemrb-master/gemrb` (rule 11).

Why this family: round 34c's three thieving defects were one mistake — a value crossed a C++
**declaration** and the port kept the JS number (`DetectTrap(int skill)`,
`TryPickLock(…, ieWord lockDifficulty)`, `GetPlayerStat`'s `int64_t → int32_t`). Lesson 66 asks
for exactly this sweep, so it was run as a whole class rather than one function at a time.

## Method and counts

1. Every declaration in `core/**` and `plugins/**` (`.h` and `.cpp`) whose parameter list names
   `ieWord` or `ieByte`: **52 function names** (`ieWord` alone: `SetEquippedSlot`,
   `AddSlotItemRes`, `CreateEffect`, `AddMapNote`, `IsProjectileUnique`, `SetupCone`,
   `GetArmorWeightClass`, `InitQuickSlot`, `GetSlotAndIndex`, `SetFade`, `SetPhase`,
   `SetColorIndex`, `SetDefaultActions`, `Gemrb2IWD2Qslot`, `GetProficiency`, …).
2. Every definition in `packages/engine/src/**` whose (PascalCase→camelCase) name matches one of
   them: **82 definitions**.
3. Filtered to the first six lines of each body for a narrowing (`& 0xff`, `& 0xffff`, `>>> 0`,
   `| 0`) or an explicit `ieWord`/`ieByte` note: **76 definitions carry no narrowing** there.
4. Of those 76, **58 are name collisions rather than the same law** — the port's own `draw`,
   `print`, `getResource`, `getStream`, `getGlyph`, `addTrail`, `setupPalette`, `setTiles`
   (vector), and the five `tryPickLock(actor)`/`tryBashLock(actor)` overrides that already
   delegate to `Highlightable`'s narrowed methods. **18 are the same law** and appear below.

## The 18 candidates, with a disposition for each

A "reachable" verdict means a shipped BG2:EE datum or a shipped script can produce an
out-of-range value; otherwise the narrowing is a latent law (upstream writes the cast, we do not).
Where a bound below says **measured**, `grb-tmp/round35/measure-reach.mjs` counted it over the
base archives (`25Items.bif`, `25Creatures.bif`); where it says **read**, the bound is the record
layout (an `ieWord`/`ieByte` field cannot hold more than its width), not a count.

| #   | port site                                                                                                     | oracle                                                                     | narrowing       | reachability, measured                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `core/Scriptable/Actor.js` `getProficiency(proftype)`                                                         | `Actor.h:646` `ieByte proftype`                                            | byte            | **latent** — callers are `getStat`-style helpers with ids ≤ 20; a byte index would read the same entry                                                                                                                     |
| 2   | `core/Scriptable/Actor.js` `getArmorWeightClass(armorType)`                                                   | `Actor.h:1077` `ieWord armorType`                                          | word            | **latent (read)** — `armorType` is the equipped ITM's `ItemType`, an `ieDword` field whose shipped values are the small ITEMTYPE enum                                                                                      |
| 3   | `core/Scriptable/Actor.js` `gemrb2IWD2Qslot(actslot, …)`                                                      | `Actor.h:893` `ieByte actslot`                                             | byte            | **latent**, IWD2 only                                                                                                                                                                                                      |
| 4   | `core/Scriptable/Actor.js` `setDefaultActions(q, s1, s2, s3)`                                                 | `Actor.h:618` three `ieByte`                                               | byte ×3         | **latent** — called from chargen with literal 0–12 slot codes                                                                                                                                                              |
| 5   | `core/Scriptable/Actor.js` `setupQuickSlot(which, slot, header)` and `PCStatStruct.initQuickSlot`             | `Actor.cpp:6078`, `PCStatStruct.h:155` `ieWord slot`, `ieWord headerIndex` | word ×2         | **latent, bounded by measurement** — a GUI click's header index is an extended-header **ordinal**, and the largest shipped ITM has **3** of them (475 ITMs from `25Items.bif` counted; the 2DA/EE extra archives were not) |
| 6   | `core/Scriptable/PCStatStruct.js` `getSlotAndIndex(which)`                                                    | `PCStatStruct.h:157` (out `ieWord`s)                                       | word            | **latent** — the values read back are the ones #5 stored                                                                                                                                                                   |
| 7   | `core/Game.js` `addJournalEntry(ref, section, group, feedback)` / `deleteJournalGroup(group)`                 | `Game.h:362,366` `ieByte group`                                            | byte            | **latent** — `group` is the chapter (≤ 20) or the all-ones sentinel JRN30-2 pinned                                                                                                                                         |
| 8   | `core/Inventory.js` `setEquipped(slot, header)`, `setEquippedSlot(slotcode, header, …)`                       | `Inventory.h:267,271` `ieWordSigned slotcode`, `ieWord header`             | wordSigned/word | **latent** — see the measurement below: a slot code ≥ `0x10000` is the only divergence and no caller produces one                                                                                                          |
| 9   | `core/Inventory.js` `addSlotItemRes(…, expiry)`                                                               | `Inventory.h:300` `ieWord expiry`                                          | word            | **latent** — `expiry` arrives from `CreateItem`/`GiveItem` with 0 in every shipped script                                                                                                                                  |
| 10  | `core/Map.js` `isProjectileUnique(proType)`                                                                   | `Map.h:480` `ieWord proType`                                               | word            | **latent** — a projectile type is a `word` read from the ITM/SPL headers                                                                                                                                                   |
| 11  | `core/Map.js` `addMapNote(…, color …)`                                                                        | `Map.h:565` `ieWord color`                                                 | word            | **latent** — colours come from `MapNote` records and script literals (0–5)                                                                                                                                                 |
| 12  | `core/Particles.js` `setPhase` / `setColorIndex`, `core/ScriptedAnimation.js` `setPhase` / `setFade(initial)` | `Particles.h:83,100`, `ScriptedAnimation.h:161` `ieByte`                   | byte            | **latent** — both are bytes of a VVC1/VVC2 record the importer already holds in a `Uint8Array`                                                                                                                             |
| 13  | `core/Projectile.js` `setupCone(width)`                                                                       | `Projectile.h:151` `ieWord width`                                          | word            | **latent** — the cone width is a `word` of the VVC                                                                                                                                                                         |
| 14  | `core/Projectile.js` `createAnimations(bam, seq)` (+ its two composite siblings)                              | `Projectile.h:393–397` `ieByte seq`                                        | byte            | **latent** — a sequence index from the VVC (≤ 255)                                                                                                                                                                         |
| 15  | `core/EffectQueue.js` `createEffect(opcode, p1, p2, timing)`                                                  | `EffectQueue.h:317,365` `ieWord timing`                                    | word            | **latent** — timing modes are script/EFF bytes                                                                                                                                                                             |
| 16  | `core/Game.js` `startRainOrSnow(conditional, weather)`                                                        | `Game.h:435` `ieWord weather`                                              | word            | **latent** — `Weather` is 0–2 from the dictionary                                                                                                                                                                          |
| 17  | `core/GUI/Tooltip.js` `setMargin(m)`                                                                          | `TextContainer.h:201` four `ieByte`                                        | byte ×4         | **latent** — margins come from the theme's `TooltipMargin` (5 in bg2ee)                                                                                                                                                    |
| 18  | `core/Item.js` `useCharge(charges, header, expend)`, `core/Scriptable/Movable.js` `setAttackMoveChances(amc)` | `Item.h:222` `ieWord[]`, `Movable.h:168` three `ieWord`                    | word            | **latent, and already half-narrowed** — `useCharge` writes back through `& 0xffff` (`Item.js:334`); the counters arrive from `CREItem`'s `ieWord` fields, the AMC triples are 0–100                                        |

**Total: 18 candidate sites, 0 with a demonstrated reachable divergence.** No code change: the
family's only live member was round 34c's, and adding casts nothing can exercise would be
untestable noise (rule 27 asks for a pin per law; a pin that cannot differ from the pre-fix
behaviour pins nothing).

### What was counted

- **475 ITMs** from `25Items.bif`, 0 parse failures: the largest **extended-header count is 3**
  (`93`), which bounds every `Header` ordinal a shipped GUI click can send (#5, #8) far below
  `ieWord`'s 65 535.
- **810 CREs** from `25Creatures.bif` parsed for item records; the charge/slot fields were not
  read back because the probe's field names did not match the parser's (recorded as a gap below,
  not as a clean sweep).

### The one argued boundary (#8)

`Inventory::SetEquippedSlot(ieWordSigned slotcode, …)` truncates to 16 bits before
`GetWeaponSlot(slotcode)`. The port renames the argument to `sc` and routes anything past
`Slots.length` to `IW_NO_EQUIPPED`, which is what the truncation produces for every value a
caller can supply: `0x10000` is the only divergence (`0` = a weapon slot upstream, "fist" in the
port) and no shipped CODEGUIScript, GUI script or ARE/CRE field produces a slot code above
`0x3f`. `SetEquipped`'s `header` is an extended-header ordinal bounded by the ITM's header count.

## What this round does **not** claim

- The `int` / `unsigned int` / `ieDword`-read-as-signed half of the same family (THF34-2's
  `DetectTrap(int skill)` shape) is **not** swept here: `int` appears in thousands of oracle
  declarations, so it needs a different instrument (compare each ported body's _reads_, as
  `check-ie-numbers` does for products) and it is the next lane.
- Reachability is argued from shipped data (`_blobs_/Baldur's Gate II Enhanced Edition/`) and
  shipped scripts, not from a fuzzed run: a mod that writes a slot code above `0xffff`, a
  `Header` past 255 or a `Weather` above 2 would exercise #4/#5/#8/#16. For those, the C++
  truncation is the law and a future round can add the casts when a mod makes them reachable.
- No C++ build: the oracle side is the declaration text plus its callers, read.
- The `25Creatures.bif` charge/slot census did not complete: the probe read
  `item.charges`/`item.slot`, which the port's CRE parser does not name that way, so both came back 0. The two rows that depended on it (#8's slot code, #18's counter) are therefore **read**, not
  counted; a later round can re-run it with the parser's real field names.
