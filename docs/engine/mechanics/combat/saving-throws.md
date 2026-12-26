# Saving throws and effect resistance

[Controlled tests](../../../tests/combat/saving-throws.test.js) · [BG2:EE spell scan](../../../tests/combat/saving-throws.bg2ee.test.js) · [The 2nd-edition chain](../../../tests/combat/saving-throws.chain.test.js) · [Save bits and CRE order](../../../tests/combat/saving-throws.bits.test.js) · [Game features](../runtime/game-features.md) · [Random draws](../runtime/random-draws.md) · [Casting and impact](../magic/spellcasting.md#script-casting-and-impact)

A spell may contain several effects. Decide separately whether each reaches its handler. Preserve the percentile shared by the block, the five dice owned by each actor and the mutation of an individual effect's parameters. Rolling a new percentile or d20 inside each effect changes which combinations of effects can land together.

## Effect application

In GemRB EffectQueue.cpp:653–687, AddAllEffects draws one integer R = d100 − 1, then calls RollSaves on the supplied target if present. Both operations precede the loop, even for an empty queue. Stamp R on each source effect and submit a copy with owner, target and destination. The explicit target is the one offered a refresh here. Do not infer a refresh for every recipient of later targeting expansion.

Start the block result at FX_NOT_APPLIED. A non-dropped result promotes it to FX_APPLIED. An FX_ABORT stops the loop and returns FX_NOT_APPLIED even after earlier successes. There is no rollback in this loop.

For first application set FirstApply and copy the target position when available. With an actor owner and probability minimum 100, replace the maximum with the owner's safe stat indexed by the old maximum, narrowed to 16 bits, and set the minimum to zero. Run the following gates only when resistance checking is requested on first application. Reprocessing an attached effect does not repeat these rolls (EffectQueue.cpp:1078–1115,1140–1167).

| Step | Operation                                                       | Early result                                            |
| ---- | --------------------------------------------------------------- | ------------------------------------------------------- |
| 1    | Require minimum ≤ R ≤ maximum                                   | Outside the interval, drop                              |
| 2    | Prepare dice or check level as described below                  | Outside an enabled bound, drop                          |
| 3    | Test target existence, PST state antimagic and SS_ANTIMAGIC     | Missing target or applicable antimagic state returns −1 |
| 4    | Search the target for live opcode immunity matching this opcode | First immunity drops, second immunity aborts the block  |
| 5    | Only for resistance byte exactly 1, check magic resistance      | On resistance drop unless this is Sequencer:Activate    |
| 6    | Check ordinary save bits and apply the outcome table            | Return the table result                                 |

Here −1 means continue applying the effect. A drop means FX_NOT_APPLIED. On a drop or abort the first-application caller sets timing to JUST_EXPIRED and returns before hostile notification. In particular, step 3 bypasses subsequent defenses. It does not itself cancel the effect. An immunity or another handler can still determine the ultimate outcome.

### Dice and level gate

For EFFECT_DICED in the older games, if IsVariable is nonzero add caster level to DiceThrown as an unsigned 32-bit word. This is a whole-field test. Roll the resulting count and DiceSides with Parameter1 as the additive term, passing signed 32-bit arguments. Store the result as unsigned Parameter1. Set the half marker to 1 in either applicable case below. Leave an existing marker intact otherwise.

**The Enhanced Editions add nothing (DICE-SPECIAL-1, rule 25).** There the field holds flags: 0x100 is "save for half" (IESDP opcode 12), and the damage of 106 spells and items of BG2:EE carries it. Upstream tests the field all the same (`EffectQueue.cpp:698–700`), so a level 10 Fireball rolled 20d6. The EE files already have one ability for each caster level with its own number of dice. Pinned by `r2337-bolts-drains-dice.test.js` and `tests/integration/spell-damage.test.js`.

The half marker:

- With SAVE_FOR_HALF enabled, require a nonempty resource without a case-insensitive NEG prefix.
- With it disabled, require (Parameter2 AND 3) = 3. This is the initial setting for all seven BG and IWD profiles in the [feature matrix](../runtime/game-features.md).

Return from the level gate immediately after this preparation. For other opcodes skip level bounds for EFFECT_NO_LEVEL_CHECK, EFFECT_NO_ACTOR, a missing target or target mode SELF. Otherwise compare signed GetXPLevel(true) with the positive signed minimum and maximum inclusively. For embedded effects, if either dice field is nonzero the importer maps sides to minimum and count to maximum (EFFImporter.cpp:45–51, EffectQueue.cpp:690–744, EffectQueue.h:80, Effect.h:91–118).

### Resistance and probability share a draw

Timing modes 2, 5 and 8 bypass magic resistance. So does equal CasterID and target global ID when SELECTIVE_MAGIC_RES is enabled. BG1 and classic IWD start with selective resistance off. BG2, HoW, both BG Enhanced Editions and the port's IWD:EE start with it on. None of these exemptions skips the saving throw.

In 2nd Edition resist when R < signed IE_RESISTMAGIC. Equality passes. With range [20,49] and resistance 40, only 40 through 49 reach the next step. This gives 10 of 100 rolls, assuming every other gate passes. Multiplying two independent probabilities would incorrectly give 18 of 100. In general the count is max(0, min(99, maximum) − max(0, minimum, resistance) + 1) when the ordinary resistance comparison applies.

IWD2 instead draws d20 and resists when signed32(caster level + roll + 2 × Spell Penetration rank) < signed32(resistance). A missing caster contributes no feat bonus. A resisted sequencer activation can still reach the save check after resistance feedback (EffectQueue.cpp:251–257,746–761,951–991,1099–1115).

## Saving throw bits and cached dice

Read little-endian 48-byte embedded effects. Byte +0x0d is resistance, +0x12 maximum probability and +0x13 minimum. Dwords +0x1c and +0x20 hold dice count and sides. Keep the entire mask at +0x24 and interpret the dword at +0x28 as signed when adding the bonus. GemRB splits +0x2c into IsVariable and IsSaveForHalfDamage, two consecutive unsigned 16-bit words. Its V2 writer emits zero for the latter word (EFFImporter.cpp:82–109,136–141,237–241).

| Category index | Mask | 2nd Edition              | CRE V1 byte | Stat ID | IWD2      |
| -------------: | ---: | ------------------------ | ----------: | ------: | --------- |
|              0 | 0x01 | Spells                   |        0x58 |      13 | Unused    |
|              1 | 0x02 | Breath                   |        0x57 |      12 | Unused    |
|              2 | 0x04 | Paralyze, poison, death  |        0x54 |       9 | Fortitude |
|              3 | 0x08 | Rod, staff, wand         |        0x55 |      10 | Reflex    |
|              4 | 0x10 | Petrification, polymorph |        0x56 |      11 | Will      |

Use signed CRE bytes for these thresholds and for luck at 0x6d (CREImporter.cpp:1306–1310,1331). The comparison reads modified stats. Never index the CRE sequentially in mask order. IESDP file_formats/ie_formats/cre_v1.htm:323–347 lists a nominal 0–20 range. NearInfinity CreResource.java:1660–1664 preserves the same field order.

Only mask AND 31 participates in this loop. In particular bits 5–9 have separate EE opcode 322 meanings. Preserve other flags for their consumers. For games without HAS_EE_EFFECTS, if bit 25 or 23 is present, GemRB clears bit 25 and sets internal bit 23 on read, reversing the mapping on write (Effect.h, EFFImporter.cpp:54–64).

### Who owns each roll

1. Actor construction starts with IF_USEDSAVE armed and primes the five slots. Cache the configured SAVING_THROW_DICE_SIDES on the first RollSaves call as an unsigned byte. Shared miscrule.2da supplies 20.
2. On RollSaves with the bit clear, consume no draws. Otherwise draw five independent integers from 1 through sides in index order and clear the bit.
3. For each selected bit in increasing index order, GetSavingThrow arms the bit and reads the cached die. A dead target immediately fails without changing the feedback pair. Testing another category or effect does not refresh the cache.
4. Stop at the first successful category. If none are selected, the saved result is false and no slot was used. At the next refresh all five slots change together if any attempt armed the bit.

See Scriptable.cpp:52, Actor.cpp:285,3233–3242,3258–3275,3276–3285 and Actor.h:301–306; the `3276–3285` span is a slice — the static saving-throw table and the head of `GetSavingThrow`.

### Competing interpretations

GemRB EffectQueue.cpp:1029–1042 tests each selected category until success. IESDP _data/file_formats/eff_v1/header.yml:182–222 instead describes a roll against the best selected save. NearInfinity BaseOpcode.java:350–366,1322–1327 identifies the bits and bonus. WeiDU src/tph/include/g_macros.tpa:202–210 writes both dwords and the special field. Neither tool selects the winning die.

For mask 3, spell threshold 5 and breath threshold 18, a spell die of 3 fails. The cached breath die of 18 succeeds by equality. Testing only the easier spell category would fail. With independent fair d20s and no modifiers the GemRB success probability is 1 − (4/20 × 17/20) = 83%, versus 80% for the easier category alone. Use the ordered loop for GemRB compatibility. The stock data below cannot settle retail behavior.

## Save modifiers, results, and damage

### Build the modifier once

Begin with signed32(SavingThrowBonus). Add the target's SpellResistance effects matching PrimaryType. With an actor caster add the target's ACVsCreatureType bonus against that caster and subtract the caster's matching SpellFocus effects. Missing effect references contribute zero. Use the same modifier for every selected bit.

- For the two school sums, match opcode and exact Parameter2 including zero, then sum Parameter1. Restrict these sums and the creature bonus to live effects. The low timing byte must be 0, 1, 2, 8, 9 or 10.
- For the creature bonus, zero Parameter1 always qualifies. Otherwise Parameter2 values 0–8 select faction, team, EA, general, race, active class, specific, sex or alignment respectively for exact comparison with Parameter1. Value 9 requires an intersecting class mask. The default switch branch imposes no extra restriction. Add Parameter3 for each match, substituting 2 when zero.
- For a nonzero school outside PST and IWD2 subtract the caster's specialist bonus when present and add the target's. Each bonus is 2 for a mage with nonzero mage level, modified kit different from KIT_BASECLASS and kit bit (school + 5) set. Otherwise it is zero.
- Add 2 once when IWD_REST_SPAWNS is active, the opcode resolves to Damage, the target has a druid level and Parameter2 AND 0x000c0000 is nonzero. This covers electricity and fire, including both together. Classic IWD and HoW enable it. The port's IWD:EE profile disables it.

See EffectQueue.cpp:994–1027,1299–1317,1885–1960, Actor.cpp:612–622 and includes/damages.h.

### Resolve a 2nd Edition category

Add cached die, modifier and modified luck with signed 32-bit interpretation. Apply the school adjustment below. In PST for SPIN101 except opcode 45 subtract GLOBAL Morte_Taunt. Success requires total ≥ signed32(modified category stat). There is no automatic failure on 1 or success on 20 in this path.

With combat feedback enabled, emit the localized SaveSpell + index label and adjusted total only on success when (index, total) differs from the previous pair. Initialize both previous fields to all ones. Store the new pair even on failure and with feedback disabled. A failure at 12 followed by a threshold change and a success at 12 in the same category can therefore be silent. Refreshing dice leaves the pair intact (Actor.cpp:3282–3312).

### School adjustment

Use the single SaveVsSchoolModifier returned by the target's HasEffect query. Require a matching IsVariable and the low 16 bits of the incoming school. Parameter2 = 1 replaces the total with signed32(Parameter1). Mode 2 multiplies the current total by Parameter1, keeps the low unsigned 32 bits and divides by 100 rounding down. Other modes add Parameter1 and reinterpret the sum as signed32. For example −1 times 100 yields 4294967196 after wrapping, then 42949671. Apply this adjustment before the PST term in 2nd Edition and last in IWD2 (Actor.cpp:3244–3256,3285–3299,3386–3398).

### IWD2 branch

IWD2 uses separate rules from IWD and IWD:EE. Subtract the effect's own signed bonus from the assembled modifier and include it in DC = 10 + signed spell level + signed bonus. GemRB marks this separation as uncertain. Total starts at die + signed category stat + remaining modifier. Omit luck. Apply these cumulative rules (Actor.cpp:3314–3399, GameData.cpp:503–510).

| Gate                                                                      | Change                                                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Fortitude, opcode 25                                                      | +2 for base race 4, +2 for Snake Blood, +4 for Resist Poison                                                        |
| Reflex, caster resolves to a non-actor in the target's area               | Add trapsave.2da lookup for every class with a nonzero level                                                        |
| Will, modified EA < 30, source other than SPWI420, current area available | +4 once for an unsilenced level 2+ paladin among other living scheduled allies within query radius 10, ignoring LOS |
| Will                                                                      | +2 for opcode 24 and base race 5, +2 for subrace 0x20001                                                            |
| Will, local caster is an actor with cleric levels                         | Increase DC by 1 if the **target's** base kit contains 0x200000                                                     |
| Modified EA differs from EA_PC                                            | Add the configured difficulty save modifier                                                                         |
| Racial adjustments                                                        | +2 for base race 2 or 3 versus school 4, race 6 versus school 5, or race 4 versus resistance values ≤ 1             |
| Class adjustments                                                         | +2 for monk level ≥ 3 versus school 4, +2 for mage level and base kit bit (school + 5)                              |
| Opcode 5 and source **different from** SPIN108                            | Replace DC with 5 plus the game-wide caster actor's Animals skill, adding zero if unresolved                        |

Apply the school adjustment and accept equality. The success and failure messages ROLL22 and ROLL23 receive the original roll, save, passed modifier, spell level and bonus. They do not enumerate all the adjustments above.

### Outcome table

Use unsigned floor division for every halving. Define half as a nonzero IsSaveForHalfDamage or a Damage opcode with IsVariable bit 0x100. This permits an explicit marker on another opcode. The failure test for 0x200 is restricted to Damage (Actor.h:375–376, EffectQueue.cpp:1044–1076).

| Result                                                  | Mutation and return                                                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Saved, no half                                          | Drop                                                                                                                                |
| Saved, half, IWD2 thief level > 1 or nonzero monk level | Set Parameter1 to zero, emit evasion feedback and drop                                                                              |
| Saved, half, otherwise                                  | Halve Parameter1 and continue                                                                                                       |
| Failed or no selected category                          | Halve for Damage with IsVariable bit 0x200. Independently halve again for IWD2 Improved Evasion with explicit half marker. Continue |

The evasion message uses Evaded2 for an empty source or SourceType other than 2. Otherwise resolve the spell name, set token RESOURCE and use Evaded1. On failure both halvings can apply to 19, producing 9 then 4. A zero result alone does not change the return code.

### Executable 2nd Edition example

Supply thresholds in category order. Here the modifier includes all precomputed terms, luck is separate and there is no school adjustment. A null result means no successful category.

```js
function firstSave(mask, dice, thresholds, modifier, luck) {
  for (let i = 0; i < 5; i++) {
    if (!(mask & (1 << i))) continue;
    const total = (dice[i] + modifier + luck) | 0;
    if (total >= (thresholds[i] | 0)) return i;
  }
  return null;
}
const dice = [3, 18, 12, 1, 20];
const thresholds = [5, 18, 13, 1, 21];
console.assert(firstSave(3, dice, thresholds, 0, 0) === 1);
console.assert(firstSave(5, dice, thresholds, -1, 2) === 2);
console.assert(firstSave(0x1000000, dice, thresholds, 0, 0) === null);
console.assert(firstSave(8, dice, thresholds, 0, 0) === 3);
console.assert(firstSave(16, dice, thresholds, 0, 0) === null);
```

## Tests

The [scan procedure and exclusions](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-saving-throws-2026-12-13.md) count distinct referenced 48-byte records per indexed SPL V1 resource. Selected means any of bits 0–4. The resistance and bonus columns are subsets of selected. Upper only means nonzero mask with all five low bits clear.

| Installation | Spells | Records | Selected | Resistance 1 | Bonus < 0 | Bonus > 0 | Upper only |
| ------------ | -----: | ------: | -------: | -----------: | --------: | --------: | ---------: |
| BG2 demo     |    965 |   17979 |     1980 |         1792 |       777 |        61 |          0 |
| BG:EE        |   1206 |   26177 |     2669 |         2412 |      1025 |       217 |        190 |
| BG2:EE       |   1648 |   31529 |     3052 |         2649 |      1256 |       207 |        127 |
| IWD:EE       |   1225 |   56524 |     5737 |         5397 |      1955 |        19 |        159 |

No sampled record had multiple ordinary save bits or a nonzero word at +0x2e. The dice gate can still set a half marker at runtime. In BG2:EE SPWI213 index 0 has opcode 39, mask 4 and bonus +2. SPWI304 index 1 has opcode 12, mask 0x01000001 and bonus zero. Both have resistance 1. The latter selects just the spell die.

The controlled suite checks all 32 masks against all 32 possible success patterns, plus feedback, cache refresh, magic resistance, modifiers and halving.

Round 22 re-measured the whole damage path against the oracle — **240,236 assertions, one mismatch** (a `MOD_PERCENT` product-width corner in `Actor::Damage`, unreachable with shipped data; `SAVE22-F1`, fixed in r2112) — including `GetSavingThrow`'s entire stat space (238,841 cases), the save-for-half / evasion / improved-evasion ladder, magic resistance ahead of the save (step 5 before step 6, and a resisted `Sequencer:Activate` still reaching the save), the resistance ordering, the `maximum_values` clamp on save and resist stats (negatives included) and the `Resource`/`VariableName` union alias through the EFF v2 reader. [Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round22-casting-drag-saves-2026-12-16.md) · [Pins](../../../../packages/engine/test/r2112-round22-pins.test.js)
[The chain test](../../../tests/combat/saving-throws.chain.test.js) pins the modifier
build and the school adjustment with literal totals: the replace / multiply / add
modes (including the `−1 × 100 → 42 949 671` unsigned wrap), the `ieWord(school)`
guard, the specialist bonus table, the exact-`Parameter2` school sums against the
unfiltered creature sum (`Parameter3` 0 → 2), and an unresolved effect reference
contributing zero. [Save bits and CRE order](../../../tests/combat/saving-throws.bits.test.js) pins the index→stat vector as a literal (`13, 12, 9, 10, 11`) and drives each of the five mask bits through the real actor with exactly one threshold low, so a swapped table entry fails the behavioural test and not only a constant comparison; it also decodes a synthetic CRE V1.0 whose bytes `0x54`–`0x58` read 11–15 and asserts the stats land as `9/10/11/12/13 = 11/12/13/14/15`. The [engine tests](../../../../packages/engine/test/actor-saves.test.js) additionally exercise school modes and evasion. See effectqueue-resist.test.js for gate order and r1636-scriptable-laws.test.js for local caster resolution.
