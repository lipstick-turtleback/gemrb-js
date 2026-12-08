# 4. Spells, saving throws, and effects

[Gameplay index](index.md)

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

**grb-js.** The CRE codec preserves known, memorization-page, and
memorized records. The browser lists known spells and displays
memorized markers. Its spellbook and target picker call
`castSpellNow`, which applies the SPL payload directly at the caster's
level with no slot expenditure, cast countdown, or projectile
flight. The BCS `HaveSpell` binding currently accepts a matching
known or memorized record regardless of its usable flag. GemRB's
`HaveSpell` checks for a usable memorized copy. Learning and
memorization management, spell depletion, and rest recharge are
open. [CRE spell records](../specs/cre-format.md#4-section-entries) ·
[Spellbook trigger tests](../../../_archive_/sim/test/have-spell.test.js) ·
[Current casting code](../../../_archive_/sim/src/spells.js)

## Script casting and impact

A spell action resolves a resource from its numeric spell identifier
or explicit resref, selects the extended header for caster level,
and may walk into range. GemRB's cast time in logical ticks is
`clamp(header time − mental speed, 0, 10) × round size / 10`, with
instant variants skipping the countdown. The script port includes
blocking actor- and point-target actions, force/instant flags, and
cast-end trigger bookkeeping. The port uses a fixed 60-tick
casting round and omits mental speed.
Normal depleting script casts are refused while the spellbook model
is absent. Dead-magic, indoor restrictions, silence, concentration,
and aura need fuller parity. `core/Spell.cpp:62–75`,
`core/GameScript/GSUtils.cpp:2236–2403`,
`core/Scriptable/Scriptable.cpp:1100–1169,1346–1390`.
[Script casting tests](../../../_archive_/sim/test/spell-casting.test.js)

GemRB delivers the cast through a projectile, including an
invisible default where required. Self-targeted effects go to the
caster at cast end. Other payload effects go to the target at
impact. The port supports direct and point projectiles, follows
moving targets, and expires an actor-target projectile if the actor
disappears. An area-extension projectile or cold definition can
fall back to direct application in grb-js. Persistent clouds, area
detonation, cones, recurring hits, and bounces are important gaps
for full spell fidelity. `core/Spell.cpp:234–290`,
`core/Projectile.cpp:411–517,555–646,1303–1355,1490–2044`.
[Projectile spec](../specs/projectiles.md) ·
[Projectile tests](../../../_archive_/sim/test/projectiles.test.js)

## Saving throws, probability, and resistance

SPL, ITM, and CRE effects use the same effect records. Effects in
an application share the probability roll. The five save-bit
positions are spell, breath, death, wands, and polymorph, in that
order. Each save uses its cached category d20 plus the effect's
signed modifier and the defender's Luck. It succeeds when the sum
reaches the category's saving throw stat. For a multi-bit effect,
the first successful category is enough. A save normally drops the
effect. The save-for-half and fail-for-half flags have separate
behavior and are absent from the sampled classic BG2 effects.
Typed damage resistance is applied by the damage path.
`core/EffectQueue.cpp:659–664,994–1076`,
`core/Scriptable/Actor.cpp:3233–3312`.
[Saving throw details](../specs/saving-throws.md) ·
[Resistance and damage types](combat.md#damage-ranged-attacks-and-recovery)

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
[Timing and persistence](../specs/effects.md) ·
[Stat stacks and states](../specs/stat-mods.md)

| Family                                 | Implemented behavior and detailed reference                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Damage, healing, AC, and hit modifiers | Shared damage path, HP changes, opcode 0 AC and damage-type buckets, opcode 54 to-hit stack, and several stat and resistance modifiers. [Equipment effects](../specs/equipment-effects.md) · [Stat mods](../specs/stat-mods.md)                                                                                                                     |
| Haste, slow, hold, and unconsciousness | Haste APR recalculation and movement modifiers, caster hold for the Radiant Mephit, and sleep/helplessness from stunning damage. [State mods](../specs/stat-mods.md) · [Casting pause](../specs/effects.md#radiant-mephit-casting-pause)                                                                                                            |
| Poison, cures, and regeneration        | Poison's modulo gate, deduplication, poison resistance and cure, opcode 98 regeneration cadence, and Constitution regeneration when the table exists. [Poison](../specs/equipment-effects.md#11-opcode-25--statepoisoned-fx_set_poisoned_state) · [Regeneration](../specs/equipment-effects.md#6-opcode-98--regeneration-fx_set_regenerating_state) |
| Opening cutscene effects               | Position-aware Dimension Door, IDS-gated Disintegrate, spell hit visuals, and PlaySound are exercised in the opening slice. [Opening effects](../specs/effects.md#opening-effects-on-the-bg2-demo-disc)                                                                                                                                             |

The supported opcode set lives in the [handler registry](../../../_archive_/sim/src/spells.js).
A decoded effect is only executable when it has a handler. Specialist
save modifiers, full spell-defense and dispel interactions, area
projectiles, and broad retail spell coverage are tracked in
[remaining coverage](coverage.md).
