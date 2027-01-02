# Weapon enchantment, item flags, and Protection:Weapons (op 120)

[Executable tests](../../test/combat/weapon-immunity.test.js) · [Which table binds 0x78](../../test/combat/weapon-immunity.ids.test.js)

Oracle: `core/Inventory.cpp`, `core/Interface.cpp` (SanitizeItem),
`core/EffectQueue.cpp` (WeaponImmunity), `core/Scriptable/Actor.cpp`
(ModifyWeaponDamage / AdjustEnchantment), `plugins/FXOpcodes/FXOpcodes.cpp`
(fx_immune_to_weapon). Engine pins: `batch276-effectqueue-immunity.test.js` (the `WeaponImmunity` gate) and `r1565-actor-modifyweapondamage.test.js` (the damage path). The first port (round 252) lived in the retired sim.
`AdjustEnchantment` was verified and pinned where it belongs: the engine test
`actor-verify.test.js` ("adjustEnchantment: creature-type override respects IDS,
item type and hand filters"), against `Actor.cpp:9626–9689` and the port's
`adjustEnchantment` (`Actor.js:1351`), called from `Actor.js:8537`.

## The weapon enchantment + item-flags model (op 120 prerequisite)

- **Enchantment** — ITM general header `0x60` dword (`ITMImporter.cpp:182`), parsed
  by `plugins/ITMImporter/ITMImporter.js` into `Item.Enchantment` (was skipped
  before round 252).
  `wi.enchantment = item->Enchantment` (`Inventory.cpp:1520`; a launcher and its ammo take the max, `:1508`, ported in `Inventory.js`).
- **Item flags** — `wi.itemflags = weapon->Flags` (`Inventory.cpp:1458`), the
  CREItem inventory flags. They are the ITM general flags (`0x18`) **shifted <<8**
  into the `IE_INV_ITEM_*` space (`Interface.cpp:3335`, BG2 no-MAGICBIT branch:
  `item->Flags |= itm->Flags << 8`). So the bit values differ from the ITM
  `IE_ITEM_*` space by a factor of 256:

  | meaning    | ITM `IE_ITEM_*` (Item.h) | inventory `IE_INV_ITEM_*` (Inventory.h) |
  | ---------- | ------------------------ | --------------------------------------- |
  | two-handed | 0x02                     | 0x200                                   |
  | cursed     | 0x10                     | 0x1000                                  |
  | magical    | 0x40                     | 0x4000                                  |
  | silver     | 0x100                    | 0x10000                                 |
  | cold-iron  | 0x200                    | 0x20000                                 |

  The engine applies the same shift when it sanitizes a slot
  (`packages/engine/src/core/Inventory.js:167–170`) and reads it back as
  `wi.itemflags = weapon.Flags` (`Inventory.js:1512`).

## Effective enchantment — `Actor.cpp:9626–9689`

`ModifyWeaponDamage` first calls `AdjustEnchantment` (`:9694`) and passes its
result to `WeaponImmunity` (`:9695`). The adjustment is ordered:

1. Start with `wi.enchantment`.
2. The first live `EnchantmentVsCreatureType` effect overrides it with
   `IsVariable` when `match_ids(target, Parameter2, Parameter1)` matches, the
   optional `Parameter4` item-type filter is empty or equal to `wi.item.ItemType`,
   and `Parameter3` selects the current weapon/hand through `WeaponSlotMatchesHand`.
3. The first live `EnchantmentBonus` effect adds `Parameter1` when its optional
   item-type filter and `IsVariable` hand selector match. `Parameter2` selects one
   of the twelve cases: original enchantment threshold, magical/non-magical,
   silver/non-silver, neither magical nor silver, two-handed/not, cursed/not, or
   cold-iron/not. Case 0 compares the **original** `wi.enchantment`, not an override
   from step 2. Unknown selectors do not match.
4. The return is an unsigned 32-bit `ieDword`, so addition wraps modulo `2^32`
   (`includes/ie_types.h:30`).

`actor-verify.test.js` pins every selector, both positive and negative flag cases,
the IDS/item/hand gates, override-then-bonus ordering, the original-enchantment
threshold, unsigned wraparound, and the exact value received by `WeaponImmunity`.

## op 120 Protection:Weapons — `FXOpcodes.cpp:3937`

**Which table binds `0x78`?** None of the code: GemRB resolves the effect _by
name_ (`static EffectRef fx_weapon_immunity_ref = { "Protection:Weapons", -1 }`,
`EffectQueue.cpp:178`) and `Globals::Init` fills the number from the profile's
`unhardcoded/<game>/effects.ids`. All eight shipped tables bind it to `0x78` —
120 — including IWD2's (`iwd2/effects.ids:126`) and PST's. The neighbouring
numbers are not aliases: `0xbd` is `CastingSpeedModifier` in the BG/IWD family
(`bg2ee/effects.ids:191`) but `PlayBAM3` in PST, and `0xc0` is `FindFamiliar`
(`:194`) in the BG family, absent from IWD2's table and `TransferHP` in PST.
That is why the port registers the handler by name and leaves `opcode: -1` for
Init to fill — [the table test](../../test/combat/weapon-immunity.ids.test.js)
pins all eight files and that unbound descriptor.

`fx_immune_to_weapon` (EFFECT_NO_ACTOR | EFFECT_REINIT_ON_LOAD): on **FirstApply**
decode `Parameter2` into `(level, mask, value)` and store them back as
`Parameter1 / Parameter3 / Parameter4`; `FX_APPLIED` (record stays live). The port
carries `fx.FirstApply` on the record, exactly like the C++. Modes (fallthrough
pairs collapsed; 12 and 13 are a GemRB extension, `FXOpcodes.cpp:3936`):

| Parameter2 | level      | mask           | value         | blocks                    |
| ---------- | ---------- | -------------- | ------------- | ------------------------- |
| 0          | Parameter1 | 0              | 0             | enchantment ≤ Parameter1  |
| 1 / 2      | -1         | MAGICAL        | MAGICAL / 0   | magical / non-magical     |
| 3 / 4      | -1         | SILVER         | SILVER / 0    | silver / non-silver       |
| 5          | 0          | SILVER         | SILVER        | enchantment-0 silver      |
| 6 / 7      | -1         | TWOHANDED      | TWOHANDED / 0 | two-handed / not          |
| 8 / 9      | -1         | CURSED         | CURSED / 0    | cursed / non-cursed       |
| 10 / 11    | -1         | COLDIRON       | COLDIRON / 0  | cold-iron / non           |
| 12 / 13    | -1         | Parameter1 / 0 | Parameter1    | custom mask+value / value |

The decode stores `level` back as `(ieDword) level` (`FXOpcodes.cpp:3992`), so
every mode that leaves the `int level = -1` initialiser alone (`:3941`) writes
**4294967295** into `Parameter1`, not a signed −1. The port keeps the JS `-1`
there; the only reader is the block's `(int) fx.Parameter1`
(`EffectQueue.cpp:1997`), which the port mirrors with `| 0`, so both see −1.
The difference would only surface in code that serialises or compares a live
op-120 record's raw field — recorded here, not changed.

## The block — `EffectQueue::WeaponImmunity` (`EffectQueue.cpp:1991`)

The scan is the **three-argument** overload — it takes the resolved opcode first
(`EffectQueue.h:381`); `ModifyWeaponDamage` calls the two-argument wrapper
(`EffectQueue.cpp:2014–2020`), which passes `fx_weapon_immunity_ref.opcode` and
so fixes the scan to the profile's `Protection:Weapons` number.

For each live op-120 record: `magic=Parameter1`, `mask=Parameter3`,
`value=Parameter4`. The weapon is blocked when the enchantment passes the threshold
(`magic==0` blocks only enchantment 0; `magic>0` blocks `enchantment<=magic`;
`magic==-1` blocks any) **AND** `(itemflags & mask)==value`. Ported as `EffectQueue.weaponImmunity` (`core/EffectQueue.js`).

Wired into the melee damage path: `ModifyWeaponDamage` (`Actor.cpp:9695`) calls
`WeaponImmunity(adjustedEnchantment, wi.itemflags)`; when true it sets `damage=0`,
clears `critical`, and returns early — a party member also shows
"WeaponIneffective" and autopauses UNUSABLE (`Actor.cpp:9745–9753`).
The engine's `Actor.modifyWeaponDamage` (`core/Scriptable/Actor.js`) does the same: it adjusts the enchantment, asks `fxqueue.weaponImmunity`, and on a block zeroes the damage and, for party members, shows `WeaponIneffective` (string or verbal constant).

**Port addition (ENGINELINES-1).** Upstream's strings.2da has no text for it in BG2 and the Enhanced Editions, so a hero whose voices lack the
line said nothing. The Enhanced Editions list what their program says in `ENGINEST.2DA`: `STRREF_FEEDBACK_IMMUNE_TO_WEAPON` is 11025, "Weapon Ineffective." The port
takes the lines that upstream leaves out from there (also those of a set snare), writes them as it writes "Critical Miss", and the hero says the line too.

## Deviations

None known: the launcher/ammo enchantment max and the `WeaponIneffective` feedback, once listed here as unported, are both in the engine.

The chapter test pins the flag space (five literal ITM values and their five
slot-space twins), all fourteen decode modes plus an unknown one as a literal
table, the `FirstApply` guard, and the block law: `magic==0` spares every
enchanted weapon, `magic==-1` guards against all, `magic>0` guards up to its
value, and the mask must match the stored value exactly. A non-live record
guards nothing and the scan mutates nothing. The
[table test](../../test/combat/weapon-immunity.ids.test.js) adds the
per-profile number: `Protection:Weapons` is `0x78` in every shipped
`effects.ids`, and the two ids a neighbouring review asked about (`0xbd`,
`0xc0`) belong to other effects in every profile.
