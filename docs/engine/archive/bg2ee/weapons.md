# Proficiencies, fighting styles and thief skills

[Review and evidence labels](README.md) · BG2:EE draft 0.1.0 · Chapters 14–17

## 14. Weapon proficiencies

> **GemRB.js review — Conflict.** Keep mastery and style separate. The claim that SPEED is ignored cannot guide this port. GemRB reads WSPECIAL column 2 into speed (Actor.cpp:7018–7023). Compare equal hit and damage rows with different speed values in [getCombatDetails](../../../../packages/engine/src/core/Scriptable/Actor.js). The printed rank values require matching installation data.

**Source draft**

### Data-driven progression

Map ITM proficiency code to WEAPPROF entry, and CRE native proficiency slots to normalized rank. WEAPPROF determines class/kit maximum; PROFS/PROFSMAX govern advancement limits. Do not enforce player-creation limits on existing scripted creatures or temporary changes. Use WSPATCK for APR and WSPECIAL for hit/damage bonuses. STYLBONU defines style benefits and penalties, not individual weapon mastery.

Default BG2:EE ordinary WSPECIAL hit/damage pairs:

| Rank | Hit | Damage |
| ---: | --: | -----: |
|    0 |   0 |      0 |
|    1 |   0 |      0 |
|    2 |   1 |      2 |
|    3 |   3 |      3 |
|    4 |   3 |      4 |
|    5 |   3 |      5 |

Untrained class penalty is additional. The SPEED values at ranks 4 and 5 are documented as ignored by the engine; preserve table values and expose a strict-compatibility policy rather than silently applying them.

```js
function bonuses(weapon, actor, rules) {
  const rank = actor.derived.proficiencies[weapon.proficiency] ?? 0;
  const row = rules.wspecial(rank);
  return { hit: row.hit - (rank === 0 ? rules.untrainedPenalty(actor) : 0), damage: row.damage };
}
```

Single-weapon style grants AC −1/−2 at ranks 1/2 and extends critical range by one at either rank. Two-handed style grants +1 damage, speed −2/−4 and critical range +1 at ranks 1/2. Sword-and-shield style grants missile AC −2/−4. IESDP notes the first three styles ignore fists, two-weapon style ignores the magical weapon slot, and all styles ignore ranged weapons. Style selection depends on equipped weapon and shield/offhand state. It is not a permanent buff regardless of loadout. Class eligibility for APR specialization is separate from ability to assign two points. Test kit restrictions and dual-class reactivation.

### Fixtures

- Rank 3 -> +3 hit, +3 damage; rank 5 -> +3/+5.
- Rank 0 -> zero table hit/damage, then appropriate class penalty.
- Swap from longsword to axe; use axe rank, not last active rank.
- Test high mastery speed, illegal rank imported via CRE, temporary proficiency effects, shield with one-handed style, ranged weapon styles and weapon-specific proficiency overrides.

### References and inspection targets

- [WEAPPROF.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/weapprof.htm)
- [PROFS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/profs.htm)
- [PROFSMAX.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/profsmax.htm)
- [WSPECIAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [WSPATCK.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspatck.htm)
- [STYLBONU.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/stylbonu.htm)
- [ITM proficiency](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)

## 15. Dual wielding

> **GemRB.js review — Conflict.** In the second-edition branch GemRB alternates equipped hands by attack index (Actor.cpp:7424–7439). Four usable swings give **main, off, main, off**. The single final offhand rule is the third-edition branch. Test a missing left header too, which falls back to main. See [performAttack](../../../../packages/engine/src/core/Scriptable/Actor.js).

**Source draft**

### Rules

Treat main and offhand as separate strike contexts: proficiency, header, enchantment, speed, damage, attack penalties and attached effects may differ. Ordinary dual-wield penalties in default BG2:EE are main/offhand −4/−8 at zero style points, −2/−6 at one, 0/−4 at two and 0/−2 at three (hit-roll convention). Verify installed STYLBONU and nonstandard class/kit overrides. Offhand usually grants one attack per round, with extra APR primarily assigned to the main hand; Improved Haste and special APR states need independent scheduler tests.

```js
function applyHandPenalty(thac0, hand, style, table) {
  const penalty = table(style)[hand]; // positive penalty magnitude
  return thac0 + penalty;
}
```

Passive equipped effects from an offhand can benefit the whole actor, but on-hit effects belong to the striking weapon. Do not assume a +APR offhand bonus only increases its own attack rate. Shield is a separate configuration, not an offhand weapon. Two-handed equipment prohibits an ordinary offhand, subject to resource and UI rules. Revalidate loadout when polymorph or magical weapon overrides slots.

### Fixtures

- With base T=10 and no other bonuses, style 0 gives Tmain=14, Toff=18; style 3 gives 10/12.
- Main weapon 1d8, offhand 1d4: forced rolls must use respective damage dice.
- Equip a passive +STR offhand: verify main damage adjustment, then remove it and rebuild.
- Test ordinary 3 total APR, normal/improved haste, fractional APR, offhand-only proficiency change, two-handed swap mid-round, broken/missing ammo and magical weapon slot behavior.
- Probe whether offhand always releases at a fixed point in the personal round and how attack interruption affects it. Do not enforce an unverified order.

### References and inspection targets

- [STYLBONU.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/stylbonu.htm)
- [WSPECIAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [WSPATCK.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspatck.htm)
- [ITEMTYPE.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/itemtype.htm)
- [ITMSLOTS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/itmslots.htm)
- [ITM abilities](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [Actor comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)

## 16. Luck mechanics

> **GemRB.js review — Partial.** The draft’s 1 and 6 with +2 produce 9 for ordinary damage dice. [LuckyRoll](../../../../packages/engine/src/core/Scriptable/Actor.js) also considers opponent Luck, damage Luck and flags. In critical mode 18 with +2 caps at 19 on a d20, while a natural 20 stays 20 (Actor.cpp:10866–10920). The simple clamp alone returns 20 for both.

**Source draft**

### Dice manipulation

Luck is not a single flat damage bonus. Positive attacker Luck adjusts eligible attack and physical damage dice without exceeding their native maximum on the luck step; positive defender Luck reduces eligible incoming spell damage dice toward minimum. Negative Luck reverses the relevant direction. Raw attack die must survive luck adjustment for critical rules. Do not apply luck to flat damage constants, or to every percentage check indiscriminately.

```js
function adjustDie(raw, sides, delta) {
  return Math.max(1, Math.min(sides, raw + delta));
}
function luckyDice(rawDice, sides, delta) {
  return rawDice.reduce((sum, raw) => sum + adjustDie(raw, sides, delta), 0);
}
```

Common documented behavior: ordinary weapon damage uses attacker Luck, spell damage dice can use target Luck with opposite sign. Special opcodes distinguish Luck, damage luck and other bonuses. Attack raw 1 remains miss and raw 20 remains critical even if the adjusted value changes. Never let raw 18 +2 become a natural critical. External bonus can be applied beyond dice maximum; clamping final hit bonus rather than the luck-adjusted die is incorrect.

### Fixtures

- d6 raw 1, Luck +2 -> 3; raw 6 -> 6.
- 2d6 rolls 1,6 with +2 -> 9, not 11.
- Incoming 2d4 rolls 1,4, defender Luck +2 -> 3 dice subtotal.
- Natural 1 +2 still misses; raw 18 +2 does not become natural 20.
- Probe save rolls, initiative, thief skills, spell learning, morale, Chant, bard song, fatigue and stacked Luck effects. Distinguish source stacking rules from consumers of the stat.

### References and inspection targets

- [Luck investigation](https://forums.beamdog.com/discussion/61569/luck-what-it-is-and-how-it-works/p1)
- [Luck wiki](https://baldursgate.fandom.com/wiki/Luck)
- [Luck opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 17. Thief skills and backstab

> **GemRB.js review — Partial.** The 22 and 44 totals assume a valid backstab, an eligible subtotal and a normal double critical. [Backstab tests](../../../../packages/engine/test/r1552-actor-backstab-cluster.test.js) cover the multiplier path. Check immunity or wrong facing with the same damage inputs. Neither example settles lock, trap or pickpocket thresholds.

**Source draft**

### Skills

Store pick pockets, open locks, find traps, move silently, hide in shadows, detect illusion and set traps separately. Level-up allocation, race, DEX, armor, kit and magical modifiers are data-driven. Lock/trap difficulty belongs to area objects; a displayed skill percentage is not always an unconditional success probability. Use the actual skill algorithm for each action. Detection is periodic, and disarming is a distinct action from detecting. Trap limits, enemy proximity and placement restrictions require area and actor state.

### Backstab

Eligibility depends on class/kit multiplier, concealment, orientation, eligible melee weapon and target immunity. Use BACKSTAB table rather than hardcoding one thief progression for all kits. Standard thief multipliers typically progress x2, x3, x4, x5 at levels 1,5,9,13. Assassination and similar effects override normal conditions. Ordinary weapon must be eligible for a thief to use for backstabbing, even on a multiclass character; magical weapons have exceptions. Failed eligibility can still yield an ordinary attack.

Common BG2 damage expression: `(eligibleWeaponSubtotal * multiplier + strengthBonus) * criticalMultiplier`, with separate on-hit effects outside this calculation. Verify which bonuses enter the subtotal and any unusual weapons.

```js
function backstabDamage(subtotal, multiplier, strength, crit = 1) {
  return (subtotal * multiplier + strength) * crit;
}
```

### Fixtures

- Subtotal 5, multiplier 4, STR +2 -> 22; critical -> 44 before resistance.
- Unconcealed normal thief attack -> no backstab unless overriding effect.
- Probe front/rear angle boundary, movement during windup, invisibility vs sanctuary, target seeing invisible, immune creatures, staff vs fighter-only weapon, miss breaking stealth, skill 100+ and negative difficulty.
- Validate pickpocket independently using IESDP pseudocode; do not reuse it for Open Locks. Compare floor and threshold behavior around exact object difficulty.

### References and inspection targets

- [BACKSTAB.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/backstab.htm)
- [SKILLDEX.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/skilldex.htm)
- [SKILLRAC.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/skillrac.htm)
- [THIEFSKL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/thiefskl.htm)
- [THIEFSCL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/thiefscl.htm)
- [TRAPLIMT.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/traplimt.htm)
- [SLTSTEAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/sltsteal.htm)
- [Backstab formula](https://baldursgate.fandom.com/wiki/Backstab)
- [IESDP appendices](https://gibberlings3.github.io/iesdp/appendices/index.htm)
- [Area data](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/are_v1.htm)
