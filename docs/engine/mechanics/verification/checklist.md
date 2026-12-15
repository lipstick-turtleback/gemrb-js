# BG2 engine mechanics verification checklist

[Case-index check](../../../tests/verification/checklist.test.js) · [Ledger gate](../../../tests/verification/checklist.ledger.test.js) · [Guard coverage](../../../tests/verification/checklist.guard.test.js) · [Specification](../index.md) · [Worked examples](worked-examples.md)

Use this checklist to audit classic Baldur’s Gate II: Shadows of Amn
behavior against the local GemRB oracle. Audit Throne of Bhaal,
Enhanced Edition, and other game branches separately. Start with the
[gameplay reference](../index.md) and the existing subsystem
specs. Priorities below follow the dependency order for a playable
campaign.

Run [the executable specification tests](../../../tests/README.md) with `npm run test:docs`. Use `npm run test:docs:coverage` to identify chapters that still need direct cases.

`test:docs` is memory-guarded (rule 22): the npm script launches `scripts/mem-guard.mjs`,
whose 250 ms process-tree RSS watchdog is the only ceiling that covers a _synchronous_
allocation spin, and the guard then starts `node --test` with `scripts/test-env.mjs`.
Never substitute a bare `node --test`: `test-env.mjs` refuses a process the guard did not
start — it prints `[mem][refused] this test process was not started by the memory guard` and
exits 70 before any test file is imported, so under `node --test` the runner marks every file
failed and itself exits 1 — the refusal, not a test, is what failed.

To run one chapter test, keep the guard:

```sh
npm run mem:guard -- --label docs-<area> --limit 2G -- \
  node --max-old-space-size=1024 --test \
  --import ./scripts/test-env.mjs --import ./scripts/test-memory-probe.mjs \
  --import ./scripts/test-assert-bounds.mjs \
  docs/tests/<section>/<chapter>.test.js
```

`test-env.mjs` imports the bounds and probe hooks itself, so a guarded run cannot forget
them; the explicit `--import`s above only mirror what `package.json` passes, and ES modules
are cached by URL, so they execute once.

## Setup and evidence

1. Record the GemRB.js revision, working-tree changes, and GemRB checkout
   revision or archive identity. Record game variant, difficulty, relevant
   feature flags and preferences, and whether the data is demo, retail, or
   synthetic.
2. Keep `_refs_/gemrb-master` read-only. Use the existing specs for
   rules already traced. Open upstream source when a claim is missing,
   suspect, or tied to a different revision. Cite paths relative to
   `gemrb/`, with function names and line ranges. `npm run check` holds the
   citation itself: `scripts/check-spec-cites.mjs` rejects a named cite
   whose file is in neither the oracle nor the port, or whose span leaves
   it; `scripts/check-spec-bare-cites.mjs` rejects a bare span that is one
   past the end of every candidate file or lands on a blank line in all of
   them, and prints — without failing on — one with no file named where the
   reader can see it; `scripts/check-span-edges.mjs` rejects a named span
   whose first or last line is blank, or whose range ends on a comment that
   neither leads nor trails the body it bounds; `scripts/check-doc-links.mjs`
   resolves every relative link and heading anchor; and
   `scripts/check-doc-commands.mjs` resolves every `npm run` name and
   `scripts/*.mjs` path. The port's own comments answer to the same law
   through `scripts/check-oracle-cites.mjs` and `scripts/check-bare-cites.mjs`.
   They prove a cite is _resolvable_, never that the cited line says what
   the sentence claims — that stays your job.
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
      `STARTPOS`: `START`'s row selects the XPOS/YPOS/AREA _labels_,
      `STARTPOS` is read by those row labels and column `slot − 1`
      (`core/Game.cpp:395–396` is `ip = InParty - 1`; the column is read at
      `:419–420`), and `STARTARE` by the
      AREA label whose first cell is the area. Verify normal demo slot 1
      is AR0602, (3741, 2801), south. Test a different slot, missing rotation,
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

## Where results go

A case is not evidence until its outcome and reproduction are written down, and
there is exactly one place for each kind of record (AGENTS.md rule 7):

- **A discrepancy against the oracle** — open, disproven or fixed — is a row in
  [found issues](../../found-issues.md), with the timestamp, severity,
  subsystem, port location, oracle cite and the test that pins the fix
  (rule 18). Fixed rows move to the
  [archive](../../found-issues-archive.md).
  The row is a markdown table line under a `## <ISO timestamp>Z · <title>` heading, with
  the columns `id`, `severity`, `subsystem · port location`, `oracle cite`, `finding` and
  `status`, and the **last** cell is the status: a disposition (`open`, `fixed`, `disproven`,
  `verified`, prose allowed after it), last rather than sixth because a finding may
  quote code containing `|`. `npm run check:ledger` (`scripts/check-found-issues.mjs`)
  reads the ledger that way and fails on four bookkeeping slips — one Id both open and
  resolved in the same file, a live `open` while the archive already records the fix,
  one Id resolved twice with different dispositions, and a `fixed` row still in the live
  file (`FIXED_CEILING` is 0, since a fixed row moves to the archive verbatim in the
  round that fixes it). It counts through floors
  (1496 rows across live + archive, 1444 in the archive), so a parse that stops seeing
  rows fails instead of reporting a clean ledger (`scripts/check-found-issues.mjs:37–38,95–107,122–167`).
- **A choice the audit forced** (a deviation, a port decision, a data-layout
  answer) is a dated entry in [decisions](../../decisions.md).
- **Progress** is never written here: it lives in the generated
  [port status](../../port-status.md) and the [file index](../../port-files.md).
- **A rule that became checkable** gets a chapter test under
  [docs/tests](../../../tests/README.md), linked from its specification page.
  `npm run test:docs:coverage` lists the pages that still have no executable
  check, so an audit that pins nothing is visible instead of implied.

A checked box therefore means "the evidence above is recorded somewhere a later
reader can find and rerun", not "the behavior was watched once".
