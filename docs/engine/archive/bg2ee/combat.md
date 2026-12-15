# Attacks, damage and defenses

[Review and evidence labels](README.md) · BG2:EE draft 0.1.0 · Chapters 07–13

## 07. THAC0 and armor class

> **GemRB.js review — Conflict.** For an awake, mobile target with ordinary modifiers in the BG2 branch, **roll + defense must exceed THAC0** (Actor.cpp:7530–7575). With T=10, C=−2, 12 misses and 13 hits. With C=3, 7 misses and 8 hits. Draft vectors `07-009` and `07-012` therefore disagree with the [hit-law test](../../../../packages/engine/test/r2210-attack-hit-law.test.js). Keep the critical and fumble branches separate.

**Source draft**

### Baseline formula

Lower AC and lower THAC0 are better. Let T be effective THAC0, C effective target AC for the attack type, and B any extra roll-side modifier not already included in T. A normal attack hits when `d20 + B >= T − C`, with natural 1/20 exceptions and extended critical behavior handled separately. Choose one sign convention: a positive hit bonus decreases T; a positive defense bonus improves AC by decreasing C. Never apply the same bonus to both the target number and the die.

```js
function requiredRoll(thac0, ac) {
  return thac0 - ac;
}
function baselineHit(raw, adjusted, thac0, ac) {
  if (raw === 1) return false;
  if (raw === 20) return true;
  return adjusted >= requiredRoll(thac0, ac);
}
```

### Build context

Base THAC0 comes from CRE or class progression; then apply relevant weapon/header bonuses, proficiencies, melee/ranged ability modifier, racial bonuses, target-specific bonuses and hand/style penalties. Base AC can be set by equipment or spells; dexterity, shields, physical damage-type adjustments, status and conditional effects contribute subject to opcode rules. Keep crushing/piercing/slashing/missile AC separate. Combined/hybrid damage type AC selection is a parity probe, not an average of AC values.

### Fixtures

|   T |   C | Raw | Expected without other effects |
| --: | --: | --: | ------------------------------ |
|  10 |  −2 |  11 | miss                           |
|  10 |  −2 |  12 | hit                            |
|  25 | −10 |  20 | hit roll                       |
| −10 |  10 |   1 | miss                           |
|  10 |   3 |   7 | hit                            |

A hit roll does not guarantee HP loss. Test weapon enchantment immunity and Stoneskin in 08/13. Compare actual displayed THAC0 with detailed combat feedback for dual wielding, thrown weapons, unseen targets, blindness and ranged-vs-melee modifiers; do not blindly use the sheet value as the effective one.

### References and inspection targets

- [THAC0.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/thac0.htm)
- [CLASTHAC.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/clasthac.htm)
- [RACETHAC.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/racethac.htm)
- [WSPECIAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [STYLBONU.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/stylbonu.htm)
- [DEXMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/dexmod.htm)
- [AC and THAC0 effects](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [Attack implementation reference](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)

## 08. Attack resolution

> **GemRB.js review — Partial.** The [attack path](../../mechanics/combat/attack-resolution.md) distinguishes walking into reach, swing scheduling and projectile impact. The sketch inherits chapter 07’s equality error. For a moving ranged target, record the release tick, ammo count, impact tick and HP separately. A miss and a fully absorbed hit can both leave HP unchanged.

**Source draft**

### Interface [D]

Inputs: actor, target, hand, chosen ITM header, optional ammo, tick, rules profile and RNG. Output a structured attack trace including rejection reason, raw/adjusted roll, THAC0, AC, critical candidate, protection decisions, damage packets and triggered effects. Do not combine damage calculation with animation.

```js
function resolveAttack(ctx) {
  if (!ctx.canRelease()) return ctx.reject("invalid-at-release");
  const strike = ctx.buildStrike();
  const roll = ctx.rollAttack(strike);
  if (!roll.hit) return ctx.miss(roll);
  return ctx.routeHit(strike, roll); // defenses, damage, effect delivery
}
```

### Required stages

1. Validate actor state, selected attack header, legal target and range; movement and attack windup are actions, not immediate damage.
2. Schedule a real strike using personal round, hand and speed factor. At release, revalidate conditions. Ammo consumption, concealment break and target snapshot must be tested at release vs impact [P].
3. Evaluate attack roll using chapter 07, critical classification in 11, and eligible backstab from 17.
4. Check hit-intercepting protections, weapon enchantment/type constraints and decoys. Determine whether a protection blocks HP damage, attached effects, or both.
5. Construct weapon and additional effect packets independently; projectile delivery can delay the target hit.
6. Commit HP changes, on-hit effects, morale/AI signals and death handling. A queued effect may change subsequent outcomes.

These stages express dependencies, not proven total ordering of EE protections. Implement a profile-specific dispatcher that can reorder stages where tests show differences.

### Parity fixtures

- Invalid target before release -> no damage. Record whether ammo or APR is consumed.
- Natural 1 -> no standard hit damage; natural 20 against an immune target -> hit classification but blocked damage.
- Compare two ITMs with identical damage but distinct on-hit poison when target has Stoneskin, Protection from Magical Weapons, Mirror Image or 100% physical resistance.
- Test melee/ranged attack at point-blank range, target movement, switching weapon mid-round, multiple attackers, invisible targets and attacker death during projectile flight.

### References and inspection targets

- [ITM V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [Projectile V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/pro_v1.htm)
- [Combat code comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)
- [Effect opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 09. Attacks per round

> **GemRB.js review — Partial.** The CRE decoder agrees for 0–10. Raw 7 means three half-attacks. [GemRB’s round bit](../../mechanics/combat/attack-resolution.md) gives **two then one** on fresh uninterrupted rounds. A credit accumulator that starts with one would reverse the sequence. Check haste and table modifiers independently of decoding.

**Source draft**

### Representation

Use integer half-attacks (`apr2`) and a native encoder. Ordinary CRE APR encoding is 0..5 for whole values, 6..10 for 0.5..4.5. Do not interpret raw 7 as seven attacks. Preserve atypical raw values and verify opcode-specific encodings separately.

```js
function decodeAPR2(raw) {
  if (raw >= 0 && raw <= 5) return raw * 2;
  if (raw >= 6 && raw <= 10) return 2 * (raw - 6) + 1;
  throw new RangeError("unknown APR encoding");
}
```

Typical normal melee baseline is 1 APR. Eligible warriors gain +0.5 at level 7 and another +0.5 at level 13; proficiency adds 0.5 at specialization and 1 at grand mastery in the default EE rules. WSPATCK encodes the combined progression: avoid adding both a table result and hand-coded level/proficiency bonuses. Some ranged headers and creature stats supply different rates. Dual wield usually contributes one offhand strike per round. Ordinary cap is 5; opcode 16 documents normal Haste as floor(APR + 1), capped at 6, Improved Haste as twice APR capped at 10, and weak Haste as ceil(APR), capped at 5. All three modify the personal round timer; validate realized attack counts independently of the displayed APR. Normal and Improved Haste also improve initiative by 2. WSPATCK signed entries use a separate encoding: negative −1 represents +0.5 and −2 represents +1.5; for negative n decode as abs(n) − 0.5, otherwise use n. Whirlwind abilities use effects to set APR and haste state, not special UI logic.

### Scheduler [D]

Use half-unit credit per personal round to schedule fractional rates. With stable 1.5 APR, two rounds contain three real attack releases. Exact first-round parity, intra-round timing, hand order and replan behavior remain [P]. Weapon speed determines release timing, not base APR. Flurry/cosmetic animation is not a real strike.

### Tests

- decode 7 -> 3 half-attacks; 10 -> 9; 5 -> 10.
- Standard level 13 warrior, grand mastery, ordinary melee: 3 APR; with ordinary offhand 4; improved haste 8.
- Test offhand + haste ordering, APR-setting effects, ranged launcher speed, slow, interrupted round, dual wielding with weapon swap, and creatures with nonstandard native APR.

### References and inspection targets

- [WSPATCK.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspatck.htm)
- [WSPECIAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [CLSWPBON.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/clswpbon.htm)
- [CRE APR encoding](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/cre_v1.htm)
- [APR mechanics](https://baldursgate.fandom.com/wiki/Attacks_per_round)
- [Haste effects](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 10. Damage calculation

> **GemRB.js review — Conflict.** GemRB truncates the **resisted amount** before subtraction (Actor.cpp:7862). For 5 at 50%, subtract 2 and leave **3**. The draft helper returns 2. At −50%, subtract −2 and leave 7. The two chapter 10 vectors only test sums. See [damage handling](../../../../packages/engine/src/core/Scriptable/Actor.js) for the separate over-100% feature gate.

**Source draft**

### Data model

Separate weapon physical damage from independently delivered opcode 12 and other on-hit effects. For a standard eligible strike, base packet = weapon dice + header flat damage + proficiency + applicable STR + other physical bonuses. Launcher/ammunition contributions are context dependent; combine each once. Backstab and critical multiply eligible portions (11, 17), not arbitrary elemental effects.

```js
function normalWeaponDamage({ dice, headerBonus, proficiency, strength, other }) {
  return dice + headerBonus + proficiency + strength + other;
}
function candidateResistance(damage, resistance) {
  return Math.trunc((damage * (100 - resistance)) / 100);
}
```

The resistance function is a candidate [P] for positive ordinary damage; rounding can instead truncate the prevented amount, changing odd results. Do not mark the rounding rule verified without an EE fixture. Damage may be crushing, piercing, slashing, missile, elemental, magic, poison, or hybrid/special types. Generic magic damage resistance is not magic resistance. Negative resistance can amplify damage; values over 100 may heal in applicable paths. Do not clamp every resistance to 0..100.

Opcode 12 includes modes for ordinary damage, setting HP to a value or percentage, and reducing by a percentage; decode low mode and high damage-type portions. Some flags alter feedback, interruption or other behavior. Current HP, max HP and minimum HP protection are distinct. Log requested and committed HP delta; apply death only through the correct path. Damage-dependent reactions must use the right stage value.

### Fixtures / probes

- 1d8 roll 5 + header 2 + proficiency 2 + STR 3 = 12 pre-resistance.
- 20 damage at 50% resistance = 10; 20 at −50% = 30.
- 5 at 50% differentiates rounding (2 or 3); 1 at 100% should be zero in ordinary damage path.
- Test 20 at 125%, zero/negative damage, simultaneous physical and fire, save for half, minimum HP, difficulty, and interruption with 0 committed damage.

### References and inspection targets

- [DMGTYPES.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/dmgtypes.htm)
- [STRMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/strmod.htm)
- [WSPECIAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [Opcode 12 damage](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [ITM damage fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [GemRB comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)

## 11. Critical hits and misses

> **GemRB.js review — Partial.** The 9→18 example works for a normal doubled critical before mitigation. [Hit resolution](../../mechanics/combat/attack-resolution.md) uses the critical bonus and a later fumble check. Compare an expanded threat at 19 with and without helmet protection. Record hit success and critical damage separately, including a separate elemental effect.

**Source draft**

### Rule

The natural attack die (not final adjusted roll) drives ordinary critical outcomes. Natural 1 misses even with huge bonuses. Natural 20 hits regardless of AC and ordinarily doubles eligible weapon damage. Weapon styles or effects can expand the critical threat range. Helmets and specific creature/item protections may suppress the extra critical damage without turning the strike into an ordinary miss. Do not model this as simply `finalRoll >= 20`.

```js
function criticalCandidate(raw, threshold = 20) {
  return raw >= threshold;
}
function criticalDamage(eligible, suppressed, candidate) {
  return eligible * (candidate && !suppressed ? 2 : 1);
}
```

Keep candidate, guaranteed-hit status, suppression, critical multiplier and feedback as separate booleans/values. Default threshold is 20; one-handed and two-handed style cases may extend to 19. The guarantee for expanded ranges and interactions with critical modifiers must be confirmed for specific EE effects [P]. A critical hit is not a bypass of weapon immunity, decoy or damage resistance. Critical miss recovery/animation can influence scheduling and needs a timing probe.

### Tests

- Raw 20, ordinary unprotected hit, physical subtotal 9 -> 18 before resistance.
- Same, protected from critical damage -> 9 before resistance.
- Raw 1 with +100 accuracy -> miss; raw 18 +2 Luck -> not natural 20.
- Raw 19 with expanded threshold: test against impossible AC and critical immunity.
- Physical 10 + separate fire opcode 4: distinguish 20+4 from 28; verify against a fixture.
- Test critical plus backstab, offhand critical, critical miss under haste, helmet flags and creatures with innate critical immunity.

### References and inspection targets

- [STYLBONU.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/stylbonu.htm)
- [Critical and luck](https://baldursgate.fandom.com/wiki/Luck)
- [ITM flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [Opcode definitions](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 12. Saving throws

> **GemRB.js review — Conflict.** The single-category comparison works with zero Luck and no extra modifiers. [Save masks](../../mechanics/combat/saving-throws.md) use cached dice per category and accept any successful eligible save. Against targets 8 and 13, rolls of 7 and 14 succeed through the second category. Choosing only the lower target would fail. Mask order starts with spell, then breath, death, wands and polymorph.

**Source draft**

### Categories

Native saves: death/poison/paralysis, wands, polymorph/petrification, breath, spell. Lower target numbers are better. Use class save tables for progression and CRE values for loaded creatures. Multiclass usually takes best eligible category per track. Apply racial/CON, item, spell and conditional bonuses to the correct category.

For baseline saving throw: `rawD20 + rollBonus >= effectiveSave`. If an effect specifies a saving-throw penalty (e.g. −2), subtract it from the roll, or equivalently increase target by two. Never apply it twice. Multi-category effect masks select the best eligible save. Raw natural 1/20 behavior, shared cached rolls, and Luck interaction must be measured independently of attacks [P].

```js
function candidateSave(raw, target, modifier = 0) {
  return raw + modifier >= target;
}
```

Effect semantics determine consequences: successful save usually rejects an effect, but may reduce damage or have opcode-specific handling. A zero save mask means no saving throw, not guaranteed success or failure. Preserve raw save flags: low bits 0..4 correspond to spell, breath, death, wands, polymorph respectively; higher EE bits have separate semantics. Bit 24 can bypass Mirror Image; bit 25 ignores difficulty in EE. Do not confuse CRE save field ordering with the bitmask ordering. Magic resistance is a separate earlier gate in the ordinary magical delivery path; do not roll it for every nonmagical effect.

### Fixtures

- Save 8, raw 8, no bonus -> success.
- Save 8, raw 9, modifier −2 -> failure; raw 10 -> success.
- Mask allows targets 8 and 13 -> best ordinary target 8.
- Probe raw 1 with huge bonuses and raw 20 with impossible target; record whether automatic extremes apply.
- Test two effects of one spell sharing a save category vs different categories, two simultaneous casts, save-for-half rounding, spells with no save, short-race bonuses and opcode-specific save flags.

### References and inspection targets

- [SAVEWAR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/savewar.htm)
- [SAVEWIZ.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/savewiz.htm)
- [SAVEPRS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/saveprs.htm)
- [SAVEROG.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/saverog.htm)
- [SAVEMONK.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/savemonk.htm)
- [SAVECNDH.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/savecndh.htm)
- [SPL save fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/spl_v1.htm)
- [EFF V2 save flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [GemRB comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/EffectQueue.cpp)

## 13. Resistances and immunities

> **GemRB.js review — Aligned.** For eligible second-edition effects, 49 fails against 50% MR and 50 passes. [Resistance checks](../../mechanics/combat/saving-throws.md) reuse the application’s probability draw. Test an equipped effect and a self-cast with selective resistance separately. Bypassing MR can still leave a saving throw.

**Source draft**

### Protection taxonomy

Represent a protection as a predicate, scope and outcome, not a single invulnerability flag. Distinguish target eligibility, weapon enchantment/category immunity, decoys, absorption counters, opcode immunity, resource immunity, spell level/school/secondary type filters, magic resistance, saving throws and damage resistance. Some protections redirect or consume a charge; some merely reject an individual effect.

Ordinary magic resistance is a percentage chance to reject eligible magical effects. Default effects with no dispel/resistance flags bypass it. A native dispel bit and bypass-resistance bit are distinct. EE 2.6 self-targeted abilities have special resistance handling (see EFF V2 flags). Do not implement self-casting as unconditional MR bypass. At 100% MR, a bypassing spell can still affect a target. Magic damage resistance instead scales qualifying HP damage.

```js
function ordinaryMRReject(roll0to99, mr, eligible) {
  return eligible && roll0to99 < mr;
}
```

This simple probability is valid only after eligibility and roll scope have been selected. The exact EE roll caching and friendly targeting rules are probes. Weapon immunity uses actual attack enchantment and flags; a nominal +3 name is not sufficient. Physical resistance at 100% need not suppress poison or other attached effects. Spell-level immunity can check effect Power, not spellbook level (opcode 102 targets one specific power value).

### Tests

- Eligible MR 50, roll 49 -> reject; 50 -> pass in normalized model.
- 100% MR with bypass -> proceed to later checks.
- Opcode immunity 101 configured for poison: poison blocked, unrelated damage still considered.
- Probe weapons of enchantment 0–5, magically created weapon, enchanted launcher/nonmagical ammo and vice versa, Stoneskin counters, Mirror Image, Spell Immunity and Protection from Magical Weapons. Record independent outcomes for each attached effect.

### References and inspection targets

- [EE opcodes 101, 102 and protections](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [EFF V2 resistance flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [SPL fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/spl_v1.htm)
- [Effect queue comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/EffectQueue.cpp)
