# Spellbook casting window — option B design record (rounds 260–261)

Moved verbatim from [mechanics/magic/casting-window.md](../mechanics/magic/casting-window.md)
on 2026-12-13 (AGENTS.md rule 25: superseded material leaves the mechanics tree).
It records how the deleted `@grb/sim` package chose and wired its casting
window; none of its identifiers exist in `packages/engine`. The current law is in
[spellcasting](../mechanics/magic/spellcasting.md),
[casting time](../mechanics/magic/casting-time.md) and
[spell disruption](../mechanics/magic/spell-disruption.md).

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
- **Player command replacement.** Actor::CommandActor clears mode 0, optionally clears the path and adds the new action (`core/Scriptable/Actor.cpp:3808–3814`). This can replace an uninterruptible order. Both [the port](../../../packages/engine/src/core/Scriptable/Actor.js) and GemRB distinguish [default clearing from Stop(3)](../mechanics/scripting/action-queue.md#cancellation-modes). The old simulation’s castSpellNow workaround addressed a queue stall behind a held attack.

## Open questions for the port

- Deplete timing must move from delivery (current castSpellNow) to cast start, and a
  disrupted cast must stay depleted (upstream law).
- The `onCastSpell` seam (burst/audio/overhead) should fire at delivery, not initiation.
- Innates / known-only spells (no memorized copy) never deplete (depleteMemorizedSpell).
- Recommend **B** to keep the host contract; the completion promise is the only new seam.
