# Spec: saving throws and effect resistance

## Effect application

`EffectQueue::AddAllEffects` rolls one shared d100 in the range 0–99, then
asks the target to refresh its cached d20s. Each effect uses that shared
probability roll (`EffectQueue.cpp:653–674`). The first application checks
probability, target level or damage dice, antimagic, opcode immunity,
magic resistance, and saving throws in order (`EffectQueue.cpp:1078–1115`).

Diced effects add caster level to the dice count when `IsVariable` is set.
The count and rolled amount are unsigned effect fields. The roll accepts
signed integers. For `SAVE_FOR_HALF` games, the dice check sets the
half-damage marker when the resource is nonempty and its resref does not
begin with `NEG`. The prefix comparison is case-insensitive. Other games
set the marker when the low two bits of `Parameter2` equal 3
(`EffectQueue.cpp:695–709`, `EffectQueue.h:80`, `Effect.h:91,110`,
`ie_types.h:104`, `Strings/CString.h:203–209`).

Selective magic resistance exempts self-casts, and equipped effects also
bypass the magic resistance roll. The 2nd Edition test compares the shared
roll with the target's resistance. IWD2 instead rolls d20 plus caster level
and twice the caster's Spell Penetration rank. The sequencer activation
exception can proceed after a resisted roll. Effects can still require
a save when their resistance flags skip magic resistance
(`EffectQueue.cpp:951–991,1099–1115`).

## Saving throw bits and cached dice

The effect's save mask uses bits 0 through 4 for spells, breath, death,
wands, and polymorph respectively. These select stat IDs 13, 12, 9, 10,
and 11. IWD2 aliases death to Fortitude, wands to Reflex, and polymorph to
Will. GemRB tests the selected bits in order and stops on the first
success (`Actor.cpp:3259–3277`, `EffectQueue.cpp:1029–1042`).

BG2 CREs store the save bytes at offsets `0x54–0x58` in the order death,
wands, polymorph, breath, and spells. The importer reads signed bytes,
as it does for luck at `0x6d` (`CREImporter.cpp:1306–1310,1331`).
Actor construction primes five d20s: the Scriptable constructor arms
`IF_USEDSAVE`, and `RollSaves` clears the flag after filling the cache.
`GetSavingThrow` rearms it before checking `STATE_DEAD`, so a dead actor
fails and still marks its dice used. The next `RollSaves` refreshes the
cache only if the flag is armed (`Scriptable.cpp:52`,
`Actor.cpp:287,3233–3243,3277–3286`).

## Save modifiers, results, and damage

`CheckSaves` combines the effect's signed saving throw bonus with the
target's school-specific SpellResistance, its ACVsCreatureType bonus
against the caster, and the caster's SpellFocus. Specialist school
bonuses apply outside PST and IWD2. IWD druids also gain +2 against
electricity or fire damage. IWD2 removes the effect's own bonus from the
passed roll modifier because `GetSavingThrow` includes it in the DC
(`EffectQueue.cpp:994–1042`).

- **2nd Edition.** Add modifier and luck to the roll, apply the
  school adjustment and PST's Morte taunt penalty when applicable, then
  compare with the signed save stat. Successful combat feedback is
  suppressed when the save type and total repeat
  (`Actor.cpp:3288–3312`).
- **IWD2.** Add the signed save stat and roll modifier, then compare with
  DC 10 plus signed spell level and save bonus. Additional race, feat,
  class, and difficulty terms follow the target and spell. Trap reflex
  saves resolve the caster in the target's area and add the
  `trapsave.2da` bonus for each nonzero class level when the source is
  a non-actor. The same area lookup supplies the cleric for tyrant's
  dictum (`Actor.cpp:3314–3402`, `GameData.cpp:503–510`).
- **School adjustments.** Match the effect's variable to the 16-bit
  school. Absolute and additive modes produce signed values. Percent
  mode divides the low unsigned 32 bits of the product by 100
  (`Actor.cpp:3244–3257`).

A successful ordinary save drops the effect. Successful save-for-half
effects halve the unsigned damage, except when IWD2 evasion reduces it
to zero and drops the effect. A failed damage save can still halve
the damage through `FailForHalf`. IWD2 Improved Evasion also halves a
failed save when the explicit save-for-half marker is present
(`EffectQueue.cpp:1044–1073`).

## Tests

- `actor-saves.test.js` covers the dice cache, signed roll terms,
  school modifier modes, magic resistance, save-for-half, and evasion.
- `effectqueue-resist.test.js` covers probability, level and dice rules,
  immunity, and resistance gate order.
- `r1636-scriptable-laws.test.js` exercises IWD2 trap and cleric saves
  through the save target's area.
