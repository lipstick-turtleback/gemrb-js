# Casting, protections and effects

[Review and evidence labels](README.md) · BG2:EE draft 0.1.0 · Chapters 18–22

## 18. Spellcasting

> **GemRB.js review — Aligned.** [Casting](../../mechanics/magic/spellcasting.md) selects a header and accounts for mental speed. With zero adjustment, casting time 5 takes 45 ticks on the 90-tick round. Compare an instant cast, then check depletion and projectile impact independently. A scheduled cast alone proves neither.

**Source draft**

### Spell model

A spell resource contains type, school, secondary type, flags, extended ability headers and effects. Select the appropriate extended header for caster level using the resource's required-level fields and original selection rules. Spellbook level, caster level, effect Power and header minimum level are distinct. Read known/memorized spells from CRE; spontaneous casters use pool semantics rather than memorizing each cast separately. Load MXSPLxxx and related known-spell tables. Priest WIS bonus slots and specialist restrictions are class-dependent.

### Action lifecycle [D]

```js
function beginCast(actor, spell, target, ctx) {
  const ability = ctx.selectSpellHeader(spell, actor.casterLevel(spell));
  ctx.validateCasting(actor, ability, target);
  return ctx.scheduleCast({ actor, spell, ability, target });
}
```

Validate silence, incapacitation, target type/range, line of sight, available spell charge and aura. Casting time uses a scale where a value of 10 nominally spans a round; modifiers may reduce or cap it (opcode 189). A normal caster cannot freely issue multiple ordinary casts per personal round; aura cleansing (opcode 188) changes that. Distinguish cast start, interruption, release, resource expenditure, aura use, projectile arrival and effect resolution. Script commands that force spells may bypass different checks and must not share an unconditional player-cast path.

### Tests and probes

- Select highest eligible header in synthetic sorted levels 1,5,10 at caster levels 1,7,10; test actual header ordering and ties.
- Memorized slot must not be cast twice without recovery; innate and item charges must use appropriate stores.
- Probe whether failed start, damage interruption, movement cancellation, target disappearance, silence after start and miscast consume slots/aura.
- Test Stoneskin preventing physical HP loss during casting, zero casting time, Improved Alacrity, sequencer/contingency, wild surge, spell failure, polymorph restrictions and dead caster projectile flight.
- Verify spell learning chance, scroll consumption and school limits using INT and difficulty; separate known spells from available slots.

### References and inspection targets

- [MXSPLWIZ.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/mxsplwiz.htm)
- [MXSPLPRS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/mxsplprs.htm)
- [MXSPLWIS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/mxsplwis.htm)
- [SPLSRCKN.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/splsrckn.htm)
- [CONCENTR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/concentr.htm)
- [WILDMAG.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wildmag.htm)
- [MSCHOOL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/mschool.htm)
- [MSECTYPE.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/msectype.htm)
- [SPL format](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/spl_v1.htm)
- [Casting/aura opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [Spellcasting reference](https://sorcerers.net/Games/BG2/SpellsReference/GeneralSpellInfo.htm)

## 19. Spell protection resolution

> **GemRB.js review — Partial.** [EffectQueue.checkType](../../../../packages/engine/src/core/EffectQueue.js) checks immunities and spell trap before bounce (EffectQueue.cpp:774–949). Test a matching immunity plus reflection and record which charge changed. The table names useful defenses but does not determine the winner or the later per-effect saves.

**Source draft**

### Design

Represent each delivered ability as an envelope carrying resource, caster, target, projectile, school, secondary type, source flags and a list of effect instances. Keep effect-level Power and target mode; a spell may contain effects with different power values. This is necessary because some immunity mechanisms reject an entire delivery and others evaluate each effect independently.

| Protection family       | State and output                                                       |
| ----------------------- | ---------------------------------------------------------------------- |
| Spell turning           | Redirect eligible delivery; track remaining capacity                   |
| Spell deflection/trap   | Absorb eligible delivery; track capacity and restoration if applicable |
| School/secondary type   | Filter according to source metadata                                    |
| Globe/power immunity    | Reject relevant effect Power                                           |
| Spell/resource immunity | Match parent or explicit resource as opcode specifies                  |
| Spell Shield            | Intercept eligible protection-removal attack; consume state            |
| MR and saves            | Apply probability/threshold checks when permitted                      |

```js
function routeDelivery(envelope, ctx) {
  return ctx.protectionProfile.resolve(envelope, ctx);
}
```

Avoid inventing one universal ordering from spell descriptions. Projectiles and effect target modes can set flags bypassing some turning/deflection mechanics (EFF V2 bit 2; see source). Reflection must preserve required attribution and have a termination policy; verify actual EE behavior against opposing turn effects. Protection removal (Breach, Pierce Magic, Ruby Ray, Spellstrike, Dispel Magic) is content-driven; use their actual SPL headers and opcodes rather than name-based switches. Dispel uses source/caster level and flags, not necessarily every active effect.

### Probe matrix

Construct a small caster/target pair with each defense alone, then pairs of defenses. Cast single-target Magic Missile, multi-target area spell, different Power effects, self-targeted AoE, targeted Breach and actual spell-removal resources. Record resource identity, eligible effects, consumed protection levels, redirected target, HP and remaining effects. Include no-save/no-MR spells. Test repeated effects from one ability, secondary projectile, reflected spell against reflector, school protection versus MagicAttack secondary type and save/load of charges. Exact ordering and capacity arithmetic are release blockers for a strict compatibility engine [P].

### References and inspection targets

- [EE protection opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [EFF V2 delivery flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [SPL resource fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/spl_v1.htm)
- [Projectile V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/pro_v1.htm)
- [Effect queue comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/EffectQueue.cpp)

## 20. Effect processing

> **GemRB.js review — Partial.** The draft’s single-effect sketch hides shared state. [AddAllEffects](../../mechanics/combat/saving-throws.md) draws once on 0–99 for the application. With a fixed draw of 49, ordinary inclusive ranges (EffectQueue.cpp:737–744) 0–49 and 49–99 both admit it. Compare with 50. Refreshing an already admitted effect must not repeat initial damage.

**Source draft**

### Normalized representation [D]

Retain raw V1/V2 fields plus runtime metadata. Do not lose unsigned masks, signed parameters, Power, saving modifier, probability range, resource keys or Special. Use a unique effect instance ID and separate parent resource and parent cast IDs. Source object and original caster differ after reflection or delayed delivery.

```js
// Pseudocode contract, not original EE source.
function deliver(effect, target, context) {
  const instance = context.normalize(effect, target);
  const decision = context.profile.admit(instance, target);
  if (!decision.allowed) return decision;
  return context.timing.enqueueOrExecute(instance, target);
}
```

The admission dispatcher owns target expansion, probability, immunity, resistance, save and delivery-specific checks. Apply handlers in documented resource order, preserving exceptions for target modes and nested EFF application. Do not automatically retest MR or saves when a durable stat modifier is replayed. Handler contract: admit/execute once, contribute derived stats, optional periodic update, optional expiry cleanup. A timed stat modifier is not a periodic additive effect. For nested casts/EFFs, distinguish inherited context from new rolls and new source semantics.

### Runtime safety [D]

Use explicit recursion and event budgets with diagnostics; hitting a budget is unsupported behavior, not successful effect execution. Unknown opcodes are preserved and surfaced, not silently mapped to a similar effect. Separate visual handlers from gameplay mutation but preserve visual timing events for UI. Recompute affected derived stats before any subsequent effect that depends on them, according to verified ordering.

### Tests

- Persistent +2 stat effect applied once and rebuilt 100 times -> +2, not +200.
- Instantaneous 5 HP damage -> one HP mutation, no damage on save reload.
- Ordered stat setter then damage using that stat -> verify observed ordering.
- Test probability and saving sharing, nested EFF, delayed death, conditional periodic cast, target group expansion, dispel of pending effects and unknown opcode logging. Compare to opcode-specific references, not a generic universal queue algorithm.

### References and inspection targets

- [EFF V1 target order](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v1.htm)
- [EFF V2 fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [EE opcode catalog](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [GemRB effect queue](https://github.com/gemrb/gemrb/blob/master/gemrb/core/EffectQueue.cpp)
- [GemRB handlers](https://github.com/gemrb/gemrb/blob/master/gemrb/plugins/FXOpcodes/FXOpcodes.cpp)

## 21. Effect stacking

> **GemRB.js review — Partial.** The warning about source and opcode is sound. [Effect handling](../../mechanics/magic/spellcasting.md) depends on the handler. Compare two additive +2 effects with a setter and an addition in both orders, then reload. Neither the proposed key nor the listed equipment order establishes a general GemRB stacking rule.

**Source draft**

### Distinct mechanisms

Stacking can be cumulative, set-value, percentage, capped, max/min, bitwise, exclusive, source-keyed, or opcode-defined. Equipment usability restrictions are not the same as effect stacking. Two spells of the same name need not share an identity; use raw parent RESREF and native flags. Some effects replace others through explicit resource-removal opcodes. Do not deduplicate all effects by opcode or source name.

Documented reload ordering for equipment begins with helm, armor, offhand, then bracers/rings/accessories, cloak, primary and magical weapons, followed by active spell effects. Consult the IESDP ordering reference for the detailed slot sequence; verify EE-specific reload/area behavior. This order matters for setters and additive modifiers, but individual handlers may aggregate differently.

```js
function candidateStackKey(fx) {
  return `${fx.opcode}:${fx.special >>> 0}`;
}
```

This key is applicable only to effects using an explicitly supported stacking-ID mechanism. IESDP describes a limit-stacking flag (save flags bit 25) and stacking ID in Special for TobEx; do not enable this as an EE feature: in EE, save-flags bit 25 instead means ignore difficulty. Only a separate ToBEx profile may use the ToBEx stacking interpretation. In the documented mechanism, later matching effects are suspended, not duration-refreshed, and still expire at their original deadlines.

### Tests

- Two independent cumulative +2 effects -> +4 in a handler known to add.
- A +2 and set-to-18 applied in both orders: capture actual value and reloaded value.
- Same resource twice, different resources same opcode, same resource different caster, two identical equipped item copies.
- For a verified stacking-ID policy: effect A active [0,10), B suspended [2,12), B eligible only for last 2 ticks. Test distinct IDs and same ID across distinct opcodes.
- Probe repeated Haste, slow cancellation, Stoneskin reapplication, Bless/Chant, ability-setting items, critical modifiers, and removal by parent resource vs opcode.

### References and inspection targets

- [IESDP application order](https://gibberlings3.github.io/iesdp/appendices/effect_application_order.htm)
- [EFF V2 stacking field caveat](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [Opcode-specific behavior](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 22. Effect timing

> **GemRB.js review — Partial.** [EffectQueue.applyEffect](../../../../packages/engine/src/core/EffectQueue.js) marks a duration expired when its deadline is at or before game time. A delayed effect can instead activate at equality (EffectQueue.cpp:1127–1280). Compare ticks 19 and 20 for both cases and inspect the handler result. A single due predicate cannot specify cleanup.

**Source draft**

### Timing model

Do not treat duration as always seconds. Normalize according to timing mode, EFF version and whether duration is still resource-relative or already a runtime timestamp. Persist original mode and absolute deadline separately. IESDP describes base stat mutation by many permanent mode 1 effects versus attached permanent mode 9 effects that survive ordinary resurrection/cleanup. Mode 2 is equipment-linked, not a very long timer.

| Native mode | Basic intent (see EFF format for exact variants)         |
| ----------: | -------------------------------------------------------- |
|           0 | Limited duration                                         |
|           1 | Permanent, may change base and disappear                 |
|           2 | While equipped                                           |
|           3 | Delayed limited                                          |
|           4 | Delayed permanent                                        |
|           5 | Delayed while equipped                                   |
|           6 | Limited after duration                                   |
|           7 | Permanent after duration                                 |
|           8 | Equipped after duration                                  |
|           9 | Attached permanent                                       |
|          10 | Limited, ticks in applicable formats                     |
|        4096 | Absolute expiration representation in applicable V2 data |

Use the version-specific format reference as authority; not every mode is legal in every resource. Some handlers override timing or ignore duration. A one-shot damage or healing opcode is not necessarily repeated for every tick of a nonzero duration.

```js
function due(now, deadline) {
  return now >= deadline;
}
```

For V2 mode 4096 the >= expiration boundary is explicitly documented. For other modes this is a proposed scheduler [D]; activation and same-tick ordering still require testing. Periodic effects need their own cadence and elapsed-time policy. Delayed effects may transform mode upon activation; never repeatedly schedule them from zero.

### Fixtures and probes

- Timed stat starts at tick 10, expires at 20: proposed model active at 19, inactive at 20; confirm real boundary.
- Save at tick 15, restore -> preserve remaining 5, not full original lifetime.
- Unequip while-equipped effect -> remove contributions without deleting unrelated instance.
- Probe duration 0, mode 1 vs 9 death/resurrection, delayed modes, tick duration, area unload/reload, rest, Time Stop, and dispel before activation. Test periodic poison/regen exact first tick and last tick.

### References and inspection targets

- [EFF V2 timing field](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [EFF V1 timing field](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v1.htm)
- [IESDP timing modes](https://gibberlings3.github.io/iesdp/appendices/timing_modes.htm)
- [Timers](https://gibberlings3.github.io/iesdp/appendices/timers.htm)
