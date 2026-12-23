# Worked gameplay examples

[Gameplay index](../index.md) ·
[Verification checklist](checklist.md) ·
[Tick-level pins](../../../tests/verification/worked-examples.ticks.test.js) ·
[Executable tests](../../../tests/verification/worked-examples.test.js) ·
[Combat vectors](../../../tests/verification/worked-examples.combat.test.js)

These examples isolate rules that are easy to confuse when several systems
run in the same tick. Values marked synthetic are inputs to a test or a
calculation. The opening and quest examples use authored BG2 demo resources.

## Fresh campaign versus return to the same room

1. On a normal new game, `START.NORMAL.AREA` selects `START_AREA` in
   `STARTARE`. Column 0 gives AR0602. Slot 1 uses column 0 of
   `START_XPOS` and `START_YPOS` in `STARTPOS`, yielding (3741, 2801).
   GemRB's own `unhardcoded/bg2/start.2da:4` leaves `NORMAL`'s ROT cell
   as `*`: `GetRowIndex("*")` is −1, the cell reads 0, and
   `ClampToOrientation` keeps it — south, orientation 0. (The demo ships
   `STARTARE` and `STARTPOS` but no `START.2DA`; that table is GemRB's.)
2. Returning from AR0601 uses the destination ARE entrance
   `Exit0601`. Its raw (1993, 316) and facing 2 produce (2025, 316)
   after the +32 X entrance adjustment, before any host landing
   adjustment. This arrival can share the same ARE resref as step 1.
3. Restoring a save takes the actor's recorded position and orientation.
   A save made away from both of those points should restore the recorded
   position. A developer area preview has its own first-entrance or
   center fallback.

`core/Game.cpp:393–431`, `core/Map.cpp:285–330`.
[Real placement measurements](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#player-start-and-rendering-details) ·
[Travel tests](../../../../packages/engine/test/boot-scripts.test.js)

## Attack resolution with fractional APR and typed damage

For a synthetic actor with raw CRE APR 7, importing doubles it to 14
and subtracts 11, storing 3 — the half-attack count `InitRound` halves.
Stored APR 3 produces 2 then 1 swings as the actor's
round flag alternates. Treat those as per-round counts. GemRB applies
initiative before the first swing. The [port](../../../../packages/engine/src/core/Scriptable/Actor.js) advances nextAttack from the previous deadline by the integer swing interval. See [attack scheduling](../combat/attack-resolution.md#from-attack-order-to-swing).

For one ordinary swing, take base THAC0 20, weapon hit bonus +2 and a
valid Strength bonus +1. Effective THAC0 is 17. With defense 5, a d20
of 12 misses at equality and 13 hits: the comparison is strict
(`roll + defense > toHit` under BG2's reverse-to-hit,
`core/Scriptable/Actor.cpp:7562–7575`). With the target asleep, the
provisional check succeeds even on a natural 1, because an immobile
target is hit before the dice are read. The
[worked-example test](../../../tests/verification/worked-examples.test.js)
pins both the tie and the asleep-target case. The [fumble gate](../combat/attack-resolution.md#ordered-decision-and-side-effects) can still cancel it. If the landed hit deals
8 points of a damage type with 25% resistance, reduction is 2 and HP
falls by 6. At 100% resistance, a hit can connect and leave HP unchanged.
`plugins/CREImporter/CREImporter.cpp:1302–1305`,
`core/Scriptable/Actor.cpp:6814–6849,7455–7485,7530–7574,7815–7875`.
[Damage and APR details](../combat/attack-resolution.md) ·
[Resistance effect tests](../../../../packages/engine/test/r1794-fx-pins-resistance-family.test.js)

A separate synthetic case starts at 4 HP with no minimum-HP effect.
A stunning hit of 6 computes `below1hp = 6 − 4 + 1 = 3`. With no
existing live helpless effect, the duration is
`2 × 6 + 3 × 15 = 57` seconds. Actual damage is limited to 3, so
the actor remains at 1 HP. A matching live effect extends its duration
by the additional term instead. The upcoming actor effect pass
asserts sleep and helplessness.
`core/Scriptable/Actor.cpp:4438–4454`.
[Stunning and duration details](../characters/stat-modifiers.md#sleep-on-fists-lethal-stunning-damage--statehelpless-39-round-54)

## Casting, saves, and recurring effects

An ordinary SPL header with casting time 4 and no mental speed
adjustment uses 4/10 of a round. BG2:EE's `gametime.2da` gives
`ROUND_SECONDS` 6 at 15 ticks per second, so the round is 90
ticks and the cast is 36 ticks. The scripted cast takes that
round from the clock rather than from a constant
(`core/Scriptable/Scriptable.js:1332`), so the oracle and the
port agree; 24 ticks is what the same header would cost on a
4-second round. The spellbook's browser instant path takes
neither countdown. On the scripted projectile path a self effect
can land at cast end and the target effect later at impact.
`core/Scriptable/Scriptable.cpp:1346–1390`, `core/Spell.cpp:234–289`.
The [worked-example test](../../../tests/verification/worked-examples.test.js)
drives both rounds through the real clock, so a hard-coded round fails there.
[Casting paths](../magic/spellcasting.md#script-casting-and-impact)

For a synthetic save mask `0x05`, check spells and death in that
order. If save vs spell is 16, the spell-category roll is 14,
the effect modifier is −1, and Luck is +2, the total is 15 and
fails. If the death-category roll is 12 and its threshold is 13,
the same adjustments give 13, so the death save succeeds and
drops a normal effect. This uses two categories from one cached
set of d20s. Damage resistance is a later calculation for a
damage effect that reaches its target.
`core/EffectQueue.cpp:994–1076`, `core/Scriptable/Actor.cpp:3233–3399`.
[Saving throw vectors](../combat/saving-throws.md)

At logical tick 30, consider a poison with a one-second cadence
on a 15-tick clock. It can tick immediately because 30 is a
multiple of 15. A one-second regeneration effect first records
tick 45 as its deadline, and its strict guard allows healing
on tick 46. On an uninterrupted refresh loop the following
regeneration tick is 62. This separates poison's clock boundary
from regeneration's per-record timer. It also separates poison
damage resistance from the poisoned state.
`plugins/FXOpcodes/FXOpcodes.cpp:1921–2024,3478–3535`.
[The tick pin](../../../tests/verification/worked-examples.ticks.test.js) drives the
regeneration deadlines (45, 46, 61, 62) through the real `State:Regenerating`
handler; poison's `GameTime % timeStep` gate stays a source reading because that
handler also constructs a nested effect.
[Poison and regeneration](../items/equipment-effects.md)

## Access checks, inventory, and merchant price

With Lock Picking 45, a pickable difficulty-45 lock succeeds
at equality. A difficulty-100 lock takes the unpickable branch.
An opened lock and a disarmed trap are distinct state changes.
Test the trap's detected flag, the lock, and the open state
independently. When a trap fires, verify its trigger and script
execution as well as the visible cue.
`core/Scriptable/Highlightable.cpp:53–79,171–238,270–316`.
[Thieving mechanics](../characters/thieving.md)

For a synthetic pack with 7 units of one resref and a cap of 10,
adding 5 through the cap-aware merge leaves stacks of 10 and 2,
and a merge that fits entirely empties the source stack. A charged
non-stackable item keeps its own usage count. The
[worked-example test](../../../tests/verification/worked-examples.test.js)
pins both the capped and the fitting merge.

For upstream merchant pricing, a 90 gp item with 2 of 3 charges is
valued at 60 gp before markup. With 135% SellMarkup and 95%
reputation, zero Charisma adjustment gives a truncated markup
of 128%, then a final price of 76 gp. The chain truncates the
combined percentage first, `floor(markup × reputation / 100)`, and
then applies it to the price: a 150% markup at 95% reputation is
142%, so a 100 gp basis is 142 gp and a 1,000 gp basis is 1,420 gp.
The port's `getRealPrice` (`core/StorePricing.js`) uses the same two
floors, so all three figures match; the worked-example test pins
76, 142 and 1,420 gp, and `packages/engine/test/barter-price.test.js`
pins the rest of the chain.
`GUIScripts/GUISTORE.py:1747–1800`.
[Inventory representation](../items/inventory.md) · [Commerce](../items/commerce.md)

## Waste Golem quest and saved state

In the authored AR0602 route, take `MISC4A` from
`RielevTable`, then take the `IGOLEM1` transition out of
state 13. It transfers the stone to the golem and sets the
area's `WasteGolem` variable. The golem's normal script opens
Door07 and unlocks and opens Door12, Door03, and Door06. At
phase 24 it sets `DoorsOpen`, then a later response can advance
the phase to 25. A recovery response that ran alongside the
patrol would change the result. The 3,000 XP party reward
gives two living members 1,500 each on the demo, where the
Wisdom XP bonus table is absent.

Save after the hand-in and restore. Verify that the stone has
left the pack, the XP shares persist, the restored door and
area-variable state agree, and a replay of the reward condition
does not issue a second reward. Include a return to a previously
visited area to exercise restored ARE state as well as GAM
party state. `core/GameScript/Actions.cpp:2988–2992,4151–4160`,
`core/GameScript/GameScript.cpp:1859–1926`,
`core/Game.cpp:1228–1270`.
[Authored script trace](../scripting/bcs-interpreter.md#20-the-waste-golem-passage-in-ar0602) ·
[Campaign integration](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#integrated-dungeon-encounter)
