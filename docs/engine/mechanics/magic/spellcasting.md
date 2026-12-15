# 4. Spells, saving throws, and effects

[Gameplay index](../index.md) · [Executable tests](../../../tests/magic/spellcasting.test.js) · [Cast-time pin](../../../tests/magic/spellcasting.cast.test.js) · [Spell/SpellCast split](../../../tests/magic/spellcasting.split.test.js) · [Save arithmetic](../../../tests/magic/spellcasting.saves.test.js) · [Casting time](casting-time.md) · [Effects](effects.md) · [Split spells](../../../tests/magic/spellcasting.split.test.js)

## Learning, preparing, and spending spells

**GemRB.** Known spells, available spell slots by book and level, and
individual memorized copies are separate state. Preparing a spell
adds a copy to its page if the slot limit permits it. The copy's
usable flag controls whether it can be cast. Casting with depletion
spends a usable copy. Sorcerer-style books also spend the shared
level pool. Rest recharges prepared copies and rebuilds spontaneous
memory. Arcane spell selection, priest access, and learning from
scrolls have different eligibility paths. `core/Spellbook.cpp:281–301,459–500,746–763,853–869`,
`GUIScripts/Spellbook.py:515–674,706–775,860–896`.

**GemRB.js.** `core/Spellbook.js` is the ported spellbook: known spells,
the per-book/level memorization pages and the individual memorized copies
are separate state, `memorizeSpell` respects the slot limit, and
`haveSpell(resref, flags)` walks the memorized copies — a copy whose usable
flag is clear does not count, and `HS_DEPLETE` spends it (the "does
`HaveSpell` ignore the flag" question this page used to raise is answered by
the flag argument itself, `core/Spellbook.js:401–418`; `Spellbook.cpp:281–301`).
Casting depletes through the same code (`depleteSpell`, sorcerer level
pools included), and rest recharges memorized copies and rebuilds
spontaneous memory (`core/Rest.js`). Scroll learning, priest access and
the class/kit eligibility paths are the GUIScripts side
(`GUIScripts/Spellbook.js`, `Spellbook.py:515–674,706–775,860–896`).
[CRE spell records](../resources/cre-v1.md#4-section-entries) ·
[Scroll-scribing pin](../../../../packages/engine/test/r2208-scroll-scribing.test.js) ·
[Casting code](../../../../packages/engine/src/core/Scriptable/Scriptable.js)

## Script casting and impact

A cast is an action, not a function call: `SpellCore` starts it, `CastSpell(Point)` gates it,
`SpellCast` computes the delay and applies the feature block, and only the arrival of the countdown
finishes it. The ladder, with the span for each rung (`core/GameScript/GSUtils.cpp` and
`core/Scriptable/Scriptable.cpp`):

1. **Resolve the resref** — from the action's numeric spell id or its explicit resref
   (`GSUtils.cpp:2255–2265`); an IWD2 marked spell uses `objects.LastMarkedSpell` instead
   (`:2245–2251`). The result is stored in `SpellResRef` (`:2262`, `:2421`) and is the cast's
   identity from here on.
2. **Resolve the level** — `SC_SETLEVEL` takes it from the action: `int0Parameter` when the action
   named a resref, `int1Parameter` when it named a spell id (`:2269–2276`). Zero means "use the
   caster's level", and it is resolved lazily at cast end, per spell type (`:954–961`).
3. **Cheap gates, in order** — an immobile sender releases the action (`GSUtils.cpp:2281–2284`); a target that
   cannot be seen (invisible, not active-and-visible, or `IE_AVATARREMOVAL`) releases with
   `targetunreachable` (`:2304–2318`); range and line of sight walk the caster closer and return
   (`:2321–2340`); the modal is cleared and the caster faces the target (`:2342–2349`).
4. **`SC_AURA_CHECK`** — with a dirty aura the action simply returns and is retried next tick
   (`:2352`), never released (see [casting time](casting-time.md) for the cooldown itself).
5. **`CastSpell(Point)`** — `HandleCastingStance` refuses a spell the caster does not know or have
   memorized (`:1269–1272`, `:1306–1309`), `CanCast` runs the concentration-side checks
   (`:1099–1178`), then `CheckWildSurge` may replace or abort the spell (`:1425–1494`).
6. **`SpellCast`** — the delay and the feature block ([casting time](casting-time.md) owns the
   arithmetic).
7. **The countdown** — `SpellCore` stores the returned duration in `CurrentActionState` and clears
   its own first-tick flag (`:2375–2379`); every later tick takes the other arm
   (`:2364–2365`) and decrements it by one. The cast resolves on the tick the counter reaches
   zero, when the same function calls `CastSpellEnd` (stored actor target) or `CastSpellPointEnd`
   (`:2392–2397`), which fire the projectile and the `spellcast*` triggers. An instant cast has
   duration 0 and finishes inside the call that started it.

Two consequences a reader usually gets wrong. First, the countdown is _action state_, not a timer
inside `SpellCast`: `SpellCast` returns a number and never schedules anything. Second, the argument
`CastSpell*End` receives is named `keepStance` upstream, but `SpellCore` passes its `SC_INSTANT`
flag (`:2394`, `:2397`), so "instant" also means "keep the stance and stay silent".

### The `Spell` record and `Scriptable::SpellCast`

`Spell` is the decoded SPL file; `Scriptable::SpellCast` is the engine step that turns it into a
cast. They are separated by a **copy**: `SpellCast` fetches the cached record and clones it before
using it (`:1348–1349`), and releases the cache reference at the end (`:1411`). The copy is not
defensive style — `Spell::GetEffectBlock` rewrites the records it is handed
(`Effect& fx = features->at(i)`, then `fx.CasterLevel`, `fx.Duration`, `fx.SourceFlags`,
`fx.Target`, `Spell.cpp:216–284`), so a second cast of the same spell would otherwise start from a
record the first one already rewrote (an unknown target already forced to preset, `:265–270`). The
port keeps the same shape (`#copySpell`, `core/Scriptable/Scriptable.js:1098–1107`) and
[`spellcasting.split.test.js`](../../../tests/magic/spellcasting.split.test.js) pins the observable
law: two casts of one cached record leave it byte-for-byte unchanged.

### Cast time

`ct = header->CastingTime`, capped by a `CastingSpeedModifier` record with `Parameter2 == 2`,
reduced by the signed `IE_MENTALSPEED`, clamped to `[0, 10]`, then
`ticks = ct × round_size / 10` (`:1360–1379`). Two independent knobs share one record:
`Parameter2 == 2` _selects_ the record (it is also the mod type the handler passes to `NewStat`),
and `Parameter1` is the cap — the cap applies only while it is under 10 and under the header time,
and when it does, mental speed is not subtracted at all (`Scriptable.cpp:1365–1375`, the handler at `FXOpcodes.cpp:5557–5563` only
passes the record on).
[casting-time.md](casting-time.md) owns the derivation of `round_size` (**90** ticks on BG2:EE,
from the vendored `unhardcoded/bg2/gametime.2da` — the retail install ships none) and its pin;
the vectors are `4 / mental 2 → 18`, `4 / mental −3 → 63`, `4 + cap 2 / mental 3 → 18` (not 9),
`4 + cap 12 / mental 1 → 27`, and the clamp at `40 → 90`
([`spellcasting.cast.test.js`](../../../tests/magic/spellcasting.cast.test.js)).
Depleting script casts carry `SC_DEPLETE` into `CastSpell` (`GSUtils.cpp:2367`), and the spend
happens in `Actor::HandleCastingStance`: with `deplete` set it asks
`spellbook.HaveSpell(resref, HS_DEPLETE)` — the flag that spends one memorized copy — and refuses
the cast when that fails, except under 3E rules (`Actor.cpp:4201–4213`). Concentration is not decided here: the damage/threshold side is
[spell-disruption.md](spell-disruption.md)'s, and the gate that consumes it is
`InterruptSpellcasting` (`GSUtils.cpp:2191–2233`), called from `SpellCore` between the cast and its
completion (`:2380`, `:2386`) and again on the point-cast path (`:2500`, `:2505`) — never from
`CanCast`, whose own last gate is `actor->ConcentrationCheck()` (`Scriptable.cpp:1173`).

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
definitions, and the bam/aoe scale factor (`core/Projectile.js:1031,
:1104, :2101, :2231`). Area-target selection is `SpecialSpell.AreaTarget` (32,
`GameData.h:59`) at both click-to-cast gates — the hover/target-mode gate
(`GameControl.cpp:1470`) and the click gate (`:2368`), ported at
`core/GUI/GameControl.js:2428–2432` and `core/GUI/GameControl.js:2899–2901`.
`core/Spell.cpp:234–289`, `core/Projectile.cpp:411–516,555–646,1303–1355,1490–2042`.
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
`core/Scriptable/Actor.cpp:3233–3399`.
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

The executable opcode set is the
[handler registry](../../../../packages/engine/src/plugins/FXOpcodes/handlers.js): a decoded
effect runs only when a descriptor exists for its number, and the port logs the opcode it skipped
when none does (`core/EffectQueue.js:1221`). The registry's shape, the descriptor flags and the
opcode tables are [effects.md](effects.md)'s; how much of the retail corpus that covers is a
measurement, so this page points at [port-status.md](../../port-status.md) instead of quoting a
number.

The save arithmetic of §"Saving throws, probability, and resistance" is pinned
by [`spellcasting.saves.test.js`](../../../tests/magic/spellcasting.saves.test.js)
through the real `Actor.getSavingThrow`: the 2E sum with its Luck term and the
`>=` comparison, all three `AdjustSaveVsSchool` modes (and its per-school
targeting), and the 3E arm that keeps the school rewrite but drops Luck and the
table.
