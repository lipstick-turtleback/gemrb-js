# Spec: spellbook casting window (option B — ported round 261)

> **Historical design record (annotated r2212).** This page documents a round-261 decision about the
> deleted `@grb/sim` package, so the identifiers below — `castSpellNow`, `sim.game.worldTick`,
> `spells.js` line numbers — belonged to that package and exist nowhere in `packages/engine`. The
> engine's window is `Scriptable.spellCast` (`core/Scriptable/Scriptable.js:1219`+): it computes the
> casting time, starts the countdown and returns the delivery duration; the GUI binds it through
> `svc.SpellCast`/`PrepareSpontaneousCast`. Read the option analysis for the reasoning, not as a map
> of the current tree.

Oracle: `core/GameScript/GSUtils.cpp` (SpellCore), `core/Scriptable/Scriptable.cpp`
(CastSpell / HandleCastingStance / casting time), `core/Scriptable/Actor.cpp`
(GetHit / CheckSpellDisruption). Status: **ported round 261 (option B)** — the host
`.then()` contract is kept. The design options below are retained for the record; option
B was implemented (delivery-return via a completion promise).

## GUI effect counts

`GemRB.CountEffects` resolves a party id or global actor id, then counts the
actor's queued effects by effect name, parameters, resource and source
(`GUIScript.cpp:11857–11871`). An empty name matches any opcode; `-1`
parameters and empty resrefs are wildcards. The count includes the queue's
non-live effects (`EffectQueue.cpp:326–335,2211–2228`).

## Sequencer and contingency windows

The original spell raises the sequencer GUI event when its effect reaches the
caster (`FXOpcodes.cpp:6722,7176`, `Interface.cpp:763–767`). GUIMG window 6
loads the caster's memorized spells by level and book, filters the exclusions
table and subtracts picked copies from the available count
(`GUIMG.py:442–640`, `Spellbook.py:127–148`). The per-choice record carries a
lowercase `SpellResRef` for the spell icon, description and selection logic.
GemRB adds that field when converting the spell's name into a script dictionary
(`GUIScript.cpp:8365–8382`). The port adds it to the choice record while
aggregating copies and logs missing spell resources before skipping them.

Confirmation stores the selected spells and contingency condition in the
effect queue. Minor Sequencer grants a memorized release ability. Cancel
closes the editor and preserves the available spell copies. The wizard book
opens GUIMG window 7 to show the effects and their spell icons. The stock
test also covers the hand button dispelling a contingency
(`GUIMG.py:657–676,768–839`).

## Current state

`castSpellNow(game, caster, resRef, target)` (spells.js:2455) is the host-facing
spellbook API: load SPL → `applySpellEffects` **instantly** → `onCastSpell` seam →
`depleteMemorizedSpell` → return `{ok, name}`. The host's 3 callers
(main.js:792/843/5235) `.then((r) => …)` on `{ok,name}` to log "cast X" and
pushSpells/draw. The host drives `sim.game.worldTick()` via requestAnimationFrame
(main.js:2316–2330).

## Upstream law

A spellbook cast initiates a cast with a **casting-time countdown** (SpellCore): the
caster enters the casting stance, the countdown decrements per scheduler tick, and the
payload fires at zero. A hit during the window sets `interruptCasting`
(GetHit → CheckSpellDisruption `!third → true`, Actor.cpp:4135/4181), which aborts the
cast's next SpellCore pass (GSUtils.cpp:2197) and resets each Update
(Scriptable.cpp:184). The memorized copy is **depleted at cast start**
(HandleCastingStance, Scriptable.cpp:1311) — a disrupted cast is lost.

## Port infrastructure (already present)

- `spellCoreAction(flags)` — the SpellCore state machine (casting countdown +
  interruptCasting disruption), used by the script Spell/ForceSpell wrappers.
- `spellCastingTicks(header, instant, caster)` (round 238) — casting time, mental speed,
  op-189 cap (Scriptable.cpp:1346–1390).
- `owner.currentSpell` / `owner.interruptCasting` — the cast state + disruption flag.

## Design options (host-contract tradeoff)

**A — initiation-return.** `castSpellNow` queues a `Spell` action on the caster and
returns `{ok,name}` at initiation; the cast rides `worldTick → processActions`. Deplete
at start. The host `.then()` fires at initiation, so "cast X" logs **before** delivery
(a contract change), and a disrupted cast still logged "cast X". Simplest wiring (reuses
the Spell action), but the host log/spellbook-refresh semantics shift.

**B — delivery-return.** `castSpellNow` starts the cast and returns a promise that
resolves when the SpellCore delivery fires (or rejects on disruption). Preserves the
host `.then()` semantics (fires on delivery). Needs an async completion notification —
a promise stored on `owner.currentSpell` that the delivery/disruption path resolves.
More wiring, but no host-contract change.

## Implementation subtleties (round 260 dig)

- **Level**: the registered `Spell` wrapper is NO_DEAD|RANGE_CHECK|DEPLETE|AURA_CHECK
  (no SETLEVEL), so spellCoreAction computes `level=0` (spells.js:2816). A spellbook cast
  must use the **caster level** → queue a SETLEVEL action (resref form reads level from
  int0) or add a caster-level fallback; do not reuse the plain Spell wrapper as-is.
- **Target**: resolveObject has no raw-actor passthrough → `objects:[target.globalId]`.
- **Completion promise (B)**: attach `action._completion={resolve}`; copy onto the cast at
  makeCast (spells.js:2826 hot-cache / :2852 from-placeholder) AND onto the pending
  placeholder (:2831) so it survives the async-load phase.
- **Release points** that must resolve the promise: :2806 (target null), :2849 (load fail),
  :2875 (interruptCasting), :2880 (immobile), :2897 (target invisible), :2940
  (spellCorePass delivery), :3087 (continueCast delivery). Delivery → {ok:true,name}; the
  rest → {ok:false,reason}. A `releaseCast(owner,result)` helper keeps script casts (no
  _completion) unaffected.
- **Deplete** moves from delivery to cast start (lost on disruption); onCastSpell already
  fires at delivery in castSpellEnd (:2354).
- **CommandActor clear (round 275)**: a spellbook cast is a GUI player command, so before
  queuing `SpellbookCast` it must clear the previous order — `Actor::CommandActor`
  (Actor.cpp:3808–3814) runs `ClearActions()` then `AddAction`. `ClearActions` defaults to
  **skipFlags=0** (Scriptable.h:362): release the current action _unconditionally_ (even a
  non-interruptible one) + wipe the queue + `WaitCounter=0` + `Interrupt()`
  (Scriptable.cpp:439–486). This is **not** `stop()` (the ClearActions(3) port, which saves
  protected actions). Without it the cast tail-queues behind a held `Attack` and the
  delivery promise hangs (the round-261 gap). `castSpellNow` does
  `releaseCurrentAction()` + `actionQueue.length=0` + `waitCounter=0` + `interrupt()`.
  ResetAttackProjectile unmodelled (same deviation as stop()). Pinned in
  spell-casting.test.js (held-order takeover + non-interruptible override).

## Open questions for the port

- Deplete timing must move from delivery (current castSpellNow) to cast start, and a
  disrupted cast must stay depleted (upstream law).
- The `onCastSpell` seam (burst/audio/overhead) should fire at delivery, not initiation.
- Innates / known-only spells (no memorized copy) never deplete (depleteMemorizedSpell).
- Recommend **B** to keep the host contract; the completion promise is the only new seam.
