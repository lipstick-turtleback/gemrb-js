# Inventory equip/slot slice — read report (2026-12-06, r1769)

Plan item: [remaining-parts-plan.md](../../remaining-parts-plan.md) §4 item 1.9 (was 1.1 before the r1767
depth re-sort), the equip/weapon/slot cluster. Method: [parity-recheck-plan.md](../../parity-recheck-plan.md)
— read the upstream body, its declaration and its callers, then compare the port branch by branch.

Entry point: the depth census (`npm run port:depth core/Inventory.cpp`, r1767) flagged this cluster:
`hasItemInSlot` SHALLOW, `findCandidateSlot`/`getShieldSlot`/`getEquipExclusion`/`set*Slot` UNCITED,
`getWeaponSlot` STUB. Inventory measures **64.5 %** depth (2,237 upstream LOC).

Scope of this report: the slot accessors (`Inventory.cpp:46–49`, `1178–1293`), the slot queries
(`:233–251`, `1604–1636`), the equip-exclusion accessor (`:1896–1909`), and the weapon-slot pair
(`:1245–1261`, `:1250–1255`). The heavier equip path (`EquipItem`, `SetEquippedSlot`,
`WhyCantEquip`, `CacheWeaponInfo`, `Add/RemoveSlotEffects`, `UpdateWeaponAnimation`) was read in
r1588/r1589/r1607 and is not re-litigated here; the census flags none of it.

## 1. Verified faithful (no change)

| Upstream                          | Port               | Law checked                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HasItemInSlot` `:233–246`        | `Inventory.js:536` | bounds → null slot → empty resref means "any" → case-folded ResRef compare. The JS compares with `toLowerCase()` instead of the shared `resRefEquals`; for 8-char ResRefs that is the same law. The `SHALLOW` flag is a LOC artifact (the C++ spells the last branch as `if/return false`), **not** a gap. |
| `IsSlotEmpty` `:248–251`          | `:544`             | `!HasItemInSlot("", slot)` verbatim.                                                                                                                                                                                                                                                                       |
| `GetShieldSlot` `:1279–1293`      | `:1079`            | IWD2 ladder (`IW_NO_EQUIPPED` → `SLOT_MELEE+1`, 0–3 → `Equipped*2+SLOT_MELEE+1`, else −1) and the non-IWD2 `SLOT_LEFT`; the upstream "hack to prevent invalid shots" comment is preserved in spirit.                                                                                                       |
| `FindCandidateSlot` `:1604–1636`  | `:1050`            | `first_slot` bound, slot-type mask test, empty slot wins, empty resref skips stacks, `STACKED` requirement, resref equality, `Usages[0] < MaxStackAmount` (cached stack value, as upstream says).                                                                                                          |
| `GetEquipExclusion` `:1896–1909`  | `:1204`            | `index < 0` and missing item both return `ItemExcl`; otherwise `ItemExcl & ~itm->ItemExcl`. **Deviation (recorded):** upstream frees the item (`gamedata->FreeItem`) because C++ refcounts; the port holds plain objects, and `freeItem` is the documented no-op seam (`Inventory.js` `svc()`).            |
| `GetWeaponQuickSlot` `:1250–1255` | `:375`             | `weaponslot - SLOT_MELEE`, IWD2 fold `slot/2` in 0–7. The port uses `Math.trunc(slot / 2)`, which is C++ `int /= 2` truncation toward zero for negative inputs too (lesson 28/38 family).                                                                                                                  |
| `Set*Slot` setters `:1178–1228`   | `:325–345`         | First-set-wins on the weapon/ranged/quick/inventory/armor slots, unconditional on shield — matches the r1128 finding that `Inventory::Init` never resets them.                                                                                                                                             |

## 2. Findings

| #   | Severity               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status                                             |
| --- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| I-1 | low (record)           | `Inventory::GetRangedSlot()` is **declared** at `Inventory.h:349` and defined nowhere upstream (same class of dead declaration as `Actor.h`'s `Response`/`SetupColors`, already recorded). The port's `getRangedSlot()` therefore returns a port-added accessor over `SLOT_RANGED`; the cite now says so.                                                                                                                                                                              | recorded (r1769)                                   |
| I-2 | low (docs)             | `findCandidateSlot`'s docblock cited `Inventory.cpp ~1900`; the body is `:1604–1636`. `getShieldSlot` cited `:1278` where the definition starts at `:1279`. Both corrected; ten slot accessors gained their exact span (they had none, which is what `UNCITED` reported).                                                                                                                                                                                                              | fixed (r1769)                                      |
| I-3 | none (census artifact) | The census's `STUB` on `getWeaponSlot` came from pairing the C++ **overload** `GetWeaponSlot(int quickslot)` (`:1257–1261`) with the JS zero-arg twin `getWeaponSlot()` (`:357`); the law of the one-argument form lives in `getWeaponSlotFromQuick` (`:380`). No engine gap. The census now emits `OVERLOAD` when a name-only pairing crosses arities and leaves the size flags alone; a cite-linked match (which proves identity) is exempt. Pinned in `scripts/port-depth.test.js`. | disproven as an engine finding; tool fixed (r1769) |

## 3. Left open on purpose

- The `equipItem` path is not re-read here (r1588 pinned it; the census flags none of it).
- `dump` (`Inventory.cpp:1734–1752`) stays `SHALLOW`: upstream's debug print is 13 LOC of `print()`
  calls; the port logs the same fields through `Log` in 11 lines with 2 branch points. Clearing the
  flag would mean padding a debug dump, which the plan's §14 explicitly forbids.
- `Init` (`:74–87`) stays `SHALLOW`: 4 JS lines vs 11 because the slot statics are module constants
  now (r1128), not assignments; the census cannot see that.

## 4. Pins

Existing: `inventory.test.js` (hasItemInSlot/isSlotEmpty/countItems/findItem), `quickslot.test.js`
(the weapon-slot pair), `inventory-slot-layout.test.js` (static slot layout in a fresh process),
`r1588-inventory-equipitem.test.js`, `r1589-inventory-sloteffects-weaponanim.test.js`,
`r1607-leftdialog-tryequipall.test.js`.

Added in this round: `scripts/port-depth.test.js` — the `OVERLOAD` pairing rule and `countParams`
(the tool behavior this slice relied on), so a future threshold or pairing change cannot silently
turn an overload into a `STUB`.
