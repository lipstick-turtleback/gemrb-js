# Equipment effects — the ITM equipping feature block

[Executable tests](../../test/items/equipment-effects.test.js) · [Order tests](../../test/items/equipment-effects.order.test.js) · [BG2:EE disc census](../../test/items/equipment-effects.bg2ee.test.js) · [AC opcode 0 signs](../../test/items/equipment-effects.ac.test.js) · [Commerce](commerce.md) · [Inventory](inventory.md)

Ground truth: `core/Inventory.cpp` (EquipItem/RemoveSlotEffects/AddSlotEffects),
`core/Item.cpp` (`GetEffectBlock`, `GetWeaponHeaderNumber`),
`core/Scriptable/Actor.cpp` (combat bonus application),
`core/Scriptable/CombatInfo.h` (`ToHitStats`),
`core/EffectQueue.cpp` (timing law, `RemoveEquippingEffects`),
`plugins/ITMImporter/ITMImporter.cpp` (block + extended-header layout),
`plugins/FXOpcodes/FXOpcodes.cpp` (op 2, op 98). Ported at the same paths
under `packages/engine/src/`: `core/Inventory.js` (`equipItem`,
`addSlotEffects`, `removeSlotEffects`), `core/Item.js` (`getEffectBlock`),
`core/EffectQueue.js` (`removeEquippingEffects`) and
`plugins/ITMImporter/ITMImporter.js`.

Equipping effects are how an **item sitting in a slot** changes gameplay
stats: armor AC, ring bonuses, regeneration. They are effect records stored
in the ITM itself, stamped with the slot at equip time, kept on the owner's
fx queue (see [`effects.md`](../magic/effects.md)) only while the item is worn, and
reapplied by the per-tick reset pass ([`stat-modifiers.md`](../characters/stat-modifiers.md)) so
removal "just falls out" of the recompute. The [chapter
test](../../test/items/equipment-effects.test.js) pins the block selection (usage −1 vs.
a header), the slot/caster-level stamping, the `IsEquipped` timing set and the
JUST_EXPIRED tombstone.

## 1. Where the block lives in the ITM (V1)

`ITMImporter.cpp:186–188` reads the header fields:

| Offset | Field                  | Meaning                                                     |
| ------ | ---------------------- | ----------------------------------------------------------- |
| 0x6a   | FeatureBlockOffset     | byte offset of the first feature record                     |
| 0x6e   | EquippingFeatureOffset | **record index** into the feature block (not a byte offset) |
| 0x70   | EquippingFeatureCount  | number of records in the equipping block                    |

Records are plain V1 effect structs — the same 48-byte record every importer
decodes (`EFFImporter.cpp:82–100`; "48 is the size of the feature block",
`ITMImporter.cpp:246`). The equipping record `i` lives at
`featuresOffset + 48 * (equippingOffset + i)` (`ITMImporter.cpp:246–261`: seek, then
read `count` records).
V2 items store 64-byte EFF V2 records there; no supported disc uses that, so
`parseItm` throws `UnsupportedFormatError` for `equippingCount > 0` on V2.

The parsed block is `Item.equipping_features` (`plugins/ITMImporter/ITMImporter.js`).
Disc-verified, and **the two discs differ** — say which one before quoting a
count. BG2 demo: `VAMPREG.ITM` itemType 10, offset 0, **11 records** — first
op 98 p1=2 p2=3, then op 101s, op 173 p1=100, op 101 `SPPR704`, op 206
`SPPR208` (duration 100); `BLUN17.ITM` itemType 22, **3 records**, all op 7
p1=7 p2∈{21,20,16}; `LEAT01.ITM` itemType 2, **7 records** — op 7 palette tints
(×3 incl. p1=22/23/30 — §7), then op 0 p1=8 p2=16 (AC cap 8, §5), op 0 p1=-2
p2=2/4 (per-type), then op 145; `SW1H01.ITM` itemType 20, **3 records**, all
op 7. BG2:EE (measured 2026-12-14) keeps the three small items identical — 3/7/3
records, same offsets, LEAT01 in the order `7 7 7 0 0 0 145` — but its
`VAMPREG.ITM` is **39 records**, not 11: op 267 leads (p1=54337 p2=78), the
op-98 regen sits at index 21 (VAMPREG1/2 at 26) and op 173 at index 29
(VAMPREG1/2 at 34). All 52 records of the four items carry timing 2 (see §3).

## 2. Equip: AddSlotEffects → GetEffectBlock(−1) → AddEffects

`Inventory::EquipItem` ends with `if (effect) AddSlotEffects(slot)`
(`Inventory.cpp:1072–1074`). `AddSlotEffects` (`:171–207`) finishes with
`Owner->AddEffects(itm->GetEffectBlock(Owner, Owner->Pos, -1, index, 0))`
(`:201`) — **usage −1 selects the equipping block** (positive usages
select the item's spell/ability blocks).

`Item::GetEffectBlock` (`Item.cpp:45–106`) iterates `equipping_features` for
usage −1 and stamps each record (`:62–64`):

- `InventorySlot` = the slot code the item was equipped into — this is what
  makes per-slot removal possible.
- `CasterLevel` = the `ITEM_CASTERLEVEL` misc rule (`miscrule.2da:11` = 10);
  only variable-effect and MR-handling opcodes consult it.
- `CasterID` = the owner's global ID.
- `SourceFlags = 0` for negative usage.

The records themselves were stamped at import: `SourceType = 1` (item) and
`SourceRef` = the item resref (`ITMImporter.cpp:357–365`). Port:
`Item.getEffectBlock` (`core/Item.js:365`) stamps `InventorySlot`,
`CasterLevel`, `CasterID` and `SourceFlags` on each record and fixes
`Projectile`/`Pos` per target; `Inventory.addSlotEffects` (`core/Inventory.js:1414–1446`)
calls it with usage −1 and the slot index. `CasterLevel` is
`itemCasterLevel(services)`, i.e. the `ITEM_CASTERLEVEL` misc rule — not a
hardcoded 10 (r1689 W10-ITEM-15).

**The block is split before the owner ever sees it.** Each record is stamped
and then `EffectQueue::OverrideTarget` may rewrite any non-PRESET target to
PRESET when the opcode table carries `EFFECT_PRESET_TARGET` (`Item.cpp:76–78`,
`EffectQueue.cpp:2335–2341`) — that rewrite happens **before** the SELF test,
so an overridden record never takes the self path. Records still targeting
`FX_TARGET_SELF` get `Projectile = 0` and the given position and go into a
separate self queue, and only when the owner really is an Actor; without one
they are dropped rather than handed on. That self queue is applied to the
owner by `core->ApplyEffectQueue(&selfqueue, target, self)` at the end of
`GetEffectBlock` itself (`:80–92`). Everything else, carrying the caller's
projectile index, is the returned queue; `Actor::AddEffects`
(`Actor.cpp:2705–2711`) resets the owner's stats, applies each record once
through `AddAllEffects`, and stores it like any other effect (no dedup, no
special class). A PST pulsating item (`IE_ITEM_PULSATING`,
`WieldColor != 0xffff`) gets one extra glow record appended **after** the
block and only for an equipping block (`usage == -1`), stamped with the slot
and the caller's projectile (`:95–101`).

[Order tests](../../test/items/equipment-effects.order.test.js) pin that
sequence on synthetic blocks: the self record is applied once inside
`GetEffectBlock` and never reaches the caller's queue, all three stamps land
on both queues, the preset override wins over SELF, a non-Actor owner drops
the self record, and the glow is appended last for usage −1 but not for a
header usage.

### The restore deviation — an equipping block the save already carries (SL39-F1)

Upstream cannot tell a restored effect from a fresh one, so `Actor::SetMap`'s
first-area pass re-runs `EquipItem`/`SetEquippedSlot` for every worn item and
appends their blocks on top of the ones the restored CRE already holds. Measured
on the retail disc (round 39): AR0602's Smoke Mephit carried 15 effects after a
fresh load, 22 after one save/load cycle and 29 after two, and the saved
`ar0602.are` grew +1 848 B per cycle — five `op267` and two `op101`,
byte-identical duplicates.

**Owner decision, 2026-12-16: bounded saves.** A save that grows on every load
stops round-tripping in GemRB itself, so this is a rule-25 deviation, marked
`Port deviation (owner directive 2026-12-16, SL39-F1)` in code. Two halves:

- the CRE importer registers every restored effect through
  `EffectQueue.addSavedEffect` (`plugins/CREImporter/CREImporter.js`), so the
  queue knows which entries came off a save;
- `EffectQueue.claimSavedEffects` drops from an incoming block what the queue
  already holds. Both places that apply a block use it: the SELF queue inside
  `Item.getEffectBlock` (`Item.cpp:112–114`, which is what the retail items use)
  and the returned queue at `Inventory.addSlotEffects` (`Item.cpp:196`).

The key is `Effect.savedSignature` — opcode, target, power, `Parameter1`, the low
16 bits of the timing mode, the three resources, `SourceRef` and the inventory
slot — and claims are **counted**, because applying rewrites what cannot key an
identity: `Parameter2`…`Parameter6` (e.g. `fx_protection_from_string` clears
`Parameter2`, `FXOpcodes.cpp:7364–7370`), `Duration` (`Effect.cpp:181–184`),
`SavingThrowType` (`EFFImporter.cpp:54–64`) and `Pos`/`Source`/`CasterID`
(`EffectQueue.cpp:1662–1669`). Copies of one signature are interchangeable, so
`min(block count, saved count)` claims.

Nothing else changes: live equipping never matches a marker (its copies are
unmarked), so two identical rings still apply their block twice; unequipping
removes the copies (`RemoveEquippingEffects`), so a later re-equip applies again;
and a save written after the claim holds one copy per worn block. Pinned by
[`r2134-round40-slot-effects-bounded-saves.test.js`](../../../engine/test/r2134-round40-slot-effects-bounded-saves.test.js):
on the retail disc two save/load cycles now leave the mephit at 15 effects and
the saved ARE byte-identical, and the unit cases pin the key, the counting and
the live-equip path.

### Gear put on before the first area (WORN-TWICE-1)

The first-area pass exists "to delay the equipping effects until the actor has an area" (`Actor.cpp:5133–5137`), but
`Inventory::AddSlotItem` (`Inventory.cpp:630`) and `GemRB.CreateItem` (`GUIScript.cpp:9766`) have applied them
already. A hero who starts Throne of Bhaal with equipment therefore had every worn item twice from the first area on:
one point too good in armor class and in every saving throw with the usual starting set, and saved that way.
`Actor::CopySelf` repeated it for Project Image and Simulacrum, whose copied inventory and copied effect queue
(`Actor.cpp:10771`, `:10791`) each bring the item effects.

**Port deviation (rule 25), with the claim above:** `EffectQueue.withoutRepeats` marks what a slot's item already gives
for the length of that one `EquipItem`, and `EffectQueue.copyFor` leaves out of the copied queue what the new actor
holds by itself. A Mislead image has no items and still takes all effects. `copyFor` is also a real copy, as
upstream's `EffectQueue(fxqueue)` is: the port used to hand over the caster's own queue and so made the image its
owner. A save written before this fix keeps its second copy until the item is taken off once.

## 3. Timing 2 = INSTANT_WHILE_EQUIPPED

`EffectQueue.cpp:251–257` `fx_equipped[]`: timings **2**
(INSTANT_WHILE_EQUIPPED), **5** (DELAY_UNSAVED) and **8**
(PERMANENT_UNSAVED) are "equipped" timings; `IsEquipped()` is what removal
keyed on. BG2 equipping blocks use timing 2 exclusively (disc-verified
above). Timing 2 is _not_ INSTANT_PERMANENT (1): its `delayType` is
"permanent" — no expiry math ever runs on it.

The map-tick pass (`Map::UpdateEffects`, `Map.cpp:1584–1590` →
`Actor::RefreshEffects`) re-applies every live record onto a clean base each
tick; timing-2 records that ABORT (missing handler, resist, etc.) simply
stay queued and inert — nothing upstream logs per tick for them.

## 4. Unequip: RemoveEquippingEffects → JUST_EXPIRED

`Inventory::RemoveSlotEffects(index)` (`Inventory.cpp:210–219`) calls
`EffectQueue::RemoveEquippingEffects(slotCode)`
(`EffectQueue.cpp:1399–1411`), which walks the queue and, for every
`IsEquipped()` record with `InventorySlot == slotCode`, sets
`timingMode = FX_DURATION_JUST_EXPIRED` (or removes outright). The sentinel
`slotCode == 0xffffffff` clears all slots at once (e.g. `IniSpawn.cpp:607`).
Upstream `RemoveSlotEffects` then calls `RefreshEffects` when anything was
removed. The tombstone does not survive the frame: `Map::UpdateScripts`
(`Map.cpp:424`) runs `actor->fxqueue.Cleanup()` at the head of the actor pass
(`:502`, and again for the display queue at `:548`), and `EffectQueue::Cleanup`
(`EffectQueue.cpp:446–455`) erases every `FX_DURATION_JUST_EXPIRED` record. The
port keeps the same two sweeps (`core/Map.js:924,943`).

JUST_EXPIRED's own delayType is "permanent", so a tombstone **re-runs its
handler** until `EffectQueue::Cleanup` sweeps it — which is why the sweep sits
at the head of the actor pass rather than after it.

## 5. Opcode 0 — AC (fx_ac_vs_damage_type_modifier)

**The AC opcode is 0, not 2.** GemRB dispatches numeric opcodes through the
per-game `effects.ids` symbol (`EffectQueue.cpp:66–80` loads `effects` and
maps id → name → `fx_ac_vs_damage_type_modifier`); `unhardcoded/bg2/effects.ids:2`
is `0x0 ACVsDamageTypeModifier` in **every** supported variant, and IESDP's
own BG2:ToB list agrees (`_refs_/iesdp-master/opcodes/bg2tob.htm`: `#0` = AC,
`#2` = `Cure: Sleep`; the EE page `bgee.htm` numbers it `#0` too). "AC is
op 2" is a persistent lore error; binding our handler to 2 would have made
Cure:Sleep records modify AC.

`FXOpcodes.cpp:986–1042`. `parameter2` is a damage-type mask (1 crushing,
2 missile, 4 piercing, 8 slashing, 16 "natural"). Total AC recompute
(`ArmorClass::RefreshTotal`, `CombatInfo.cpp:88–94`) is natural + deflection

- armor + shield + dex + wis + generic, all in the **signed** `ArmorClass`
  struct (`CombatInfo.h:45–45`, `int total`, `int natural`) — see §8 for the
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
  `ACPIERCINGMOD`/`ACSLASHINGMOD` = 3/4/5/6, `ie_stats.h:220–223`;
  `HandleBonus` `:1022–1033`) — **ported**: each set bit calls
  `HandleBonus(target, stat, p1, timing)` (`:876–890`:
  INSTANT_PERMANENT → BASE_SUB, else STAT_SUB — **BG2 sets ReverseToHit=1**,
  `unhardcoded/bg2/gemrb.ini:146` → `Actor.cpp:1676`, so the subtraction arms
  fire and the bonus-form payload is negated; round-308 contest resolved in
  decisions.md), i.e. `newBase`/`newStat` with **−p1** + ADDITIVE on our
  `StatTable`, then the handler returns `FX_PERMANENT` (`:1037`).
  LEAT01's `p1=-2 p2=2/4` therefore lands **+2 AC vs missile/piercing (worse)**
  and LEAT04's +1/+2/+1 land −1/−2/−1 (better) — the AD&D armor behavior
  (CHAN01: +2 slashing better, −2 crushing worse). The generic mask-0 branch
  negates too (`ArmorClass::HandleFxBonus`, `CombatInfo.cpp:154–170`):
  CLCK01's +1 improves AC by 1.

  [The AC test](../../test/items/equipment-effects.ac.test.js) pins those four
  vectors as literals through the real op-0 handler: the reversed `−2` lands
  `IE_ACMISSILEMOD`/`IE_ACPIERCINGMOD` = **2** and the crushing/slashing stats stay 0;
  the same record without `ReverseToHit` stores **4294967294** (the unsigned −2);
  the generic `+1` moves the AC total from 0 to **−1**; and a `p2=16` record over a
  natural 10 leaves natural at 10 with the total clamped to **8** (permanent form:
  natural becomes 8).
  - **These four slots are also import-seeded from the CRE.** The same
    `IE_ACCRUSHINGMOD…ACSLASHINGMOD` (3/4/5/6) are the destination of four
    consecutive `ieWordSigned` words right after the AC words —
    `BaseStats[IE_ACCRUSHINGMOD]…[IE_ACSLASHINGMOD]`,
    `CREImporter.cpp:1298–1303`, file order crushing/missile/piercing/
    slashing — so creatures carry baked-in damage-type AC with no item at
    all. The engine's `CREImporter.js` writes them straight into `BaseStats`
    (the raw signed import write); on
    the demo disc 99/3,155 CREs carry non-zero mods (Baby Wyvern
    `AMWYVERN` in AR0702: missile −2 — the disc test's pin; beholders
    crushing −4, ankyrs missile +1 / slashing +2, a handful of
    "invulnerable" props at 20/20/20/20). Same words, same slots as op 0:
    op 0 _adds_ to these seeds via `HandleBonus` BASE_ADD/STAT_ADD.
  - Adjacent word law (`:1290–1293`): the importer reads the natural AC
    word, **skips it** ("labeled ArmorClass vs ArmorClassBase, so probably
    just the last computed value and thus useless" — upstream comment), and
    hands the _effective_ AC word to `AC.SetNatural`; `CREImporter.js` makes
    the same choice (`actor.AC.SetNatural`).

* **The consumer — `Actor::GetDefense(headerDamageType, …)`
  (`Actor.cpp:7259–7339`):** a hit check does not use one AC number; it sums
  the modifier stat matching `ConvertDamageType(header damageType)`
  (`:4767–4817`) plus the AC total, and the attacker compares
  `roll + rollMod > defense` (`:7614`). BG2 (non-`third`) collapse of the
  two switches, ported in `Actor.getDefense` (`core/Scriptable/Actor.js`):
  header 1→piercing (5), 3→slashing (6), 4→missile (4), 0/2/default→
  crushing (3); stun 5 and crushing-missile 9 contribute nothing (no
  `GetDefense` case / IWD2-only). Headers 6/7/8 flip between two classes by
  the victim's `getResistance` (`:4757–4772`), and resistances are ported —
  the same `getResistance` is `convertDamageType`'s local
  (`Actor.js:4999–5002`, the 6/7/8 cases at `:4728–4740`), so the flip
  is live rather than an initial conversion. Weapon-style bonuses (`WSB::ACBase/ACMissile`, `:7255–7268`),
  `WEAPON_BYPASS` (`:7272–7282`) and the invisibility/DEX terms
  (`:7284–7311`) are **ported** in `Scriptable/Actor.js`'s `getDefense`
  (`:4753–4794`); the style block is live on BG2:EE (`stylbonu.2da` answers
  +1 AC at one single-weapon star, measured). Bare fists are piercing
  (`FIST.damageType = 1`), matching claws.
* `fx.IsVariable` deflect-arrows branch (`:983–991`: no-op while any shield or a two-handed weapon is equipped) — ported in `fxAcVsDamageTypePerType`; no disc equipping record uses it.

### The item window's "Armor Class" is the game's stored text, not a computation

A report that _Leather Armor_ "Armor Class: 8" must be wrong beside _Mail of the Dead +2_
"Armor Class: 3" is a reading of AD&D's **descending** armor class: lower is better, so the mail
(3) beats the leather (8). The window prints the ITM's `ItemDescIdentified` strref verbatim
(`InventoryCommon.py:244` → `InventoryCommon.js:923`), and BG2:EE's `dialog.tlk` carries those
two strings exactly (`LEAT01`/`VISLEAT1`: "Armor Class: 8 (10 vs. piercing and missile) … Weight:
15"; `CHAN03`: "Armor Class: 3 (1 vs. slashing, 5 vs. crushing) … Weight: 10"). The numbers agree
with the effect records — `LEAT01` equips `p2=16 p1=8` plus `p1=-2` on missile/piercing (⇒ 10 vs
both), `CHAN03` equips `p2=16 p1=3` plus `p1=2` on slashing (⇒ 1) and `p1=-2` on crushing (⇒ 5) —
because `ReverseToHit=1` for BG2 makes a positive per-type payload an improvement. Real-data totals
through the ported handler chain: plate **3**, chain **5**, leather **8**, ring of protection +1
**9**, `SPWI114` shield **4** (**2** vs missile). Audit:
[`audit-signed-unsigned-2026-12-15.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-signed-unsigned-2026-12-15.md).

## 6. Opcode 98 — regeneration (fx_set_regenerating_state)

`FXOpcodes.cpp:3490–3547`; `RPD_*` enum in `opcode_params.h:17–26` —
PERCENT 1, POINTS 2, **SECONDS 3** (IESDP tables number "per second" 0;
GemRB's enum is the law for our records), ROUNDS 4, TURNS 5 (6/7/8 belong
to the poison twin — `FXOpcodes.cpp:1966–2002`). `parameter2` selects the
mode and `parameter1`'s meaning follows it. **All five modes are ported.**
The cadence base is `parameter4 || 1` seconds scaled by
`Actor::GetAdjustedTime` (`Actor.cpp:11773–11783`): **halved** under haste
(integer division `:11778`), **doubled** under slow (`:11780`) — with the
upstream quirk kept: the haste scan matches `State:Hasted` records by
_Parameter1_ ∈ {0, 1} (`:11777`, `HasEffectWithParam` compares P1), while
the haste _mode_ lives in Parameter2 (`FXOpcodes.cpp:1574`), so a mode-2
haste with P1 ∈ {0, 1} still speeds the metabolism.

- **SECONDS** (`:3517–3520`): heals `parameter3 || 1` HP every
  `parameter1` seconds.
- **ROUNDS/TURNS** (`:3513–3516` fallthrough, ported closed-form): the
  interval is `p1 × round_sec 6 s` / `p1 × round_sec × rounds_per_turn 10
= 60 s` (Interface.cpp:903–906), damage `p3 || 1`. The EE branch that
  rewrites the ROUNDS line (damage → p1, interval pinned to one round,
  `:3518–3524`) is **dead data on BG2**: its gate is
  `HasFeature(ENHANCED_EFFECTS)` and bg2ee ships `EnhancedEffects = 0`
  (only iwd2 ships 1) — upstream's own "different in iwd2 only?" comment
  checks out.
- **POINTS** (`:3509–3511`): heals `parameter1` HP **every second**.
- **PERCENT** (`:959–967`): on first apply converts itself into POINTS —
  `maxHP × p1 / 100` points spread over the record's (remaining) duration,
  two integer divisions so a short duration can floor it to 0 HP/s — then
  heals that fixed amount every second.
- **default** unknown mode (`:3512–3514`): `p3 || 1` every second.

The heal clock ticks on `refresh()` passes; upstream's guard is
`Parameter5 >= gameTime` (`:3490–3494`), so the **first heal lands one
tick after the set clock and every resync drifts +1** — upstream behavior,
ported as drift, not rounding. The first apply only sets the clock
(`:3527–3531` "cannot be used for cheat heals"). The heal is `NewBase(IE_HITPOINTS, damage, MOD_ADDITIVE)` (`:3532`), so the ordinary stat clamp caps it; the handler itself has no max-HP or below-zero check. The engine's `fxSetRegenerating` (`plugins/FXOpcodes/handlers.js`) is a line-for-line port, re-checked 2026-12-13; the retired sim's clamp deviation no longer applies.

`VAMPREG.ITM` carries op 98 p1=2 p2=3 = **1 HP every 2 s** — the demo item
the host shows the effect with; every other mode is proven by synthetic
records (the disc carries no other regen user). As upstream, the heal clock lives in `fx.Parameter5` and `handlePercentageDamage` writes the converted PERCENT points back into `fx.Parameter1` (`FXOpcodes.cpp:965–975`); the retired sim's `fx._nextHeal` / `fx._regenPoints` side fields are gone.
`target->Timers.checkHP == 2` (no heal on the spawn tick, `:3541`) and
the portrait icon (`:3547`) are ported: `Actor.Timers.checkHP` is real
engine state and is consumed by the effect pass (`Actor.js:4202–4210`), and
`addPortraitIcon` is what the FXOpcodes handlers call on
`ENHANCED_EFFECTS` (`plugins/FXOpcodes/handlers.js:617,:636`).

### Constitution regen (`Actor::RefreshPCStats`, `Actor.cpp:3128–3136`)

Separate from the opcode: while the rate table has a value, +1 HP every
`hpconbon.2da` column-3 seconds ("normal, warrior, minimum, **regen hp**,
regen fatigue" — the column comment Interface.cpp:4004 serves for
`Interface::GetConstitutionBonus` :3994–4009), the rate being
`seconds × defaultTicksPerSec` (`GetConHealAmount :3160–3171`). It fires
on `GameTime % rate == 0` **inside `RefreshPCStats`, which only runs for
`HasPlayerClass()` actors (`Actor.cpp:2811`) — so it is PC-only**, after the
luck tail and before the haste APR tail (:2844), not rest-only. The engine ports it inside `Actor.refreshPCStats` (`core/Scriptable/Actor.js`) with `getConHealAmount`, the unsigned `GameTime % rate` test and the ONSCREEN_TEXT "Heal 1" overhead; `refreshEffects` calls it only for player-class actors, as upstream does. `hpconbon.2da` is **absent from
the BG2 demo extraction**, so this is disc-silent and synthetic-table proven
(the banter precedent); on a miss `GameData.getAbilityTables` logs upstream's "unable to read" error and uses a zero table (upstream fails the game-type load, Interface.cpp:112–114). The rest fast-forward consumer
(`Game.cpp:1461–1475` — regen effects heal-to-full, CON regen heals
add-per-hour) is ported with `Game.restParty` (`core/Game.js:1015`,
pinned by `r1594-game-rest-cluster.test.js`). The PST TNO branch
(`Actor.cpp:3174–3175`) is dead data on BG2.

## 7. Not ported, and how the port says so

- Op 7 (`Color:SetPalette` per `unhardcoded/bg2/effects.ids:8`; BLUN17's
  block, LEAT01's three, SW1H01's three) — a palette tint on the wearer,
  no handler. Upstream: no registered opcode ⇒ `FX_ABORT` ⇒ record persists
  silently on the queue (`EffectQueue.cpp:1231`). Port: same, plus a
  `mainLogger.once` warning per opcode so the debug console says why nothing
  happens (game log stays world-events-only). An earlier note called these
  "immunity to spell level" — wrong; the opcode names ride the game's own
  `effects.ids`, not the C++ handler names.
- Op 27 is **not** a THAC0 bonus — `unhardcoded/bg2/effects.ids:28` names
  it `0x1b AcidResistanceModifier`; `fx_acid_resistance_modifier`
  (`FXOpcodes.cpp:2078–2087`) is BASE_MOD/STAT_MOD on `IE_RESISTACID`
  returning FX_PERMANENT, one of a resistance family (0x1c cold…). Unported
  because nothing consumes resistances yet: our combat is melee-only and
  damage application for elemental types does not exist. The real ToHit
  bonus is **op 54** `fx_to_hit_modifier` (0x36, `:2562–2589`: MOD_ADDITIVE
  → `ToHit.HandleFxBonus(p1, permanent)`; MOD_ABSOLUTE/PERCENT variants
  rewrite base/fxBonus; returns FX_PERMANENT), also used as an ingredient
  by bless/bane (`:1753`, `:4249`, `:4273`). Porting it means giving
  `attackRoll` a signed THAC0 term beyond the weapon header — backlog.
- `AddSlotEffects`' ItemExcl/ItemTypes bitmaps and armor gradient/armor-type
  paperdoll state (`Inventory.cpp:172–184`): render-layer, the host reads the
  ITM directly.
- `FX_TARGET_SELF` records go through the normal queue instead of Item.cpp's
  private self-queue (`:85–96`) — identical landing from the next tick
  because of the per-tick reapply law.
- Probability gates: equipped BG2 records are all 100 % (11/11 and 3/3 on
  the two disc blocks have the full range), and the fx-queue header already
  declares the gates unconsulted.

## 8. Signed stats — storage law vs. signed AC

Upstream stores stats as `ieDword` = **uint32** (`ie_types.h:30`;
`Actor.h:447–451`: `stat_t`/`stats_t` are unsigned) — stat underflow
intentionally wraps (`30 − 35 → 4294967291`), and
`packages/engine/test/r1626-wave6-pins.test.js` pins that law. AC's signedness is **not** in the stat
array upstream: it lives in the signed `ArmorClass` struct
(`CombatInfo.h:42–45`, `int total`/`int natural`, `HandleFxBonus(int mod)`).

Port answers:

- `StatTable.getSignedStat(stat)` (= `getStat(stat) | 0`) is the read path
  for every signed consumer (combat math, AC display) — negative AC reads
  correctly without changing the unsigned storage law.
- `Actor::ClampStat` (`Actor.cpp:2508–2525`) guards with
  `(signed)Value > 0 && Value > max` — a wrapped-negative value skips the
  max clamp **because upstream arithmetic is already uint32**. In JS numbers
  grow unbounded, so `setStat`/`setBase` pass `value >>> 0` into the clamp
  first: wrap to ieDword width before clamping (measured without it: equipping
  −3 AC onto AC 0 clamped to 32767 instead of reading back −3).

- **Hit points below zero (SIGN-5, r2085).** `pcf_hitpoint` writes the signed JS number it clamped
  (`hp | 0`) into `BaseStats[IE_HITPOINTS]`/`Modified[IE_HITPOINTS]`, where C++'s
  `SetBaseHP(Actor*, ieDword)` stores `0xFFFFFFF6`. Because the array is a plain JS array the value
  stays negative, so **every consumer whose C++ line compares or adds an `ieDword` must fold it**:
  `Actor::Heal`'s `stat_t newHp = BaseStats + hp` and `GetHpAdjustment`'s `<= 0` guard
  (`Actor.js:1769, 7133`), `MaximumHpModifier`'s `BASE_GET(...) <= 0` (`FXOpcodes/handlers.js:5851`)
  and `GemRB.LeaveParty`'s `GetBase(IE_HITPOINTS) > 0` (`GUIScript.js:2072`) each take `>>> 0` first.
  The HP paths that already folded (`Actor.js:4518–4866`, `Rest.js:18`, `ScriptLinks.js:394–396`)
  were verified in the same pass. Making the storage itself unsigned is the cleaner law and would
  retire the folds, but it needs an oracle pass over every HP reader (~45 sites) — see
  [`audit-signed-unsigned-2026-12-15.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-signed-unsigned-2026-12-15.md).

## 9. Host-side presentation (deviations)

- No AC-change line is printed. GemRB has none for equipping, and `apps/game`
  prints none either; the earlier host-only `announceArmorClassChange` no
  longer exists.
- Unequip's recompute is unconditional (the map tick _is_ the `RefreshEffects`
  upstream only calls on `true`); the tombstone is swept by the per-tick
  `fxqueue.cleanup()` in `Map.js:924`, the port of `Map.cpp:502`.

## 10. Weapon dice and bonuses — the ITM extended header

Equipment stats are not the only bonuses an item carries: the weapon's dice
and "+N" bonuses live in the ITM's **extended headers**, a fixed **56-byte**
record array at `ExtHeaderOffset u32@0x64` × `count u16@0x68`
(`ITMImporter.cpp:171–188`; the loop at :226–234 reads them
unconditionally for V1 and V2 — there is no version branch and no "abilities"
block anywhere in the importer; an early port of ours that decoded 28-byte
"abilities" was a misport). `GetExtHeader` (`ITMImporter.cpp:275–337`) read
order (offsets inside the record): `AttackType u8@0`, `IDReq u8@1`,
`Location u8@2`, `AltDiceSides u8@3`, `UseIcon resref@4`, `Target u8@12`,
`TargetNumber u8@13` (`0→1`, :284–287), `Range u16@14`, `ProjectileType u8@16`,
`AltDiceThrown u8@17`, `Speed u8@18`, `AltDamageBonus u8@19`,
`THAC0Bonus i16@20`, `DiceSides u16@22` (:297) then `DiceThrown u16@24`
(:298) — **sides before thrown**, the reverse of how we spell dice;
`DamageBonus i16@26` ("this must be signed!!!", `Item.h:138`),
`DamageType u16@28`, `FeatureCount u16@30`, `FeatureOffset u16@32`,
`Charges u16@34`, `ChargeDepletion u16@36`, `RechargeFlags u32@38`,
`ProjectileAnimation u16@42`. V2 readers then chase melee-animation words
past the 56-byte record — harmless because the loop re-seeks each header.

Which header is swung: `Item::GetWeaponHeaderNumber` (`Item.cpp:119–138`)
returns the first header with `Location == ITEM_LOC_WEAPON (1)` and
`AttackType == ITEM_AT_MELEE (1)` — ported as
`Item.getWeaponHeaderNumber` in `core/Item.js`. No such header ⇒ 0xffff ⇒
GemRB swings the fist item (`Actor.cpp:7165–7172`).

A +2 weapon stores positive `THAC0Bonus=2` on disc (BLUN17). With ReverseToHit,
GetCombatDetails negates that bonus before SetWeaponBonus (`Actor.cpp:7025–7036`).
See [stat modifiers](../characters/stat-modifiers.md#reversetohit-and-the-thac0apr-import-round-45)
for the remaining terms. Use the [attack decision](../combat/attack-resolution.md#hit-roll-and-defense)
for the strict comparison, alternate damage dice and minimum damage. An ordinary
tie misses (`Actor.cpp:7570–7615`).

Disc-verified headers (`itm-real-disc.test.js`; order
thac0/dmg/dice/type/speed): `BLUN01` (mace) `0/0 1d6 blunt spd4`,
`DAGG01` `0/0 1d4 pierce spd2`, `BLUN17` `+2/+2 2d4+2 blunt spd5`,
mephit claws `S1-3`/`MEPFIR` `1d3`, `S1-2` `1d2` (all
loc=1/at=1 single headers). The "sides-first" order is what makes `BLUN01`
read 1d6: u16@0x16=6, u16@0x18=1.

Wiring: the engine resolves the weapon per attack, as upstream does
(`Actor.getCombatDetails`, with the off-hand through `isDualWielding` and the
launcher bonus in `launcherTHAC0Bonus`). `ReverseToHit` IS set on BG2
(`gemrb.ini:146`): upstream reads `THAC0Bonus` unsigned and negates it at
`GetCombatDetails` (`Actor.cpp:7035`). (The retired sim mounted one main-hand
weapon at area boot and subtracted a signed bonus for the same net threshold.)

### Hand modifiers and equipped armor

The engine checks the off-hand slot for a weapon before selecting the
hand-specific accuracy modifier. The off hand uses full base attack
bonus. A main-hand attack while dual-wielding removes the off-hand strike
from its attack index before calculating the cascade. The generic
modifier is signed before the THAC0 sign reversal
(`Actor.cpp:6403–6426,7110–7124,7174–7198`).

IWD2's armor skill penalty uses the configured armor slot to check the
equipped item's magical flag. Magical armor reduces its penalty by one
to a minimum of zero. Armor sounds use the same slot and derive the
sound family from the item's animation code, then release the item
reference (`Actor.cpp:11458–11478,11825–11872`, `Inventory.cpp:1281–1284`).
Upstream draws from eight lettered sounds of plate. Baldur's Gate: Enhanced Edition has six, so the port
draws only from those the game has (PLATESTEP-1).

## 11. Opcode 25 — State:Poisoned (fx_set_poisoned_state)

`FXOpcodes.cpp:1933–2036`, the damage twin of op 98's heal clock; the RPD
enum is shared (`opcode_params.h:17–26`: PERCENT 1, POINTS 2, SECONDS 3,
ROUNDS 4, TURNS 5, SNAKE 6, "RPD_7" 7, ENVENOM 8 — the poison-only 6/7/8
the §6 regen port noted). `parameter2` picks the mode, `parameter1` follows
it. The base frequency is the 32-bit product of `Parameter4 || 1` and
the default ticks per second. Haste or slow adjusts that frequency before
the mode multiplies it by `tmp` in `tick_t`. The damage gate is
the gate is **`GameTime % interval == 0`** (`:2018–2021`) — modulo, no
anchor, no drift: unlike regen's `Parameter5 >= gameTime` clock, a poison
cast on a boundary ticks **on the first apply** (`:1936`'s dedupe pass is
the only thing before the damage switch). Dead target returns
`FX_NOT_APPLIED` (`:1924–1926`). Damage lands via
`Damage(d, DAMAGE_POISON 0x20, caster)` (`:2022–2023`), so the round-45
dmginfo reduction — `IE_RESISTPOISON` (74) via `dmginfo.2da` — applies for
free; the poisoned **state** (`STATE_POISONED 0x4000`, `ie_stats.h:102`,
set `:1940`) is not resisted, only the damage.

- **PERCENT** (`:1953–1964`): `HandlePercentageDamage` (`:958–968`) converts
  on first apply: `total = maxHP × p1 / 100`, `pts = trunc(total /
trunc((Duration − GameTime) / tps))` clamped up from 0 to 1. On each
  adjusted frequency boundary the unsigned pool
  `Parameter5` is decremented by `pts` **before** the damage, and a pool
  already ≤ 0 when read as signed aborts the effect (`:1961 FX_ABORT`,
  marked JUST_EXPIRED in `EffectQueue.cpp:1259–1264`). The first-apply tick damages **without** a
  pool decrement, so a spent pool deals `pts` one time over the total —
  upstream-faithful overshoot.
- **POINTS** (`:1985–1988`): `p1` damage every `p4 || 1` seconds.
- **SECONDS** (`:1981–1984`): 1 damage every `p1` rounds (6 s); `p1 = 0`
  makes `tmp` 0 and `if (tmp && GameTime % tmp)` (`:2022`) falls through —
  damage **every pass** (ported verbatim, no clamp).
- **ROUNDS/TURNS** (`:1972–1980`): damage every round or turn, scaled by the
  adjusted frequency. Rounds use `Parameter3` with `HAS_EE_EFFECTS` and
  `Parameter1` otherwise. Turns use `Parameter1`.
- **SNAKE** (`:1989–1997`): sets the held stat, icon and spell state and the
  helpless state on each application. The first application displays the
  held message. It deals no periodic damage.
- **RPD_7** (`:1998–2001`): `Parameter1` damage every `Parameter3` adjusted
  frequency intervals.
- **ENVENOM** (`:2002–2016`): copies the poison to a transient
  `ConstitutionModifier` with `Parameter1` and modifier mode 0. The effect
  queue applies the copy immediately with the poison's first-apply flag.
  The poison stays active and keeps its icon, with zero periodic damage.

**Dedupe quirk** (`:1933–1942`): before applying, upstream counts all
op-25 records matching P1/P2 (a requested parameter of `0xffffffff`
matches any value, and the resource filter only runs for a nonempty
resource, `EffectQueue.cpp:2214–2230`), including itself when queued.
If `count > 1` it asks
`GetEffectOrder` — which matches the **opcode only**, ignoring the params —
and returns `FX_APPLIED` silently when `order < count`. Net effect: two
identical poisons both tick on first apply (the queue only receives the
record after `ApplyEffect` returns), then only the last one keeps ticking;
mixed-param poisons (A p1=3, B p1=5, C p1=3) can mutually silence the
earlier wildcard-compatible one (A counts A+C=2, order 1 → silenced) —
ported exactly. `fxopcodes.test.js` pins the identical-poison case, including
the EE rounds override and actor poison resistance. The order count runs
over `MATCH_LIVE_FX` (JUST_EXPIRED skipped, `core/EffectQueue.cpp:1309`),
the param count runs over **all** records including tombstones (`:1935`).

`fx_cure_poisoned_state` (op 11 `Cure:Poison`, `:1363–1371`):
`BASE_STATE_CURE(STATE_POISONED)` + `RemoveAllEffects(25)` →
`FX_NOT_APPLIED`; all poison records become JUST_EXPIRED tombstones and the
state bit drops on the next `ResetStats` (it lives in `IE_STATE_ID 206`, a
Modified stat). `fx_poison_resistance_modifier` (op 173 `0xad`,
`:5286–5295`): `NewStat(IE_RESISTPOISON, p1, p2)` → APPLIED — a plain
STAT_MOD feeding the dmginfo reduction. With `HAS_EE_EFFECTS`, it uses
additive mode regardless of `Parameter2`.

**Disc evidence**: the BG2 demo KEY indexes zero ITM/SPL/EFF resources; all
effect-bearing content is six loose override files, and the whole-disc
census of opcode 173 is **exactly three records** — one in each of
`VAMPREG/VAMPREG1/VAMPREG2.ITM`'s equipping block (demo index 8; BG2:EE index
29/34/34, measured 2026-12-14; the block lies outside
`[featuresOffset, extHeadersOffset)` for rings), all
`p1=100 p2=0 timing=INSTANT_WHILE_EQUIPPED(2) duration=0` → poison-immune
rings, proven end-to-end (equip → RESISTPOISON 100 → 0 poison damage) by the
sim-era fixture recorded in [the item archive](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/item-sim-and-host-views.md).
The live `itm-decode.test.js` covers the equipping-block decode and
`boot-equipping.test.js:89–102` the real-disc equip → unequip queue. Opcode 25 and 11
have zero users in the demo. `fxopcodes.test.js` covers the live port with
synthetic effect records.

Ported, as in §6: the poisoned portrait icon (`:1940` third arg,
`addPortraitIcon` in the poison handlers) and `Timers.checkHP`-style spawn
suppression (`Actor.js:4201–4209`); PERCENT exhaustion returns `FX_ABORT` (`FXOpcodes.cpp:1973`), which the
engine's `EffectQueue` tombstones as upstream does; ENVENOM applies a
Constitution-modifier copy of itself directly. The
`STAT_SET(IE_HELD)` / `STATE_SET` pairs write the actor's stats directly.
