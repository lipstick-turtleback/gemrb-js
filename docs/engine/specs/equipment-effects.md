# Spec: equipment effects — the ITM equipping feature block

Ground truth: `core/Inventory.cpp` (EquipItem/RemoveSlotEffects/AddSlotEffects),
`core/Item.cpp` (`GetEffectBlock`), `core/EffectQueue.cpp` (timing law,
`RemoveEquippingEffects`), `plugins/ITMImporter/ITMImporter.cpp` (block
layout), `plugins/FXOpcodes/FXOpcodes.cpp` (op 2, op 98). Ported in
`packages/sim/src/equip-effects.js` + the equip/unequip handlers in
`apps/web/main.js`.

Equipping effects are how an **item sitting in a slot** changes gameplay
stats: armor AC, ring bonuses, regeneration. They are effect records stored
in the ITM itself, stamped with the slot at equip time, kept on the owner's
fx queue (see [`effects.md`](./effects.md)) only while the item is worn, and
reapplied by the per-tick reset pass ([`stat-mods.md`](./stat-mods.md)) so
removal "just falls out" of the recompute.

## 1. Where the block lives in the ITM (V1)

`ITMImporter.cpp:185–188` reads the header fields:

| Offset | Field                  | Meaning                                                     |
| ------ | ---------------------- | ----------------------------------------------------------- |
| 0x6a   | FeatureBlockOffset     | byte offset of the first feature record                     |
| 0x6e   | EquippingFeatureOffset | **record index** into the feature block (not a byte offset) |
| 0x70   | EquippingFeatureCount  | number of records in the equipping block                    |

Records are plain V1 effect structs — the same 48-byte record every importer
decodes (`EFFImporter.cpp:82–100`; "48 is the size of the feature block",
`ITMImporter.cpp:245`). The equipping record `i` lives at
`featuresOffset + 48 * (equippingOffset + i)` (`ITMImporter.cpp:245–252`).
V2 items store 64-byte EFF V2 records there; no supported disc uses that, so
`parseItm` throws `UnsupportedFormatError` for `equippingCount > 0` on V2.

The parsed block is `itm.equippingEffects` (`packages/core/src/formats/itm.js`).
Disc-verified: `VAMPREG.ITM` itemType 10, offset 0, **11 records** — first
op 98 p1=2 p2=3, then op 101s, op 173 p1=100, op 101 `SPPR704`, op 206
`SPPR208` (duration 100); `BLUN17.ITM` itemType 22, **3 records**, all op 7
p1=7 p2∈{21,20,16}; `LEAT01.ITM` itemType 2, **7 records** — op0 p1=8 p2=16
(AC cap 8, §5), op0 p1=-2 p2=2/4 (per-type), op7 immunities (×3 incl.
p1=22/23/30) and op145; `SW1H01.ITM` itemType 20, **3 records**, all op 7.
Every equipping record on the disc carries timing 2 (see §3).

## 2. Equip: AddSlotEffects → GetEffectBlock(−1) → AddEffects

`Inventory::EquipItem` ends with `if (effect) AddSlotEffects(slot)`
(`Inventory.cpp:1064`). `AddSlotEffects` (`:173–200`) finishes with
`Owner->AddEffects(itm->GetEffectBlock(Owner, Owner->Pos, -1, index, 0))`
(`:188–191`) — **usage −1 selects the equipping block** (positive usages
select the item's spell/ability blocks).

`Item::GetEffectBlock` (`Item.cpp:45–108`) iterates `equipping_features` for
usage −1 and stamps each record (`:59–62`):

- `InventorySlot` = the slot code the item was equipped into — this is what
  makes per-slot removal possible.
- `CasterLevel` = the `ITEM_CASTERLEVEL` misc rule (`miscrule.2da:11` = 10);
  only variable-effect and MR-handling opcodes consult it.
- `SourceFlags = 0` for negative usage.

The records themselves were stamped at import: `SourceType = 1` (item) and
`SourceRef` = the item resref (`ITMImporter.cpp:349–357`). Port:
`applyEquipEffects` in `equip-effects.js` spreads the parsed record and adds
`inventorySlot`, `casterLevel: 10`, `sourceType: 1`, `sourceRef`,
`caster: owner`.

Each record then goes through the normal one-apply + enqueue path
(`Actor::AddEffects` → `EffectQueue::AddEffect`); the queue stores it like
any other effect (no dedup, no special class).

## 3. Timing 2 = INSTANT_WHILE_EQUIPPED

`EffectQueue.cpp:251–257` `fx_equipped[]`: timings **2**
(INSTANT_WHILE_EQUIPPED), **5** (DELAY_UNSAVED) and **8**
(PERMANENT_UNSAVED) are "equipped" timings; `IsEquipped()` is what removal
keyed on. BG2 equipping blocks use timing 2 exclusively (disc-verified
above). Timing 2 is _not_ INSTANT_PERMANENT (1): its `delayType` is
"permanent" — no expiry math ever runs on it.

The map-tick pass (`Map::UpdateEffects`, `Map.cpp:1602–1609` →
`Actor::RefreshEffects`) re-applies every live record onto a clean base each
tick; timing-2 records that ABORT (missing handler, resist, etc.) simply
stay queued and inert — nothing upstream logs per tick for them.

## 4. Unequip: RemoveEquippingEffects → JUST_EXPIRED

`Inventory::RemoveSlotEffects(index)` (`Inventory.cpp:205–214`) calls
`EffectQueue::RemoveEquippingEffects(slotCode)`
(`EffectQueue.cpp:1396–1408`), which walks the queue and, for every
`IsEquipped()` record with `InventorySlot == slotCode`, sets
`timingMode = FX_DURATION_JUST_EXPIRED` (or removes outright). The sentinel
`slotCode == 0xffffffff` clears all slots at once (e.g. `IniSpawn.cpp:607`).
Upstream `RemoveSlotEffects` then calls `RefreshEffects` when anything was
removed — and note `UpdateOnMove` (`Map.cpp:424`) sweeps JUST_EXPIRED
tombstones before any recompute can run, so the bonus is gone from the very
same frame the item leaves the slot.

JUST_EXPIRED's own delayType is "permanent", so a tombstone **re-runs its
handler** until `EffectQueue::Cleanup` sweeps it. That is why the web host's
immediate equip/unequip pass (`refreshEquipPass` in `main.js`) runs
`fxqueue.cleanup()` **before** `map.updateEffects` — otherwise the removed
AC bonus would show for one more pass (measured on the equip strip).

## 5. Opcode 0 — AC (fx_ac_vs_damage_type_modifier)

**The AC opcode is 0, not 2.** GemRB dispatches numeric opcodes through the
per-game `effects.ids` symbol (`EffectQueue.cpp:66–80` loads `effects` and
maps id → name → `fx_ac_vs_damage_type_modifier`); `unhardcoded/bg2/effects.ids:2`
is `0x0 ACVsDamageTypeModifier` in **every** supported variant, and IESDP's
own BG2:ToB list agrees (`docs/refs/iesdp/opcodes/bg2tob.txt`: `#0` = AC,
`#2` = `Cure: Sleep`; the EE page `bgee.htm` numbers it `#0` too). "AC is
op 2" is a persistent lore error; binding our handler to 2 would have made
Cure:Sleep records modify AC.

`FXOpcodes.cpp:979–1035`. `parameter2` is a damage-type mask (1 crushing,
2 missile, 4 piercing, 8 slashing, 16 "natural"). Total AC recompute
(`ArmorClass::RefreshTotal`, `CombatInfo.cpp:88–94`) is natural + deflection

- armor + shield + dex + wis + generic, all in the **signed** `ArmorClass`
  struct (`CombatInfo.h:44–45`, `int total`, `int natural`) — see §8 for the
  storage consequence.

* `p2 == 0` (generic): `HandleFxBonus(p1, timing == INSTANT_PERMANENT)`.
  - permanent (p2==0 && timing 1) → `SetNatural(p1)` → `newBase` — the
    natural AC **base** shifts (port: `stats.setBase(STAT.AC, ...)`) —
    this is how the _natural_ part of armor is applied.
  - otherwise (timing 2 ⇒ not permanent) → a **generic bonus** applied
    every tick via `newStat(STAT.AC, p1, MOD_ADDITIVE)`, gone on removal —
    this is how magic armor / ring-of-protection style bonuses work.
* `p2 == 16` ("natural AC", returns `FX_INSERT` `:1016`) — **the armor
  path** (LEAT01: `op0 p1=8 p2=16` timing 2).
  - permanent → **cap** branch (`:1003–1008`): `if (natural > p1)
    SetNatural(p1)` — natural AC is _clamped down to_ p1, never added.
  - timed/equipped (`:1009–1015`): `if (total > p1)
    SetDeflectionBonus(p1 − natural)` — i.e. armor can never lift AC
    **above** p1; the delta is stored in the deflection term of the total.
    Port deviation: we have no deflection sub-field and carry natural AC
    as the AC stat's base (`natural == base`), so the deflection value
    lands 1:1 as the additive mod `p1 − base` re-applied each pass while
    the guard holds. The guard is re-checked each pass against the current
    total (upstream evaluates it once at apply time); they diverge only if
    other bonuses pull the total back under p1.
* `p2 & (1|2|4|8)` per-type AC stats (`IE_ACCRUSHINGMOD`/`ACMISSILEMOD`/
  `ACPIERCINGMOD`/`ACSLASHINGMOD`, `HandleBonus` `:1023–1032`) — **not
  ported** (no per-hit damage-type AC consumer; logged once, record stays
  queued). LEAT01's `p1=-2 p2=2/4` (−2 AC vs missile/piercing) lands here.
* `fx.IsVariable` deflect-arrows branch (`:983–991`: no-op while any shield
  or a two-handed weapon is equipped) — **not ported**; no disc equipping
  record uses it.

## 6. Opcode 98 — regeneration (fx_set_regenerating_state)

`FXOpcodes.cpp:3477–3535`, `RPD_*` in `opcode_params.h:21–29` (PERCENT 1,
POINTS 2, SECONDS 3, ROUNDS 4, TURNS 5). `parameter2` selects the mode and
`parameter1`'s meaning depends on it. Only **RPD_SECONDS** is ported: there
`parameter1` is the **interval in seconds** between heals (`p1 || 1`, floored
at 1 → `interval × TPS` ticks) and each heal is **+1 HP**, clamped at max HP.
The **first** apply only sets the clock (`:3529–3533`), so a freshly equipped
ring starts regenerating one full interval later — anti-cheat against
repeatedly toggling the item. Below 0 HP nothing heals; the record never
resurrects.

`VAMPREG.ITM` carries op 98 p1=2 p2=3 = **1 HP every 2 s** — the demo item
the host shows the effect with. The heal clock lives on the record as
`fx._nextHeal` (deviation: upstream keeps it in an `Effect` member; ours
rides the queue so removal takes the state with it). POINTS/PERCENT/ROUNDS/
TURNS are logged once and left inert.

## 7. Not ported, and how the port says so

- Op 7 (immunity to spell level; BLUN17's block), op 101, op 173, op 206 —
  no handlers. Upstream: no registered opcode ⇒ `FX_ABORT` ⇒ record persists
  silently on the queue (`EffectQueue.cpp:1228`). Port: same, plus a
  `mainLogger.once` warning per opcode so the debug console says why nothing
  happens (game log stays world-events-only).
- Op 27 (THAC0 bonus) would land as `newStat(IE_THAC0...)` — trivially
  covered by the stat pipeline once the handler is registered; deferred.
- `AddSlotEffects`' ItemExcl/ItemTypes bitmaps and armor gradient/armor-type
  paperdoll state (`Inventory.cpp:174–186`): render-layer, the host reads the
  ITM directly.
- `FX_TARGET_SELF` records go through the normal queue instead of Item.cpp's
  private self-queue (`:85–96`) — identical landing from the next tick
  because of the per-tick reapply law.
- Probability gates: equipped BG2 records are all 100 % (11/11 and 3/3 on
  the two disc blocks have the full range), and the fx-queue header already
  declares the gates unconsulted.

## 8. Signed stats — storage law vs. signed AC

Upstream stores stats as `ieDword` = **uint32** (`ie_types.h:30`;
`Actor.h:448–452`: `stat_t`/`stats_t` are unsigned) — stat underflow
intentionally wraps (`30 − 35 → 4294967291`), and our
`stat-mods.test.js` pins that law. AC's signedness is **not** in the stat
array upstream: it lives in the signed `ArmorClass` struct
(`CombatInfo.h:42–45`, `int total`/`int natural`, `HandleFxBonus(int mod)`).

Port answers:

- `StatTable.getSignedStat(stat)` (= `getStat(stat) | 0`) is the read path
  for every signed consumer (combat math, AC display) — negative AC reads
  correctly without changing the unsigned storage law.
- `Actor::ClampStat` (`Actor.cpp:2505–2522`) guards with
  `(signed)Value > 0 && Value > max` — a wrapped-negative value skips the
  max clamp **because upstream arithmetic is already uint32**. In JS numbers
  grow unbounded, so `setStat`/`setBase` pass `value >>> 0` into the clamp
  first: wrap to ieDword width before clamping (measured without it: equipping
  −3 AC onto AC 0 clamped to 32767 instead of reading back −3).

## 9. Host-side presentation (deviations)

- `announceArmorClassChange` prints "Your armor class becomes N." into the
  game log when the signed AC changes across an equip/unequip (GemRB has no
  such line for equipping; kept because the web demo otherwise hides the
  whole point of the round).
- Unequip's recompute is unconditional (the map tick _is_ the RefreshEffects
  upstream only calls on `true`); `refreshEquipPass` sweeps tombstones first
  to reproduce `UpdateOnMove`'s (`Map.cpp:424`) same-frame sweep.
