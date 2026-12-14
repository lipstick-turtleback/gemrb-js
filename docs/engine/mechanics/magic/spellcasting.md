# 4. Spells, saving throws, and effects

[Gameplay index](../index.md) · [Executable tests](../../../tests/magic/spellcasting.test.js) · [Cast-time pin](../../../tests/magic/spellcasting.cast.test.js) · [Save arithmetic](../../../tests/magic/spellcasting.saves.test.js) · [Casting time](casting-time.md) · [Effects](effects.md)

## Learning, preparing, and spending spells

**GemRB.** Known spells, available spell slots by book and level, and
individual memorized copies are separate state. Preparing a spell
adds a copy to its page if the slot limit permits it. The copy's
usable flag controls whether it can be cast. Casting with depletion
spends a usable copy. Sorcerer-style books also spend the shared
level pool. Rest recharges prepared copies and rebuilds spontaneous
memory. Arcane spell selection, priest access, and learning from
scrolls have different eligibility paths. `core/Spellbook.cpp:281–301,459–495,746–763,853–869`,
`GUIScripts/Spellbook.py:515–675,706–775,860–896`.

**grb-js.** `core/Spellbook.js` is the ported spellbook: known spells,
the per-book/level memorization pages and the individual memorized copies
are separate state, `memorizeSpell` respects the slot limit, and
`haveSpell(resref, flags)` walks the memorized copies — a copy whose usable
flag is clear does not count, and `HS_DEPLETE` spends it (the "does
`HaveSpell` ignore the flag" question this page used to raise is answered by
the flag argument itself, `core/Spellbook.js:389–406`; `Spellbook.cpp:281–301`).
Casting depletes through the same code (`depleteSpell`, sorcerer level
pools included), and rest recharges memorized copies and rebuilds
spontaneous memory (`core/Rest.js`). Scroll learning, priest access and
the class/kit eligibility paths are the GUIScripts side
(`GUIScripts/Spellbook.js`, `Spellbook.py:515–675,706–775,860–896`).
[CRE spell records](../resources/cre-v1.md#4-section-entries) ·
[Scroll-scribing pin](../../../../packages/engine/test/r2208-scroll-scribing.test.js) ·
[Casting code](../../../../packages/engine/src/core/Scriptable/Scriptable.js)

## Script casting and impact

A spell action resolves a resource from its numeric spell identifier
or explicit resref, selects the extended header for caster level,
and may walk into range. GemRB's cast time is one `if`, not a clamp of a
single expression:

```
ct = header->CastingTime                          # Scriptable.cpp:1360
if actor:
    fx  = fxqueue.HasEffectWithParam(CastingSpeedModifier, 2)
    max = fx ? fx->Parameter1 : 1000              # :1366–1368
    if max < 10 and ct > max: ct = max            # cap arm: mental speed skipped
    else:                     ct -= Modified[IE_MENTALSPEED]   # :1373
    ct = clamp(ct, 0, 10)                         # :1375
ticks = ct * round_size / 10                      # :1379, integer division
```

Two independent knobs. `Parameter2 == 2` only _selects_ the
`CastingSpeedModifier` record — it is the mod type the handler also passes to
`NewStat`, so that one record both rewrites `IE_MENTALSPEED` and caps the cast
time at `Parameter1` (`FXOpcodes.cpp:5557–5563`; see
[casting time](casting-time.md)). **`Parameter1` is the cap**, and the cap
applies solely while it is below 10 and below the header time — and when it
does, mental speed is not subtracted at all. Otherwise `IE_MENTALSPEED` is
subtracted, so a negative value _lengthens_ the cast. Instant variants skip
the countdown (`duration = 0`, `:1380–1382`). The port implements both arms
(`core/Scriptable/Scriptable.js:1250–1310`; `Scriptable.cpp:1346–1390`), and
[`spellcasting.cast.test.js`](../../../tests/magic/spellcasting.cast.test.js)
pins the branch as a vector: `4 / mental 2 → 18`, `4 / mental −3 → 63`,
`4 + cap 2 / mental 3 → 18` (not 9), `4 + cap 12 / mental 1 → 27`, and the
clamp at `40 → 90`.
`round_size` is the game's own ini value: **90** ticks on BG2:EE (`round_sec`
6 at 15 Hz, `Interface.h:98–106`), so a casting time of N ≤ 10 is N × 9 ticks.
Depleting script casts spend the copy through the spellbook
(`directlyCastSpell(..., deplete)`, `boot.js:5137`), and dead-magic, indoor
restrictions, silence and concentration run through the same
`CanCast`/`SpellCore` gates as the GUI. `core/Spell.cpp:62–75`,
`core/GameScript/GSUtils.cpp:2236–2403`,
`core/Scriptable/Scriptable.cpp:1100–1169,1346–1390`.

`SpellResRef` is the cast's identity and it outlives the action that set it:
`SpellCore` writes it when the action starts (`GSUtils.cpp:2262,2421`),
`SpellCast` reads it to fetch and copy the cached spell (`:1348`), and
`ResetCastingState` (`:930–939`) clears it — together with `SpellHeader = -1`,
the stored target/point and the wild-surge mods — from `CastSpellEnd` and
`CastSpellPointEnd`, on the success path and the early return alike
(`:978,1018,1056,1095`). Anything that reads the ref during the countdown (the
disruption check, op 146's save/restore) sees the in-flight spell, which is why
both of those save and restore it rather than assuming a value.
[Casting-time spec](casting-time.md)

GemRB delivers the cast through a projectile, including an
invisible default where required. Self-targeted effects go to the
caster at cast end. Other payload effects go to the target at
impact. The port supports direct and point projectiles, follows
moving targets, and expires an actor-target projectile if the actor
disappears. `Projectile` is the ported class: explode-on-overlap
(`CheckTrigger`), the secondary-target AOE pass over every actor in
radius, cone-shaped areas, area-extension projectiles with their cold
definitions, and the bam/aoe scale factor (`core/Projectile.js:1029,
:1104, :2101, :2231`). Area-target selection is `SpecialSpell.AreaTarget` (32,
`GameData.h:59`) at both click-to-cast gates — the hover/target-mode gate
(`GameControl.cpp:1470`) and the click gate (`:2368`), ported at
`core/GUI/GameControl.js:2428–2432` and `core/GUI/GameControl.js:2899–2901`.
`core/Spell.cpp:234–290`, `core/Projectile.cpp:411–517,555–646,1303–1355,1490–2044`.
[Projectile spec](projectiles.md) ·
[Ranged combat pin](../../../../packages/engine/test/r1340-combat-ee.test.js)

## Saving throws, probability, and resistance

SPL, ITM, and CRE effects use the same effect records. Effects in
an application share the probability roll. The five save-bit
positions are spell, breath, death, wands, and polymorph, in that
order. **On classic (2E) rules** each save uses its cached category d20 (`RollSaves`,
`Actor.cpp:3233–3241`) plus the effect's signed modifier and the defender's
Luck, a live `SaveVsSchoolModifier` record rewrites the sum by its `Parameter2`
mode — replace (1), scale by percent (2), or add (`AdjustSaveVsSchool`,
`:3244–3256`, called from `:3292`) — and it succeeds when the sum **reaches** the
category's saving throw stat (`ret >= GetStat(savingThrows[type])`, `:3301`;
the table is `:3276`). The school rewrite is the one term that also runs under
3E rules, on `roll + save + modifier` against `10 + spell level + effect save
bonus` (`:3388` applies the record, `:3323` builds the DC, `:3390` compares); the
Luck term and the table comparison are 2E-only, which is why an IWD2 game reads
the same stat as a _bonus_ and the classic game as a _limit_ (`:3273–3275`). Before that, the modifier already carries the
school terms: `SavingThrowBonus` plus the defender's `SpellResistance`
record for this school, plus the `ACVsCreatureType` bonus against this
caster, minus the caster's `SpellFocus` bonus for the same school, and the
specialist-mage ±2 pair (`EffectQueue.cpp:1002–1015`). For a
multi-bit effect the first successful category is enough. A save normally
drops the effect. The save-for-half and fail-for-half flags have separate
behavior (halve `Parameter1`, or drop it on a successful save; an IWD2
thief/monk evades for nothing) and are absent from the sampled classic BG2
effects. Typed damage resistance is applied by the damage path.
`core/EffectQueue.cpp:659–664,994–1076`,
`core/Scriptable/Actor.cpp:3233–3312`.
[Saving throw details](../combat/saving-throws.md) ·
[Resistance and damage types](../combat/attack-resolution.md#damage-ranged-attacks-and-recovery)

## Effects, stats, and duration

An opcode supplies the behavior. Timing modes govern when it
starts, whether it is stored, and when it expires. On refresh the
actor rebuilds modified stats from base stats and reapplies live
effects. Expiry or unequipping removes the source from that
calculation. Effects that permanently change the base use the
opcode's own write rules. The effect queue also distinguishes
single-application effects from recurring effects and can remove
a record explicitly. `core/EffectQueue.cpp:1127–1280`,
`core/Scriptable/Actor.cpp:2740–2855`.
[Timing and persistence](effects.md) ·
[Stat stacks and states](../characters/stat-modifiers.md)

| Family                                 | Implemented behavior and detailed reference                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Damage, healing, AC, and hit modifiers | Shared damage path, HP changes, opcode 0 AC and damage-type buckets, opcode 54 to-hit stack, and several stat and resistance modifiers. [Equipment effects](../items/equipment-effects.md) · [Stat mods](../characters/stat-modifiers.md)                                                                                                           |
| Haste, slow, hold, and unconsciousness | Haste APR recalculation and movement modifiers, caster hold for the Radiant Mephit, and sleep/helplessness from stunning damage. [State mods](../characters/stat-modifiers.md) · [Casting pause](effects.md#radiant-mephit-casting-pause)                                                                                                           |
| Poison, cures, and regeneration        | Poison's modulo gate, deduplication, poison resistance and cure, opcode 98 regeneration cadence, and Constitution regeneration when the table exists. [Poison](../items/equipment-effects.md#11-opcode-25--statepoisoned-fx_set_poisoned_state) · [Regeneration](../items/equipment-effects.md#6-opcode-98--regeneration-fx_set_regenerating_state) |
| Opening cutscene effects               | Position-aware Dimension Door, IDS-gated Disintegrate, spell hit visuals, and PlaySound are exercised in the opening slice. [Opening effects](effects.md#opening-effects-on-the-bg2-demo-disc)                                                                                                                                                      |

The supported opcode set lives in the
[handler registry](../../../../packages/engine/src/plugins/FXOpcodes/handlers.js).
A decoded effect is only executable when it has a handler. Specialist
save modifiers, full spell-defense and dispel interactions, area
projectiles, and broad retail spell coverage are tracked in
[remaining coverage](../verification/migration-map.md).

The save arithmetic of §"Saving throws, probability, and resistance" is pinned
by [`spellcasting.saves.test.js`](../../../tests/magic/spellcasting.saves.test.js)
through the real `Actor.getSavingThrow`: the 2E sum with its Luck term and the
`>=` comparison, all three `AdjustSaveVsSchool` modes (and its per-school
targeting), and the 3E arm that keeps the school rewrite but drops Luck and the
table.
