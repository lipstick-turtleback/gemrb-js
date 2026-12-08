# 3. Combat and survival

[Gameplay index](index.md)

## From attack order to swing

An Attack action resolves its target, walks to weapon reach when needed,
and resumes the attack when close enough. The ITM header's range
contributes `range + 1` feet and the reach calculation accounts for the
actors' footprints. The sim reuses its persistent Attack action for
manual orders and authored AI. Equipped weapon headers supply speed,
reach, THAC0 bonus, and damage dice. With no weapon the port uses a
1d2 fist fallback. `core/GameScript/GSUtils.cpp:1638–1641`,
`core/Inventory.cpp:1515`, `core/Scriptable/Actor.cpp:7125–7133,7670–7672`.
[Attack action and reach](../specs/bcs-interpreter.md#12-weapon-reach-and-the-attackcore-walk-or-swing-round-65-landed)

APR is stored doubled. CRE import doubles the raw byte and subtracts
11 when the result exceeds 10. Each round flips a per-actor bit and
computes `(APR + bit) >> 1`, giving two swings in the first round and
one in the next for doubled APR 3. A true zero-APR actor gets zero
swings. Haste can alter the doubled value after normal stat modifiers.
GemRB uses weapon speed, speed bonuses and a luck-adjusted roll for
the first swing's delay, then schedules subsequent swings at
`round_size / attacks_this_round` intervals. The sim batches the
swings once per 60 GameTime ticks. It omits the individual initiative
delays and dual-wield and monk APR bonuses.
`plugins/CREImporter/CREImporter.cpp:1302–1305`,
`core/Scriptable/Actor.cpp:2837–2855,6689–6712,6814–6849,7455–7486`.
[APR and Haste details](../specs/stat-mods.md#reversetohit-and-the-thac0apr-import-round-45)

## Hit roll and defense

1. Roll a d20 with `LuckyRoll`. Luck shifts ordinary results,
   preserves natural extremes, and cannot promote an ordinary result
   to 20.
2. In the sim, a natural 20 connects. Immobilized or sleeping targets
   auto-hit even on a 1. Otherwise a natural 1 misses, and the BG2
   threshold is strictly `d20 + defense > effective THAC0`.
3. Effective THAC0 in the sim subtracts the weapon's hit bonus, opcode
   54 bonus, and a Strength hit bonus when the weapon flags allow it.
   Lower THAC0 is better for the attacker. Lower AC is better for the
   defender.
4. Defense includes AC, the applicable damage-type AC adjustment and
   DEX contribution. Bypass ignores the deflection bucket. The
   upstream invisibility branch adds 4 to the invisible target's
   defense value in this formula. An invisible melee attacker with
   sufficient backstab multiplier can deny the victim's DEX AC, as
   described in the defense spec.

For example, effective THAC0 17 and defense 5 require an ordinary roll
of 13 or higher. A 12 sums to 17 and misses. Natural-20 success in the
sim does not model GemRB's full critical-hit handling, which includes
equipment and effect rules. Weapon specialization, style bonuses, and
full backstab damage are further port gaps.
`core/Scriptable/Actor.cpp:7162–7300,7530–7574,10866–10919`.
[Defense, stat buckets, and invisibility](../specs/stat-mods.md#getdefense-decoded--invisibility-dexac-and-the-deflection-bucket-round-56) ·
[Defense tests](../../../_archive_/sim/test/defense.test.js)

## Damage, ranged attacks, and recovery

A melee hit rolls the weapon dice and adds its flat bonus. The
Strength damage column applies to eligible weapon flags. A valid
alternate dice header can replace the dice and weapon bonus against
`MC_LARGE_CREATURE`. Luck can modify individual damage dice.
The shared damage routine converts weapon damage type, applies the
`dmginfo.2da` resistance mapping, and writes HP. A resistance of
100% can absorb damage, and the supported over-100% rule can heal
from it. A lethal stunning hit can leave a living, sleeping target
at 1 HP. `core/Scriptable/Actor.cpp:4438–4454,7548–7558,7675–7689,9888`.
[Damage types and resistances](../specs/stat-mods.md#damage-type-resistances-ops-2731-8489--dmginfo2da) ·
[Stunning damage](../specs/stat-mods.md#sleep-on-fists-lethal-stunning-damage--statehelpless-39-round-54)

The browser's ranged path uses a reach heuristic to launch a
projectile, then applies the attack pass on impact. This is a playable
approximation. Launcher/ammunition selection, consumption, ranged
attack modifiers, and full projectile-hit timing need their own port.
[Ranged attack dispatch](../../../_archive_/sim/src/script-actions.js#L556) ·
[Projectile behavior](../specs/projectiles.md)

Actors with lethal ordinary damage enter the sim's death state and
stop acting. Scripted rewards can grant XP independently. GemRB's
`Actor::Die` also has kill credit, XP, morale, and reputation side
effects; that full chain is outside the current combat port. The
browser can show the fallen party overlay, then restart or reload.
Healing, poisons, regeneration, and their timings are covered under
[effects](magic.md#effects-stats-and-duration). Inn rest is a separate
[recovery path](commerce.md#rooms-and-rest).
`core/Scriptable/Actor.cpp:5613–5722`.
[Combat tests](../../../_archive_/sim/test/combat.test.js) ·
[Weapon dice and bonuses](../specs/equipment-effects.md#10-weapon-dice-and-bonuses--the-itm-extended-header)
