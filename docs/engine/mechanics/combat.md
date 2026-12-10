# 3. Combat and survival

[Gameplay index](index.md)

## From attack order to swing

An Attack action resolves its target, walks to weapon reach when needed,
and resumes the attack when close enough. The ITM header's range
contributes `range + 1` feet and the reach calculation accounts for the
actors' footprints. One persistent Attack action serves manual orders
and authored AI alike. Equipped weapon headers supply speed,
reach, THAC0 bonus, and damage dice. With no weapon the port uses a
1d2 fist fallback. `core/GameScript/GSUtils.cpp:1638–1641`,
`core/Inventory.cpp:1515`, `core/Scriptable/Actor.cpp:7125–7133,7670–7672`.
[Attack action and reach](../specs/bcs-interpreter.md#12-weapon-reach-and-the-attackcore-walk-or-swing-round-65-landed)

APR is stored doubled. CRE import doubles the raw byte and subtracts
11 when the result exceeds 10. Each round flips a per-actor bit and
computes `(APR + bit) >> 1`, giving two swings in the first round and
one in the next for doubled APR 3. A true zero-APR actor gets zero
swings. Haste can alter the doubled value after normal stat modifiers.
The engine runs GemRB's own schedule: a round lasts
`ATTACK_ROUND` from the game's ini (`core/Core.js`, `ATTACK_ROUND` →
`DURATION`; BG2:EE ships **100** ticks, 6.7 s at 15 Hz), the first swing
waits for the initiative delay. It uses
`attack_round_size × speed factor / (attacksperround × 10)`, with the
unsigned product narrowed before division. Weapon speed plus its
bonus floors at zero before the luck-adjusted roll is added. The
resulting speed factor is clamped to 0–10.
Later swings add `round_size / attacksperround`.
IWD2 dual wielding adds a single off-hand swing, assigned at the end
of the round (`Actor.cpp:6694–6707,7424–7439,7455–7486`).
Monk unarmed APR is
`GetMonkBonus(0, level, actor)` — class levels divided by the
`clswpbon` `UNARMED_DIVISOR`, capped at 6 (`core/GameData.js:1566–1594`;
`GameData.cpp:820–858`).
`plugins/CREImporter/CREImporter.cpp:1302–1305`,
`core/Scriptable/Actor.cpp:2837–2855,6689–6712,6814–6849,7455–7486`.
[APR and Haste details](../specs/stat-mods.md#reversetohit-and-the-thac0apr-import-round-45)

## Hit roll and defense

1. Roll a d20 with `LuckyRoll`. Luck shifts ordinary results,
   preserves natural extremes, and cannot promote an ordinary result
   to 20.
2. A natural 20 connects, and any critical roll at or above the attack
   dice sides does (`criticalroll >= attackRollDiceSides`). Immobilized
   or sleeping targets auto-hit even on a 1. Otherwise a natural 1
   misses, and the BG2 threshold is strictly
   `d20 + rollMod > (ReverseToHit ? THAC0 : defense)` — a roll that
   ties the defense misses. That non-critical half is one named function
   (`resolveNonCriticalAttack`, `Actor.js`), pinned at the tie, tie+1,
   natural 1, the immobile autohit and the `ReverseToHit` branch
   (`r2210-attack-hit-law.test.js`; `Actor.cpp:7561–7575`).
3. Effective THAC0 subtracts the weapon's hit bonus, the opcode 54
   bonus, and a Strength hit bonus when the weapon flags allow it.
   Lower THAC0 is better for the attacker. Lower AC is better for the
   defender.
4. Defense includes AC, the applicable damage-type AC adjustment and
   DEX contribution. Bypass ignores the deflection bucket. The
   upstream invisibility branch adds 4 to the invisible target's
   defense value in this formula. An invisible melee attacker with
   sufficient backstab multiplier can deny the victim's DEX AC, as
   described in the defense spec.

For example, effective THAC0 17 and defense 5 require an ordinary roll
of 13 or higher. A 12 sums to 17 and misses. Critical handling is the
ported one: the `CriticalMissModifier` effect raises the fumble
threshold, immunity/protection/helmet-aversion effects clear the
critical on the damage side, and `EXTSTATE_EYE_SWORD` strips the
critical, forces a miss and burns a `SevenEyes` charge
(`Actor.js:8230–8265`; `Actor.cpp:7561–7600,9674–9691`). Weapon
specialisation and style bonuses are live: `weapprof` stars feed the
specialisation table and `stylbonu.2da` gives the style AC and damage
(`core/GameData.js:1228–1232`; `GameData.cpp:858–875`). Melee backstab
applies its multiplier from an invisible attacker (`Actor.js:4779`;
`Actor.cpp:4781–4949`).
`core/Scriptable/Actor.cpp:7162–7300,7530–7574,10866–10919`.
[Defense, stat buckets, and invisibility](../specs/stat-mods.md#getdefense-decoded--invisibility-dexac-and-the-deflection-bucket-round-56) ·
[Hit-law pin](../../../packages/engine/test/r2210-attack-hit-law.test.js)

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

Ranged attacks go through the ported projectile system: `UseItem`
launches the missile (`Projectile`, `core/Projectile.js`), the map
carries it (`Map.addProjectile`), and the attack pass runs on impact
with the same hit comparison as melee. Launcher/ammunition selection
and consumption follow the item's extended headers, ranged modifiers
are the ITM's own, and the travel law (speed, area of effect, traps,
dormant projectiles written into a save) is the one in
[Projectile behavior](../specs/projectiles.md).
[Combat tests](../../../packages/engine/test/r1340-combat-ee.test.js)

Lethal ordinary damage runs `Actor::Die` in full: the `REALLYDIED`
once-only guard, kill credit and the party XP split, morale and
reputation side effects, the death animation and the removal from the
search map (`core/Scriptable/Actor.js:4815`+; `Actor.cpp:5613–5722`).
Chunky deaths, the fallen-party overlay and the game-over path follow
the same law.
Healing, poisons, regeneration, and their timings are covered under
[effects](magic.md#effects-stats-and-duration). Inn rest is a separate
[recovery path](commerce.md#rooms-and-rest).
`core/Scriptable/Actor.cpp:5613–5722`.
[Combat test](../../../packages/engine/test/r1340-combat-ee.test.js) ·
[Weapon dice and bonuses](../specs/equipment-effects.md#10-weapon-dice-and-bonuses--the-itm-extended-header)
