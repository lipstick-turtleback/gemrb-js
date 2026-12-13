# BG2 engine mechanics verification checklist

Use this checklist to audit classic Baldur’s Gate II: Shadows of Amn
behavior against the local GemRB oracle. Audit Throne of Bhaal,
Enhanced Edition, and other game branches separately. Start with the
[gameplay reference](../index.md) and the existing subsystem
specs. Priorities below follow the dependency order for a playable
campaign.

Run [the executable specification tests](../../../tests/README.md) with `npm run test:docs`. Use `npm run test:docs:coverage` to identify chapters that still need direct cases.

## Setup and evidence

1. Record the grb-js revision, working-tree changes, and GemRB checkout
   revision or archive identity. Record game variant, difficulty, relevant
   feature flags and preferences, and whether the data is demo, retail, or
   synthetic.
2. Keep `_blobs_/gemrb-master` read-only. Use the existing specs for
   rules already traced. Open upstream source when a claim is missing,
   suspect, or tied to a different revision. Cite paths relative to
   `gemrb/`, with function names and line ranges.
3. Trace each case from the ordinary entry point to the state it changes.
   For example, exercise the browser Attack command, the BCS action
   queue, and the eventual hit or miss. Direct invocation is useful
   for isolating numeric rules. Browser rendering or a log alone is
   insufficient evidence for a simulation change.
4. Pin controlled rolls and clocks. Record the initial state, inputs,
   expected GemRB result, actual port result, relevant state deltas,
   and random draws or ticks consumed. Cover an ordinary result, the
   exact boundary, and a refusal or invalid input for each rule where
   applicable.
5. Use synthetic fixtures for isolated branches and licensed demo
   resources for authored interactions. Keep game bytes, saves, and
   local probes out of Git. Mark retail-only cases awaiting data.
6. Give each case an outcome: **match**, **documented deviation**,
   **mismatch**, **missing**, or **unverified**. Give parse-only,
   state-changing, browser, and saved-state checks separate outcomes
   when they differ. Check a box once the result and evidence are
   recorded. A checked box can carry a mismatch.

Suggested result columns:

| Case              | Data and configuration               | GemRB rule and citation               | Expected → observed                 | Reproduction                          | Outcome        |
| ----------------- | ------------------------------------ | ------------------------------------- | ----------------------------------- | ------------------------------------- | -------------- |
| COM-02 / equality | Synthetic, BG2 ReverseToHit, no Luck | `core/Scriptable/Actor.cpp:7562–7574` | THAC0 17, defense 5, roll 12 → miss | Fixed d20; record HP before and after | Fill after run |

Run the relevant focused tests first. Before committing any changes,
use the full verification sequence in [AGENTS.md](../../../../AGENTS.md).
Record pre-existing failures and whether they reproduce at the starting
revision. Fix gameplay separately from the audit unless asked to
implement a correction.

## P0 — character creation, data, and opening

Use [character creation](../characters/character-creation.md),
[area boot](../world/area-activation.md), [CRE](../resources/cre-v1.md), and
[placement](../world/area-placement.md).

- [ ] **BOOT-01 Resources.** Trace KEY/BIF, override precedence, TLK,
      missing resources, and cached versus first access. Verify a table or
      CRE override reaches the actual gameplay consumer.
- [ ] **BOOT-02 Actors.** Compare external versus embedded CREs and
      campaign roster placements. Check name overrides, stat signedness,
      equipped inventory, spells, effect seeding, script slots, and that
      the searchmap marks the actor's initial footprint.
- [ ] **NEW-01 Identity and legality.** Verify portrait, race, alignment,
      class and kit gating, imported-character behavior, ability minima and
      maxima, rerolls, redistribution, and exceptional Strength at 18.
- [ ] **NEW-02 Derived values.** Exercise XP exactly at and just below a
      class threshold, multiclass XP splitting, class save and lore rows,
      maximum versus rolled HP, Constitution, doubled APR, gold dice and
      multiplier, and starting reputation. Record which apply to the
      generated web hero.
- [ ] **NEW-03 Initial assets.** Compare allocated thief points,
      proficiencies, known spells, memorization capacity, appearance,
      and starting equipment by campaign. Record absent demo tables and
      test fallbacks separately.
- [ ] **NEW-04 Placement.** Trace `START` → `STARTARE` and
      `STARTPOS`, using slot minus one. Verify normal demo slot 1 is
      AR0602, (3741, 2801), south. Test a different slot, missing rotation,
      preview, named entrance, and save restore separately.
- [ ] **NEW-05 Opening.** Boot without an explicit area. Follow the
      authored cutscene, Dimension Door, Disintegrate, Imoen dialogue,
      recruitment, control flags, and numbered autosave in sequence.

## P0 — world clock, script execution, and player orders

Use [tick loop](../runtime/tick-loop.md), [BCS](../scripting/bcs-interpreter.md),
[interaction](../interface/interaction.md), and [exploration](../world/exploration.md).

- [ ] **SIM-01 Time.** Separate GameTime and RealTime. Compare script,
      movement, effects, projectile, and combat order during play, pause,
      cutscene, and frozen dialogue. Trace tick and second conversions for
      `Wait`, `SmallWait`, effect duration, combat, and casting.
- [ ] **SIM-02 Scheduling.** Trace active/inactive actors, script slot
      order, response selection, weighted choices, `Continue`, blocking
      actions, interrupts, and `ActionOverride`. Verify changing Party AI
      gates the right slots while an existing action can still finish.
- [ ] **SIM-03 State and selectors.** Test scoped globals and timers,
      selectors, allegiance, distance units, invisible targets,
      `LastAttackerOf`, and one-shot trigger consumption.
- [ ] **NAV-01 Movement.** Check walk to point, blocked and same-cell
      destinations, footprint overlap, dynamic door blockers, path
      invalidation, and move-then-act. Compare the clicked target's
      world coordinates after camera zoom and pan.
- [ ] **NAV-02 Party orders.** Compare replacement versus additive
      selection, commands to one or multiple actors, stop, noninterruptible
      actions, formation offsets, and selection changes during an order.
      Keep path state and action queue assertions separate.
- [ ] **NAV-03 Sight.** Test blocked and clear LOS, invisibility versus
      See/Detect, exploration memory, current visibility, and changing
      party positions. Compare model visibility with canvas and area map
      presentation.

## P0 — melee, ranged combat, defenses, and damage

Use [combat](../combat/attack-resolution.md), [stat mods](../characters/stat-modifiers.md),
[equipment effects](../items/equipment-effects.md), and [attack reach](../scripting/bcs-interpreter.md#12-weapon-reach-and-the-attackcore-walk-or-swing-round-65-landed).

- [ ] **COM-01 Attack scheduling.** Check pursuit, range, visual range,
      target loss, attack delay, weapon speed, even and odd doubled APR,
      zero APR, haste variants, and main/offhand order. Compare swing-by-swing
      timing and initiative, including any fixed-tick approximation.
- [ ] **COM-02 THAC0 and defense.** Fix the d20 and hit threshold.
      Test equality, one above, natural 1/20, immobile/sleep precedence,
      Strength flags, Dexterity, effect bonuses, typed AC, deflection
      bypass and both directions of invisibility.
- [ ] **COM-03 Damage.** Compare fist and weapon dice, exceptional
      Strength, alternate large-target dice, Luck and DamageLuck,
      zero-dice behavior, hybrid damage types, and resistance below,
      at, and above 100%. Assert final HP and hit records.
- [ ] **COM-04 Criticals and backstab.** Check critical threshold,
      protection, eligible weapons, position/invisibility, multiplier,
      proficiency/style, and damage adjustments. Audit the simulated
      auto-hit and Dexterity-loss paths separately.
- [ ] **COM-05 Ranged.** Check launcher and ammunition eligibility,
      charges on hit and miss, range and attack bonuses, selected
      projectile, flight, target loss, and application timing.
- [ ] **COM-06 Death and recovery.** Verify kill attribution, lethal
      versus stunning damage, min HP, death flags and follow-up triggers,
      morale, kill XP and reputation. Check path/script shutdown, loot,
      resurrection, and game-over behavior as separate consequences.

## P0 — casting, saves, effects, and rest

Use [magic](../magic/spellcasting.md), [projectiles](../magic/projectiles.md),
[saving throws](../combat/saving-throws.md), and [effects](../magic/effects.md).

- [ ] **MAG-01 Spellbook.** Distinguish known, memorized, usable, and
      spent slots. Check learning eligibility and scroll expenditure,
      preparation limits, spontaneous level pools, `HaveSpell`,
      depletion, and recharge.
- [ ] **MAG-02 Cast path.** Compare browser, scripted actor,
      scripted point, force, instant, and item use. Verify range,
      target legality, casting level/header, countdown, aura,
      interruption, and trigger emission.
- [ ] **MAG-03 Payload.** Check launch versus impact, caster-self
      effects, target motion and removal, null/default and explicit
      projectile resources, and expiry. Then test blast radius, trigger
      radius, cone, lingering pulse, bouncing, and allegiance filters.
- [ ] **MAG-04 Defenses.** Verify shared probability, save bit order,
      dice cache consumption, signed save modifiers, half/dropped
      payload, magic resistance, immunity, reflection, and dispel.
- [ ] **MAG-05 Effect families.** Group all reachable opcodes by
      behavior and record decoded, executable, partial, or unhandled.
      Prioritize damage/heal, conditions, stacking/stat rebuild,
      permanent vs timed writes, haste/slow, poison and cures,
      regeneration, summons, transformations and spell protections.
      Exercise repeated application, source removal, expiry and save/load.
- [ ] **REST-01 Rest.** See [party rest](../world/party-rest.md) and [encounter traces](../world/rest-encounters.md#conformance-traces). Compare field and inn eligibility, enemy and
      gathering checks, elapsed hours, interruptions, healing, fatigue,
      item and spell recharge, and dreams. Test dead and living actors
      independently. Audit the developer shortcut separately.

## P1 — items, thieving, stores, and travel

Use [inventory](../items/inventory.md), [commerce](../items/commerce.md),
[thieving](../characters/thieving.md), [containers](../world/containers.md), and [placement](../world/area-placement.md).

- [ ] **ITEM-01 Inventory.** Verify CRE/GAM/ARE ownership, stacks and
      charges, splits and merges, inventory full, transfer restrictions,
      identified metadata, expiry, ground piles, and random treasure.
- [ ] **ITEM-02 Equipment and use.** Check slot/type masks, usability
      restrictions, two-handed and off-hand exclusion, active quick
      weapon, quick item charges, ability header and target mode, and
      equipment effect removal and reapplication.
- [ ] **THIEF-01 Access.** Test locked doors and containers, key
      ownership/consumption, difficulty equality, 100 sentinel,
      Strength bashing, detect, disarm, trap activation, and
      pickpocket eligibility and failure. Check authored triggers and XP.
- [ ] **STORE-01 Commerce.** Test stock and limits, party gold,
      bought/sold stack or charge price, depreciation and jewelry,
      Charisma and reputation rounding, store flags, item acceptance,
      failed purchases, and reopening with changed stock.
- [ ] **STORE-02 Services.** Test identify once, steal success and
      failure, drink and intoxication, room tier healing, cure recipient
      and raised-dead pricing, donation threshold and rumours.
- [ ] **TRAVEL-01 Local.** Verify named entrance offset and facing,
      invalid entrance fallback, gather radius, blocked arrival, and
      actor identity on reciprocal exits. Test the keyed Jail Portal's
      per-slot coordinates and state after a failed destination load.
- [ ] **TRAVEL-02 Overland.** Compare WMP unlock/visited state,
      route and entry direction, elapsed travel time, weighted encounter
      selection, and escape from an encounter map. Compare with the
      browser's direct destination picker.
- [ ] **TRAVEL-03 Environment.** Test timed spawns, repopulation,
      day/night transition and schedule masks, weather, ambient changes,
      and rest encounter regions as separate systems.

## P1 — dialogue, advancement, and persistence

Use [progression](../characters/progression.md), [dialogue](../scripting/dialog.md),
[banter](../scripting/banter.md), and [savegame](../persistence/save-files.md).

- [ ] **QUEST-01 DLG.** Verify start target, state and reply eligibility,
      external transition, speech/TLK, queued side effects, dialogue freeze
      and release, and one-time journal entry and reward.
- [ ] **QUEST-02 Party lifecycle.** Recruit, remove, and rejoin a
      companion. Check dialogue changes, allegiance, slot order,
      AI control, banter and area comments, and map and save transitions.
- [ ] **XP-01 Progression.** Compare shared and individual XP, dead
      exclusion, wisdom and difficulty, cap and rounding, level-up
      thresholds and choices, multiclass and dual-class, and ToB
      high-level abilities.
- [ ] **REP-01 Reputation.** Check display scale, Set/Inc triggers,
      minimum and maximum, actor sync, crime, companions, trade and
      saving and restoring a changed value.
- [ ] **SAVE-01 Eligibility and slots.** Compare dialogue, combat,
      stores, hostile areas, and split party restrictions. Verify script
      slot 0 and browser slot 1 independently. A failed capture or import
      must leave the previous save and live session usable.
- [ ] **SAVE-02 Round-trip.** Compare campaign position and time,
      roster and selection, gold and XP, items and effects, locals and
      globals, door and container state, explored map, reputation and
      stock. Include returning to an evicted area. Record transient
      state that the native formats or port omit.

## P1 — HUD and interaction parity

Use the [HUD and action bar](../interface/message-window-and-action-bar.md) and
[interaction spec](../interface/interaction.md).

- [ ] **HUD-01 Selection and input.** Compare no selection, one,
      multi-select, held/dead/out-of-area actors, select all, and Stop.
      Check canvas rings, portrait state and target mode.
- [ ] **HUD-02 Action bar.** Verify the selected actor's legal actions,
      active weapon, quick item and spell charges, configuration versus
      activation, group actions, formation, and actor-switch behavior.
- [ ] **HUD-03 Targeting and panels.** Check target validity,
      cancellation, cursor feedback, portrait targets, world click versus
      window input, and panel rebinding after selecting a companion.
- [ ] **HUD-04 Presentation.** Exercise keyboard, pointer and
      touch, wide and narrow viewport, window drag/resize/minimize/
      restore, keyboard focus, reduced motion, and pointer isolation.
      Verify original engine state drives the log, HP, clock, dialogue,
      badges and status indicators.

## End-to-end gates

- [ ] **E2E-01 Opening route.** New campaign → opening effects →
      recruit Imoen → script autosave → resume with the same party and
      positions.
- [ ] **E2E-02 Encounter route.** Walk, converse, fight, loot,
      equip, trade and cross a local exit. Assert changes in HP, items,
      gold and area state at each step. Re-enter the source area and
      compare persisted state.
- [ ] **E2E-03 Quest route.** Complete the original Waste Golem
      passage. Observe the journal transition, exact XP shares, item
      transfer, and required gate/portal unlock. Save and reload and
      confirm a one-time reward stays one-time.
- [ ] **E2E-04 Retail expansion.** Select comparable scenarios in a
      lawful local SoA or ToB install for mechanics absent from the
      demo. Record the campaign and resource names so the results can
      be repeated without committing game data.

---

## Verification log (grb-js, 2026-11-12, round 178)

Revision f5d86d6+; demo data (`_blobs_/bg2-demo/game`), BG2 SoA, dev build.
Focused suites run: the retired sim's `combat.test.js` (18), the retired sim's `defense.test.js`,
`equipment-effects`, `spell-casting`, `have-spell`; full `npm test` 827,
`GRB_TEST_DATA=1` 886, e2e 82.

| Case                  | Outcome  | Evidence                                                                                                                                  |
| --------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| COM-02 THAC0/defense  | match    | combat.test.js equality/nat1/nat20/immobile; defense.test.js typed AC, bypass, invis both directions                                      |
| COM-03 damage         | match    | combat.test.js dice/alt-dice/luck; dmginfo resist <,=,>100% (equipment-effects)                                                           |
| COM-04 criticals      | partial  | nat-20 now emits `critical` on hit/kill + host screen shake (Actor.cpp:9914); full crit multiplier/protection still a gap                 |
| MAG-01 HaveSpell      | mismatch | sim accepts known OR memorized regardless of usable flag; GemRB Spellbook.cpp:281–301 checks usable memorized only (open, see gap review) |
| ITEM-02 equip effects | partial  | registered opcodes apply; unregistered stay inert (EffectQueue.cpp:1228 parity) — opcode census is the fix path                           |
| HUD-01/03 input       | match    | round 177 exact GemRB mouse schema + combat harness e2e                                                                                   |

Unverified/missing cases remain unchecked above; see
[gameplay-gap-review.md](../../archive/gameplay-gap-review.md) for the prioritized fix list.
