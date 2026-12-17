# Party, world and compatibility

[Review and evidence labels](README.md) · BG2:EE draft 0.1.0 · Chapters 23–30

## 23. Morale and fatigue

> **GemRB.js review — Partial.** [Morale and fatigue](../../../../packages/engine/src/core/Scriptable/Actor.js) have different triggers. With a nonzero break threshold and no override, equality can trigger panic. Test a fall from 6 to 5 with break 5, then repeat with break 0. Fatigue advances by elapsed periods, so repeat a refresh at the same tick (Actor.cpp:827–868,3174–3229).

**Source draft**

### Morale

Maintain creature morale, morale break threshold and recovery state separately from party reputation. CRE contains native morale fields; effects and combat events may modify them. When morale reaches the relevant breaking condition, an actor can flee or otherwise lose player control, depending on flags and AI. Fear/panic caused by a spell is not necessarily identical to morale failure. Recovery, minimum values, leader CHA effects, allied deaths and damage-induced morale changes require actual game tests.

### Fatigue and intoxication

Fatigue accrues with campaign activity and can be altered directly by effects. CON influences tolerance and progression; consult FATIGMOD and related data. Fatigue can penalize Luck rather than just directly changing THAC0. Intoxication changes morale and luck using distinct tables. Do not infer fatigue solely from last-rest timestamp: spell effects and scripted changes can alter it. The game manual describes roughly one game day before ordinary fatigue under typical conditions, but exact thresholds should be table- and test-driven.

```js
function refreshConditionBonuses(actor, tables) {
  return {
    fatigue: tables.fatigue(actor.derived.fatigue, actor.derived.con),
    intoxication: tables.intoxication(actor.derived.intoxication),
  };
}
```

The function describes an adapter, not exact table column signatures. Derived modifiers should not increment fatigue every rebuild. Handle rest reset and periodic recovery as state transitions.

### Verification

Create CREs with varied morale and threshold values; compare panic trigger at equality and below, damage events, allied death, fear immunity and rest. Test CON 3,10,18 and 25 over identical campaign intervals, then direct fatigue opcode. Record native fatigue and Luck separately. Test intoxication changes when purchasing drinks, recovery through elapsed time, spell-induced fatigue, travel, interrupted rest and save/load. Probe whether morale recovery progresses off-area and during pause.

### References and inspection targets

- [FATIGMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/fatigmod.htm)
- [INTOXMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/intoxmod.htm)
- [INTOXCON.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/intoxcon.htm)
- [HAPPY.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/happy.htm)
- [CRE morale fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/cre_v1.htm)
- [Morale and fatigue opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [Manual HTML](https://manualzz.com/doc/34390354/bioware-baldur-s-gate-ii-enhanced-edition-video-game-user...)

## 24. Resting and recovery

> **GemRB.js review — Aligned.** [Rest](../../mechanics/items/commerce.md#rooms-and-rest) can be interrupted. Compare a full eight hours with an interrupted camp. Record elapsed time, HP, spell availability and fatigue. Partial recovery can leave fatigue intact. Room healing comes from RESTHEAL and a successful rest need not fill HP.

**Source draft**

### Rest transaction

A rest is a world action, not merely a full-heal command. Validate area rest permissions, enemy proximity, script restrictions and rest mode (inn versus wilderness). A normal successful rest advances eight campaign hours. Rest can be interrupted by encounters, with time spent and recovery potentially different. Read ARE rest encounter information and STO room offerings. Player option for automatic healing on rest and difficulty options affect recovery; track whether healing spells consume memorized uses and are restored before or after recovery.

```js
function rest(party, request, ctx) {
  const allowed = ctx.checkRest(party, request);
  if (!allowed.ok) return allowed;
  const outcome = ctx.resolveRestEncounter(request);
  ctx.advanceCampaign(outcome.elapsedHours);
  ctx.applyRestRecovery(party, outcome, request);
  return outcome;
}
```

This is a transaction boundary [D]. Recovery includes current HP subject to max HP, memorization/spell pools, selected innate/item recharge behavior, fatigue, timed effect expiry, and script events. Room type may alter healing. Do not resurrect dead characters or remove every negative effect by resting. Rest-until-healed can require multiple rest periods; stop when interrupted, impossible to recover or canceled. Avoid running combat AI over hours of simulated time.

### Tests

- Successful eight hours -> campaign +36,000 ticks (EE documented calendar scale).
- A depleted ordinary memorized spell is available after successful recovery; dead member remains dead unless explicit resurrection applies.
- Probe rest at 1/20 HP without heal spells, with heal spells, different rooms, different difficulty settings and rest-until-healed.
- Interrupted rest at different elapsed times: capture fatigue, HP, spells, timed effects, encounter spawn and clock changes. Test ineligible area, enemies nearby, travel, familiar and summons, item charge recovery and scripts fired by rest.

### References and inspection targets

- [ARE format](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/are_v1.htm)
- [STO format](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/sto_v1.htm)
- [EE calendar](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/lua_globals.htm)
- [GemRB Actor comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)

## 25. Reputation and reactions

> **GemRB.js review — Conflict.** [Reputation](../../mechanics/characters/progression.md#reputation) is stored in tenths. Internal 135 compares as 13 in whole-point triggers. Adding one displayed point gives 145. Clamping to 1–20 would destroy the fraction. SetReputation uses the caller’s minimum and 200. Vectors `25-048` and `25-049` exercise only the draft’s display units.

**Source draft**

### State

Party reputation is a campaign value conventionally ranging 1..20, with class/alignment starting values and event deltas from data. Creature-specific attitude, alignment, faction (EA), personal morale and party-member happiness are distinct. Use REPSTART, REPUTATI, REPTXT, RMODREP, RMODCHR and HAPPY. A high reputation can displease evil companions; it is not uniformly positive. Paladin/ranger falling, guards and scripted reactions may depend on reputation and actual event logic. Do not assume a single hardcoded threshold implements every NPC.

```js
function changeReputation(party, delta, bounds = [1, 20]) {
  return Math.max(bounds[0], Math.min(bounds[1], party.reputation + delta));
}
```

This is an ordinary bounded update; special script/opcode pathways and below-bound behavior need verification. Apply event-specific reputation modifiers once and record source. Reactions can depend on the speaking character's CHA and party reputation; the actual speaker versus party leader/shopper selection is context-dependent. Dialogue triggers must use the game state at evaluation time.

### Fixtures

- Ordinary +2 from 19 -> 20; −5 from 3 -> 1 in normalized policy.
- Changing reputation does not change all actors' EA identifiers automatically; scripted consequences may follow.
- Compare reputation 1,2,6,10,18,20 with good/neutral/evil companions and shopkeepers. Test dismissal, joining, falling, temple donation and hostile creature death; isolate direct opcode from scripted delta.
- Compare selected party leader vs initiating speaker CHA, temporary CHA boosts, racial reactions and dialogue branches. Verify guard spawn/hostility and thresholds against original scripts, not just the manual.

### References and inspection targets

- [REPSTART.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/repstart.htm)
- [REPUTATI.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/reputati.htm)
- [REPTXT.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/reptxt.htm)
- [RMODREP.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/rmodrep.htm)
- [RMODCHR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/rmodchr.htm)
- [HAPPY.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/happy.htm)
- [FALLEN.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/fallen.htm)
- [REPMODST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/repmodst.htm)
- [DONARUMR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/donarumr.htm)
- [Opcode reference](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [Script triggers](https://gibberlings3.github.io/iesdp/scripting/triggers/index.htm)

## 26. Economy and trading

> **GemRB.js review — Partial.** [Store pricing](../../mechanics/items/commerce.md#buy-and-sell-prices) uses SellMarkup when buying from a store. A 100 gp item at 150% and 90% reputation adjustment costs 135 gp with neutral Charisma. Selling it at 60% with two counted copies and 10 points depreciation each pays 40 gp. Repeat with an exempt gem and compare the actual gold change.

**Source draft**

### Price components

STO stores transaction flags, purchase/sale markup, depreciation, accepted categories, stock and services. ITM supplies base value, stack size, charges and other properties. Price can depend on quantity, identification, condition/charges, available stock, reputation, charisma and store policy. Name buy/sell from a single viewpoint (player buys = store sells). Native field names may use the store perspective. Do not reverse them accidentally.

```js
function quoteLine(store, itemInstance, quantity, context) {
  const base = context.valuation(itemInstance, quantity);
  return context.pricePolicy.apply({
    store,
    base,
    itemInstance,
    quantity,
    reputation: context.reputation,
    charisma: context.shopperCharisma,
  });
}
```

A simple baseline multiplier `base * markup / 100` is not a complete BG2 price formula. Exact rounding stage, order of CHA/reputation/depreciation, min price, stack/charge effects and depreciation limits require measurement. Keep monetary values integral after correct rounding. Check resource sale flags, category restrictions, stolen-item acceptance, available gold/stock, inventory capacity and container behavior. Identify, steal, donate and rent rooms are distinct transaction types.

### Test matrix

- Synthetic base 100, markup 150%, no other modifiers -> baseline 150. This tests adapter arithmetic, not a complete store quote.
- Vary one factor at a time: base 1/3/100, markup 50/100/150, reputation 1/10/20, CHA 3/10/18/25, existing stock 0/1/10, depreciation 0/10, identified vs unidentified, full vs partial charges.
- Compare quantity 1/2/5 bought or sold in one transaction versus repeated singles; record displayed unit quote and actual gold delta.
- Test stolen item acceptance, failure atomicity, store recharge, stock infinity, full inventory and service pricing. Validate exact formulas with controlled STO/ITM fixtures before declaring parity.

### References and inspection targets

- [REPMODST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/repmodst.htm)
- [CHRMODST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/chrmodst.htm)
- [SLTSTEAL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/sltsteal.htm)
- [ITEMTYPE.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/itemtype.htm)
- [DONARUMR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/donarumr.htm)
- [STO V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/sto_v1.htm)
- [ITM V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [IESDP steal reference index](https://gibberlings3.github.io/iesdp/appendices/index.htm)

## 27. Difficulty modifiers

> **GemRB.js review — Conflict.** [Actor damage](../../../../packages/engine/src/core/Scriptable/Actor.js) checks the source’s allegiance and ignore flags. It adds a truncated adjustment (Actor.cpp:4357–4365). For eligible damage 5 at −25%, add −1 to get **4**. Truncating 5 × 0.75 gives 3. Test an exempt source before applying resistance.

**Source draft**

### Policy

Difficulty is not a global scalar applied to every statistic. Separate combat damage, HP-roll policy, spell learning, death/chunking, AI/spawn scripts, saving behavior and special modes. Common baseline damage factors for enemy damage to party in classic-style settings: Easy 0.5, Normal 0.75, Core 1, Hard 1.5, Insane 2. Treat these as ordinary-setting candidates; verify exact BG2:EE build, affected actors, damage types, exemptions and rounding. Story Mode and Legacy of Bhaal have additional rules, and the option disabling difficulty-based damage can override factors. Do not assume a `DIFFMOD.2DA` exists in vanilla BG2:EE: inspect actual installed resources and settings.

```js
function candidateDifficultyDamage(amount, factor) {
  return Math.trunc(amount * factor);
}
```

This is a candidate rounding policy [P]. Need verify whether applied before resistance, saves or minimum HP, and whether damage from allies, traps, environmental effects or reflected spells counts. Legacy of Bhaal modifies hostile creatures and can change encounter behavior; use dedicated profiles and original-game probes for HP, AC, saves, THAC0, APR and summons. Do not implement as Insane × another multiplier by guesswork.

### Tests

- 20 ordinary eligible damage -> candidate results 10,15,20,30,40.
- Odd amounts 1,3,5 with resistance 50%, save half and difficulty 0.75/1.5 distinguish stage rounding.
- Test damage multiplier disabled on Insane; isolate party->enemy, enemy->party, party->party, trap->party and neutral->party.
- Compare level-up HP, failed scroll learning, instant death, chunking, morale and spawn counts across difficulty. Test switching settings while in combat and loading Legacy of Bhaal saves. Record both current settings and start-of-campaign constraints.

### References and inspection targets

- [EE game options and globals](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/lua_globals.htm)
- [Damage opcode](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [GemRB game configuration](https://github.com/gemrb/gemrb/blob/master/gemrb/docs/en/gemrb_ini.txt)
- [GemRB comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)

## 28. Projectile mechanics

> **GemRB.js review — Partial.** The normalized distance examples are arithmetically correct. [Projectile motion](../../mechanics/magic/projectiles.md) uses path steps, speed and flags. A line projectile can apply effects during travel without moving its position. Compare a line and ordinary projectile aimed at the same point before using distance to predict impact.

**Source draft**

### Resource data

Separate projectile ID (lookup through PROJECTL.IDS and resource resolution) from PRO animation and mechanics. A projectile can be instant, single target, area, repeating or use secondary projectiles; hardcoded projectile IDs have special behavior. Read native type, speed, flags, explosion radius, target filters, delay/repetition, line/cone semantics and secondary projectile fields from PRO where present. Coordinates are anisotropic: IESDP describes horizontal 16 and vertical 12 pixels per foot in relevant projectile fields. Do not use screen Euclidean pixels for all range computations.

```js
function candidateFeet(dx, dy) {
  return Math.hypot(dx / 16, dy / 12);
}
```

This is a normalized geometric distance [D], not verified for all collision and range predicates. A projectile keeps source, target or point, launch tick, effect payload and parent action identity. At impact, expand targets according to its filters and sample positions at the proper time. Effect target modes can also expand/redirect the target list independently. Render interpolation must not cause hit detection or extra rolls. Secondary projectiles may change protection bypass flags.

### Tests

- Horizontal delta 160 and vertical delta 120 each represent 10 normalized feet. Diagonal candidate distance is about 14.14 feet.
- Launch fixed-speed projectile at stationary target and measure release-to-impact ticks at several distances.
- Move target perpendicular, cross walls, teleport, change area or kill caster in flight; capture impact behavior.
- Test AoE radius at boundary, party exclusion, invisible targets, line/cone targets, repeated pulses, duplicate targets, secondary projectiles, trap-size trigger, and projectile immunity. Keep raw target flags and compare actual targeting, not animation radius. Verify exact tick schedule and position sampling against real game.

### References and inspection targets

- [PRO format and coordinates](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/pro_v1.htm)
- [EFF V2 bypass flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [ITM attack headers](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)
- [GemRB projectile comparison](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Projectile.cpp)

## 29. Death and resurrection

> **GemRB.js review — Partial.** [Death handling](../../mechanics/combat/attack-resolution.md) guards repeated death and kill credit. Contrast lethal ordinary damage with lethal stunning damage, which can leave the victim asleep at 1 HP. Count XP once on repeat requests. The draft does not establish which resurrection resources restore which effects.

**Source draft**

### Life state

Keep current HP, max HP, minimum HP, actor alive/dead state, death subtype, corpse existence, inventory and party membership distinct. Ordinary damage at or below zero usually triggers death, subject to minimum HP and special protections. Death can also be requested directly through opcode 13 without ordinary HP damage. Petrification, frozen death, disintegration and permanent destruction have separate state/animation/inventory behavior and resurrection eligibility. Do not automatically remove every actor with HP <= 0 in a generic stat rebuild: opcode 17 can expose a documented zero-HP-but-not-dead edge case.

```js
function commitDamage(actor, packet, ctx) {
  const delta = ctx.damagePolicy.resolve(actor, packet);
  actor.hp = ctx.applyHpDelta(actor, delta);
  if (ctx.deathPolicy.shouldDie(actor, packet)) ctx.deathPolicy.transition(actor, packet);
}
```

Death transition [D] should be idempotent and emit one death event, cancel inappropriate actions, handle script triggers, XP, corpse/drop behavior and game-over conditions. Protagonist death may end the game whereas ordinary companion death does not necessarily do so. Resurrection should follow its resource/opcode semantics: alive state, HP granted, removed effects, location/corpse checks and party implications. Mode 9 attached permanent effects generally persist through resurrection according to timing documentation. Do not model resurrection as simply setting HP to max.

### Tests

- Normal 10 HP actor taking 10 unprotected damage -> ordinary dead transition; second death request does not award XP twice.
- Actor with minimum HP 1, 10 incoming damage at 5 HP -> probe expected protected state; test direct death separately.
- Compare Raise Dead and Resurrection resources for HP, effects and eligibility. Test protagonist, ordinary companion, familiar, summon, petrified/frozen actor, disintegrated actor, dropped items and corpse removal.
- Reproduce opcode 17 lowering HP to zero, then further damage and save/load; compare to opcode 12. Verify difficulty-specific permanent destruction, pending projectile events and quest scripts.

### References and inspection targets

- [DEATH.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/death.htm)
- [RAISDEAD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/raisdead.htm)
- [FAMILIAR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/familiar.htm)
- [EE opcodes 12,13,17,18](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [Timing modes](https://gibberlings3.github.io/iesdp/appendices/timing_modes.htm)
- [CRE states](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/cre_v1.htm)

## 30. Engine quirks and compatibility policy

> **GemRB.js review — Policy.** Build fingerprints and reproducible traces are useful. For this repository [GemRB governs runtime behavior](../../reference-sources.md). Record a retail discrepancy with build and inputs separately. A passing arithmetic example or a retail observation alone cannot justify changing shared behavior.

**Source draft**

### Strict profile

Target an explicitly fingerprinted BG2:EE installation, initially the 2.6 family. A compatibility bug is observable behavior to preserve in strict mode if confirmed, not a license to copy every legacy bug. Offer optional corrected rules only as a separate profile. No GemRB implementation detail becomes BG2:EE truth merely by appearing in its source.

| ID  | Behavior / uncertainty                                 | Verification action                             |
| --- | ------------------------------------------------------ | ----------------------------------------------- |
| Q01 | WSPECIAL speed column ignored (documented)             | Compare mastery 3/4/5 release intervals         |
| Q02 | Timing docs report 6 s, 15 ticks/s and 100 ticks/round | Measure separate counters and schedule events   |
| Q03 | Opcode 17 can leave HP zero without death (documented) | Damage next, save/load, compare opcode 12       |
| Q04 | EE 2.6 self-target MR handling changed                 | Cast self-target AoE with eligible flags        |
| Q05 | Attack die Luck is not natural critical                | Compare raw 18+2 with raw 20                    |
| Q06 | Effect application ordering on reload can matter       | Reverse equip/set order and reload              |
| Q07 | APR uses unusual half-step encoding                    | Load CRE 6..10 and observe release counts       |
| Q08 | Resistance rounding and difficulty order unverified    | Odd damage, negative resistance, combined saves |
| Q09 | Spell protection order not globally established        | Pairwise protection matrix                      |
| Q10 | Modifier/table names differ across engines             | Validate resource presence at boot              |

### Implementation rules [D]

- Log profile, game build, language, override list, DLC/mod list and relevant file hashes with every oracle fixture.
- Never silently fallback from missing table to a different game's table. Optional absent resources require explicit documented fallback.
- Preserve unknown fields and raw bits through parsing and round-trip. Treat unsupported opcode, target mode or state as a diagnostic, with test failure in strict mode.
- Distinguish verified runtime behavior, documented descriptions, community findings and candidate algorithms. Keep discrepancies as issues with repro inputs and raw traces.
- Maintain separate engine/data tests and original-game differential tests. A passing candidate unit test is not evidence of compatibility.

### Release gate

Declare a mechanic exact only for the tested version and fixture domain. Track opcode coverage by real resource usage, branch coverage of handler modes and a matrix of protection/timing interactions. Do not promise complete BG2:EE compatibility while critical probes remain unresolved. The repository is a baseline implementation specification, not extracted proprietary source or a complete authoritative rulebook.

### References and inspection targets

- [WSPECIAL quirk](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/wspecial.htm)
- [Opcode 17 and other edge cases](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)
- [EFF V2 2.6 flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [Timer ambiguity](https://gibberlings3.github.io/iesdp/appendices/timers.htm)
- [EE Fixpack](https://github.com/Gibberlings3/EE_Fixpack)
- [EEex](https://github.com/Bubb13/EEex)
