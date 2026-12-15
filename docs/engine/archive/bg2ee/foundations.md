# Dice, time and character development

[Review and evidence labels](README.md) · BG2:EE draft 0.1.0 · Chapters 01–06

## 01. Dice and probability

> **GemRB.js review — Partial.** Fair independent dice give the stated mean and variance. The 45% example assumes 12 is already the first successful face. At THAC0 10 against AC −2, GemRB needs 13, giving 8/20 or 40% under ordinary conditions. The sample function never checks the returned face, so a scripted 7 on a d6 slips through. See [hit rolls](../../mechanics/combat/attack-resolution.md) and [shared probability](../../mechanics/combat/saving-throws.md).

**Source draft**

### Contract

Represent random draws as explicit integer operations. `d(sides)` returns 1..sides inclusive; `NdS+B` rolls N independent dice and adds B once. Never use `Math.round` to map a uniform random fraction to die faces. Supply RNG as a dependency to rules; record the reason, actor, action and draw index. This is a proposed implementation architecture [D], not a claim about the proprietary RNG.

```js
function rollDice(n, sides, bonus, rng) {
  if (!Number.isInteger(n) || n < 0 || !Number.isInteger(sides) || sides < 1)
    throw new RangeError("invalid dice");
  let sum = bonus;
  for (let i = 0; i < n; i++) sum += rng.int(1, sides);
  return sum;
}
```

Expected value = N(S+1)/2+B. Variance = N(S²−1)/12. For a plain attack requiring natural roll R, the hit probability is `clamp(21-R,1,19)/20` (critical extensions and luck excluded). Percentage checks must declare whether their sample space is 0..99 or 1..100; `< p` on 0..99 and `<= p` on 1..100 are equivalent for a simple chance.

### Engine-specific rules

- Preserve the unmodified d20 for critical-hit and critical-miss decisions; see 07 and 11.
- Luck operates on individual eligible dice, not necessarily on a completed sum. See 16.
- Effect probability bounds are raw resource fields; their endpoint semantics, shared roll scope and special bypasses require opcode-aware handling [P]. Do not translate every range to an independent chance.
- Do not reseed each actor or each frame. Render and audio randomness must not consume gameplay RNG [D]. Save/replay RNG state in your engine; original save RNG parity is not established.

### Deterministic acceptance vectors

| Input                | Expected               |
| -------------------- | ---------------------- |
| 2d6+3 with draws 1,6 | 10                     |
| 0d6+4                | 4, zero draws          |
| Required roll 12     | 45% hit rate           |
| Required roll 25     | 5% hit rate            |
| Required roll −2     | 95% hit rate           |
| d6, scripted draw 7  | reject invalid fixture |

### Probe

Run a custom item with two distinct probabilistic effects (e.g. detectable local variables). Compare disjoint and overlapping intervals across one target, multiple targets, one impact and repeated impacts. Log whether effects share a random draw. Capture histograms with sample size and confidence intervals rather than claiming exact probabilities from small samples.

### References and inspection targets

- [EFF V1 probability fields](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v1.htm)
- [EFF V2](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm)
- [Luck discussion](https://forums.beamdog.com/discussion/61569/luck-what-it-is-and-how-it-works/p1)

## 02. Game time and rounds

> **GemRB.js review — Aligned.** The calendar arithmetic holds. Eight hours cost 36,000 ticks. The apparent round conflict has two answers for GemRB with BG2:EE data. [Casting](../../mechanics/magic/spellcasting.md) uses 90 ticks and [attacks](../../mechanics/combat/attack-resolution.md) use 100. Compare a casting time of 10 with a full attack round at 15 Hz. The proposed event queue is a design sketch.

**Source draft**

### Clock domains

Keep integer simulation ticks, campaign time, and real timer state separate. UI frame delta must not define combat timing. Default tick frequency is 15/s. EE Lua time documentation gives 4,500 ticks per in-game hour and 108,000 per day. A nominal round is six real seconds and a turn ten rounds. **Do not derive all duration conversions from these facts:** IESDP also reports 100 ticks per combat round; the conversion is unresolved for individual EE subsystems [P].

```js
const clock = { simulationTick: 0, campaignTick: 0, realTimerTick: 0 };
const profile = {
  ticksPerSecond: 15,
  ticksPerHour: 4500,
  nominalRoundSeconds: 6,
  roundSchedulerTicks: null,
};
```

A successful eight-hour rest advances the campaign by 36,000 ticks under the documented calendar scale. It must not simulate eight hours of attacks. Game speed options and pause should be injected clock policies; distinguish script real timers, game timers, visual animation and effect expiry. Time Stop is not ordinary pause: exempt actors may act while others cannot. Do not stop all effect expiry without a dedicated test.

### Scheduling design [D]

Use a stable queue keyed by due tick and sequence ID. Maintain personal round origin, attack opportunities, aura-ready time, and modal cadence per actor. Animation windup and attack release are separate events; cosmetic swings do not roll damage. On area transition persist absolute expiration times or convert only once from resource durations.

```js
function update(tick) {
  for (const event of scheduler.due(tick)) dispatch(event);
  // Final ordering of AI, effects, projectiles and actions is a parity probe.
}
```

### Acceptance / probes

- 4,500 campaign ticks = one game hour; 108,000 = one day [documented scale].
- Test attack release for 1, 2 and 3 APR using combat-log timestamps and an instrumented observer. Count intervals, not animation frames.
- Compare 6-second effect expiry, a one-round scripted timer and aura reuse at default and altered frame rates.
- Test pause, resting, loading, travel and Time Stop on both timer types and a periodic poison. Determine whether deadline equality counts as expired.

### References and inspection targets

- [IESDP timers](https://gibberlings3.github.io/iesdp/appendices/timers.htm)
- [EE Lua time](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/lua_globals.htm)
- [GemRB time constants](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Interface.cpp)

## 03. Ability scores

> **GemRB.js review — Conflict.** At STR 18 the second-edition lookup **adds** STRMODEX to STRMOD. Selecting only the exceptional row would lose the base adjustment unless the helper already combines them. Compare 18 with extension 0, 18 with extension 100, and 19 with extension 100. Only the first two consult the extension. [GameData.getStrengthBonus](../../../../packages/engine/src/core/GameData.js) follows Interface.cpp:3955–3971.

**Source draft**

### Data model

Separate STR, exceptional STR, DEX, CON, INT, WIS and CHA. Keep base and current values. Resolve bonuses from installation tables, not polynomial formulas. STR 18 exceptional strength is a separate percentile field, not a decimal fraction. A displayed 18/00 represents the highest exceptional-strength band; preserve its raw encoding (check CRE interpretation). When effective strength is not 18, exceptional strength does not select the active adjustment row.

| Score | Major consumers                                           |
| ----- | --------------------------------------------------------- |
| STR   | Melee accuracy, eligible weapon damage, encumbrance, bash |
| DEX   | AC, ranged accuracy, thief skills                         |
| CON   | HP by class, fatigue and applicable racial saving bonuses |
| INT   | Wizard learning restrictions, lore contributions          |
| WIS   | Bonus priest slots, lore and spell-specific logic         |
| CHA   | Reaction and purchase adjustments                         |

```js
function strengthAdjustments(actor, tables) {
  const { str, strExtra } = actor.derived;
  return str === 18 && actor.hasExceptionalStrength
    ? tables.exceptionalStrength(strExtra)
    : tables.strength(str);
}
```

`hasExceptionalStrength` above is a normalized capability/data condition, not an instruction to discard valid exceptional STR on imported creatures. Resolve file column semantics independently: values used for hit bonuses and AC have different signs. STR damage eligibility belongs to the selected weapon header; do not assume all ranged weapons are exempt. INT/WIS lore adjustments may be combined; use appropriate table values. Short-race CON save modifiers are class/race independent of normal save progression, but only apply to eligible categories.

### Required cases

- STR 18/00 and STR 19 must select different adjustment records.
- A timed STR-setting effect changes derived STR but not the original base score; expiration restores it.
- DEX modifier applies to AC even if the actor is using a melee weapon; its ranged hit bonus must not leak into melee attacks.
- Test CON changes on current/max HP and multiclass characters; never apply the warrior CON benefit twice.
- Probe minimum/maximum limits, effect ordering, exceptional-strength overrides, and zero-score death semantics rather than blanket-clamping every score.

### References and inspection targets

- [STRMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/strmod.htm)
- [STRMODEX.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/strmodex.htm)
- [DEXMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/dexmod.htm)
- [HPCONBON.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/hpconbon.htm)
- [INTMOD.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/intmod.htm)
- [MXSPLWIS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/mxsplwis.htm)
- [LOREBON.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/lorebon.htm)
- [SAVECNDH.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/savecndh.htm)
- [CHRMODST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/chrmodst.htm)
- [CRE V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/cre_v1.htm)

## 04. Derived character statistics

> **GemRB.js review — Aligned.** [Actor refresh](../../mechanics/magic/spellcasting.md) rebuilds modified stats and applies live effects. A timed +2 to base 12 should read 14 after every refresh and 12 on expiry. Test a permanent base write separately. Cloning the base alone cannot model a consumed effect or the spellbook.

**Source draft**

### State layers

`base`: persistent CRE stats and level-up changes. `derived`: rebuilt modifiers, including equipment, spells and conditional states. `transient`: current HP, attack scheduler, active action, spell memorization, temporary counters. Use typed fields rather than a single mutable object shared across calculations [D]. Preserve IDS indices in serialization but use named accessors in rules.

```js
function rebuild(actor, ctx) {
  const next = structuredClone(actor.base);
  for (const effect of ctx.orderedStatEffects(actor)) ctx.opcodes.rebuild(effect, next, actor);
  return ctx.finalizeDerived(next, actor);
}
```

No global `sum all bonuses`: a modifier can add, set, scale, impose a bound, contribute a bit or use a custom state machine. Base mutation must occur once, not whenever the stat cache is invalidated. An equipment effect must have a stable source instance and slot ID. Current HP and max HP are separate; an increase in max HP may optionally change current HP (opcode 18). Store raw signedness and bitfields; decode according to CRE and effect formats, not JavaScript's default number interpretation.

### Invariants [D]

- Rebuilding unchanged effects twice gives identical derived stats without repeating HP damage, gold transfers or summons.
- Removing an active bonus does not subtract it twice; rebuild from base.
- Two distinct equipped copies have distinct source IDs even with identical RESREFs.
- Target-dependent attack bonuses are calculated in combat context, not flattened into a persistent character-sheet THAC0.

### Fixtures

Base strength 12 + timed 3 gives derived 15, then returns to 12 on expiry. HP 10/20 with max-only +5 gives 10/25 for the duration. Compare additive and set-mode stat effects applied in opposite orders; treat outcome as opcode-specific [P]. Test load/re-equip ordering and source removal. For scripts, expose whether a trigger reads base, derived or custom state rather than presuming all scripts read derived stats.

### References and inspection targets

- [Stats IDS](https://gibberlings3.github.io/iesdp/files/ids/bgee/stats.htm)
- [Timing modes](https://gibberlings3.github.io/iesdp/appendices/timing_modes.htm)
- [CRE V1](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/cre_v1.htm)
- [Opcodes 18 and stat modifiers](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm)

## 05. Classes, races and kits

> **GemRB.js review — Partial.** [Character creation](../../mechanics/characters/character-creation.md) filters choices by race and class. [Level-up](../../mechanics/characters/progression.md) handles multiple tracks. Splitting 6,000 evenly tests arithmetic only. For the proposed 7→7 and 7→8 cases, check actual ability access and count grants after reload. The loop alone cannot establish reactivation or prevent duplicate grants.

**Source draft**

### Requirements

Model class identity, active class tracks, kit, race, alignment, gender and fallen status independently. Use native CLASS/RACE/KIT/ALIGN IDS identifiers. Kit indices, masks, and proficiency table column identifiers are not interchangeable. Character creation is a separate validation path from loading authored NPCs; never reject existing resources simply because their stats would be invalid in the player UI.

Load eligibility, ability prerequisites, racial modifiers and kit-specific grants from 2DA. CLAB rows represent level-triggered grants; interpret AP (apply resource) and GA (grant ability) entries via spell services, rather than duplicating their mechanics. Keep a grant ledger per class track and level [D].

```js
function advanceTrack(actor, track, targetLevel, rules) {
  for (let level = track.level + 1; level <= targetLevel; level++) {
    rules.grantLevel(actor, track, level);
    rules.applyClabColumn(actor, track, level);
    track.level = level;
  }
}
```

### Multiclass and dual class

Multiclass progresses multiple tracks concurrently, with XP split among tracks and best applicable combat/save progressions in ordinary cases. Dual class freezes the first track; its abilities are inactive until the second track exceeds the former level (subject to restrictions). Do not combine kit bonuses by union indiscriminately. Equipment eligibility includes class/kit flags, special item restrictions and possible overriding abilities such as Use Any Item. Falling as a ranger/paladin may disable grants without replacing every base class field.

### Tests

- Multiclass fighter/mage, 6,000 divisible XP -> 3,000 per track before caps.
- Dual fighter 7 -> mage 7 still inactive; mage 8 reactivates first-class abilities, subject to item restrictions.
- A CLAB level granting an ability exactly once stays once after save/load.
- Test reactivation, kit table column lookup, race eligibility, fallen state and imported creatures with unusual class/kit combinations.

### References and inspection targets

- [KITLIST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/kitlist.htm)
- [KITTABLE.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/kittable.htm)
- [CLABXX00.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/clabxx00.htm)
- [CLSRCREQ.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/clsrcreq.htm)
- [ABRACERQ.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/abracerq.htm)
- [ABCLASRQ.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/abclasrq.htm)
- [DUALCLAS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/dualclas.htm)
- [FALLEN.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/fallen.htm)
- [WEAPPROF.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/weapprof.htm)
- [ITEM_USE.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/item_use.htm)
- [ITM usability flags](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/itm_v1.1.htm)

## 06. Experience and leveling

> **GemRB.js review — Partial.** [Party XP](../../mechanics/characters/progression.md) divides shared awards among living members before personal adjustments and caps. For 101 divided three ways each gets 33 before adjustments. Try a dead fourth member and an undivided award. The synthetic thresholds assume ordered rows. Use XPLEVEL and the active cap for a real class.

**Source draft**

### Data and algorithm

XP thresholds are per class, with kit/class exceptions and table boundaries. Standard BG2:EE campaign total XP cap is 8,000,000; load XPCAP and campaign rules, not a constant shared with BGEE. Separate award amount, distribution scope, cap, eligible level and committed level. Ordinary party XP is split; some scripted awards grant a specific amount to each member. Do not assume both kinds are split.

```js
function eligibleLevel(xp, thresholds) {
  let level = 1;
  for (const row of thresholds) if (xp >= row.minXp) level = row.level;
  return level;
}
```

Level-up transaction: determine target class levels, compute incremental HP, THAC0, saves, lore, skill and proficiency points, spell slots, CLAB grants and high-level ability eligibility; request player choices; commit atomically. CRE-loaded creatures can have nonstandard values. For HP, consult HPCLASS and HPxxx; hit dice end at class-dependent levels and fixed gains follow. CON bonuses and HP rounding for multiclass require separate rules. Difficulty may affect rolled HP; the interface can also expose max-HP options. Never reroll existing levels.

### Fixture thresholds

Synthetic threshold fixture: L1=0, L2=2,000, L3=4,000. XP 1,999 -> L1; 2,000 -> L2; 4,000 -> L3. These exercise the lookup, not a complete BG2 table. Standard fighter thresholds for the first three levels match this fixture.

### Verification

Test odd party XP (e.g. 101 across 3 members), XP capped characters, a dead party member, familiar/summon kills, individual quest XP and multiclass remainder distribution. Probe whether class XP serialization stores total or per-track values in each relevant file; don't infer by display alone. For dual-class characters, ensure dormant track XP doesn't grow. Compare HLA selection count on multi-level jumps and XP cap changes.

### References and inspection targets

- [XPLEVEL.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/xplevel.htm)
- [XPCAP.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/xpcap.htm)
- [XPBONUS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/xpbonus.htm)
- [XPLIST.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/xplist.htm)
- [HPCLASS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/hpclass.htm)
- [HPXXX.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/hpxxx.htm)
- [HPCONBON.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/hpconbon.htm)
- [PROFS.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/profs.htm)
- [PROFSMAX.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/profsmax.htm)
- [LUNUMAB.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/lunumab.htm)
- [LUABBR.2DA](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/luabbr.htm)
- [Actor progression reference](https://github.com/gemrb/gemrb/blob/master/gemrb/core/Scriptable/Actor.cpp)
