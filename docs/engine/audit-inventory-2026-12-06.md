# Audit — `Inventory.cpp` (plan §4 item 1.9)

Round r1779, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/Inventory.cpp` (2,237 LOC).
Port: `packages/engine/src/core/Inventory.js`. Tool: `scripts/port-depth.mjs`.

The equip/slot cluster was read in r1769 ([`audit-inventory-equip-2026-12-06.md`](audit-inventory-equip-2026-12-06.md));
this round closes the file: the remaining census flags, the named laws the plan asks for, and a
measurement defect the `dump` row exposed.

## Verdict

**Item 1.9 is done.** 91 upstream functions, 0 unresolved, 0 folded, **64.5 → 64.8 %** depth
(the move is a masking fix, §2 — no port code changed behavior). 16 census flags → **4**, and
every one of the four is a recorded artifact, not a gap.

## §1 The flags, read

| row                                            | span                            | up       | js        | read result                                                                                                                                                                                        |
| ---------------------------------------------- | ------------------------------- | -------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidSlot`                                  | 46–49                           | 1/0      | 1/0       | faithful; doc range started at 45 (blank line) → corrected                                                                                                                                         |
| `RemoveSlotEffects`                            | 206–215                         | 6/2      | 4/5       | faithful; doc range was `203–212`, off by three → corrected                                                                                                                                        |
| `SetInventoryType`                             | 217–220                         | 1/0      | 1/0       | faithful setter, no doc cite → added                                                                                                                                                               |
| `SetHeadSlot` / `SetFistSlot` / `SetMagicSlot` | 1166–1169, 1170–1173, 1174–1177 | 1/0 each | 1/0 each  | faithful static setters, no doc cite → added                                                                                                                                                       |
| `GetWeaponQuickSlot`                           | 1250–1255                       | 3/3      | 3/3       | faithful (IWD2 fold `slot/2` via `Math.trunc`), no doc cite → added                                                                                                                                |
| `GetEquipped` / `GetEquippedHeader`            | 1376–1379, 1381–1384            | 1/0 each | 1/0 each  | faithful accessors, no doc cite → added                                                                                                                                                            |
| `SetEquipped`                                  | 1399–1404                       | 2/0      | 2/0       | faithful; the doc now records that `CacheAllWeaponInfo` runs at the callers                                                                                                                        |
| `GetWeaponSlot`                                | 1257–1261                       | 2/3      | 1/0       | `OVERLOAD`, documented in r1769: the one-argument law is `getWeaponSlotFromQuick`                                                                                                                  |
| `GetEquipExclusion`                            | 1896–1909                       | 11/2     | 4/2       | faithful; the doc now records why there is no `FreeItem` (the port's `#getItemPointer` reads the slot's own struct and caches nothing) — the same deviation r1769 recorded, now stated at the body |
| `Init`                                         | 74–87                           | 11/0     | 4/0       | **artifact**: the port's slot statics are module constants (r1128) and the resets are chained assignments (`SLOT_MAGIC = SLOT_FIST = … = -1`); the set of variables reset is identical             |
| `HasItemInSlot`                                | 233–246                         | 11/4     | 4/4       | **artifact**: branch count is equal (bounds / null slot / empty resref / equal resref), the C++ merely spells the last step as `if/return false`                                                   |
| `dump`                                         | 1734–1752                       | 13/4     | 4/2 → 6/4 | **artifact, now fixed at the tool** (§2): the port logs the same fields, but its `&&` lived inside a `${ … }` interpolation the masker blanked                                                     |

## §2 D-5 — a template expression is code, not literal text

`maskSource(src, "js")` blanked the _whole_ template literal, `${ … }` expressions included.
Every branch, call and nested literal inside an interpolation was therefore invisible to the
census, which under-counted branch depth for every template-heavy body — `dump`'s
`itm.Usages[0] && itm.MaxStackAmount` was one of them. The masker now blanks only the literal
chunks: it keeps the expression as code (recursing into nested templates, strings and comments
inside the expression), and blanks the `${` / matching `}` delimiters so the brace count stays
balanced.

Depth moves (all upward, none down): `Inventory` 64.5 → **64.8**, `Game` 51.9 → **52.4**,
`GameScript` 17.9 → **18.2**, `EffectQueue` 52.7 → **52.8**. The `dump` row's branches now read
6 against upstream's 4 (the port also counts the loop's continue and the two `?:` inside the
`${ … }`), so the row is no longer flagged.

Pin: `scripts/port-depth.test.js` `"a template expression is code, not literal text (D-5)"` —
asserts the interpolation's `&&`/`?:` survive, and that a literal `}`, a string `"}"`, a comment
and a nested template inside the expression do not end it early. Suite 41 → 42.

## §3 The laws the plan names

| law                           | oracle                                                          | port                                                        | verdict                                                                                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| two-handed / shield exclusion | `WhyCantEquip` `:2017–2073`                                     | `whyCantEquip` `Inventory.js:2045–2074`                     | line-for-line: IWD2's `LAST_MELEE + 1` shield adjacency and its parity-bit `NotInOffhand`, the non-IWD2 `SLOT_LEFT` form, the magic-weapon priority, the `CanUseShieldSlot` loop and `IsSlotBlocked` → `OffhandUsed` |
| cursed items                  | `:1081` (unequip gate), `:1767` (weapon switch), `:1807` (drop) | `:1117`, `:1552`, `:1698`                                   | all three sites present with the same guards (`removecurse`, `IE_INV_ITEM.CURSED`, `QuerySlotEffects`)                                                                                                               |
| `SLOT_EFFECT_*`               | `Inventory.h` flags + `Add/RemoveSlotEffects`                   | `IE_INV_SLOT_EFFECT` + `addSlotEffects`/`removeSlotEffects` | covered by r1589's pin (`r1589-inventory-sloteffects-weaponanim.test.js`) and re-read here; `RemoveSlotEffects`'s refresh + `EF_UPDATEANIM` for party members is exact                                               |
| magic-weapon slot law         | `MagicSlotEquipped` `:1295–1300`, `SLOT_MAGIC` setter           | `magicSlotEquipped`, `setMagicSlot`                         | faithful; `WhyCantEquip` gives it priority before the shield loop, as upstream does                                                                                                                                  |

## §4 Ledger

`depthPercent` for `core/Inventory.cpp`: **64.5 → 64.8** (`npm run port:ledger`), together with
`Game`, `GameScript` and `EffectQueue` (§2). Status stays `partial` (the ledger's method census
is unchanged at 716 remaining LOC of header/prose surface).
