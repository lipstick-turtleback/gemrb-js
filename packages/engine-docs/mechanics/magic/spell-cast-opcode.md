# Spell:Cast (op 146) — forced casts via the action bridge

[Executable tests](../../test/magic/spell-cast-opcode.test.js) · [Level parameter](../../test/magic/spell-cast-opcode.level.test.js) · [Specification](../index.md) · [Spell learning](spellbook-and-learning.md) · [Casting time](casting-time.md) · [Effects](effects.md)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cast_spell`), `core/GameScript/
GSUtils.cpp` (SpellCore). Engine: `fxCastSpell` / `fxCastSpellPoint` in `plugins/FXOpcodes/handlers.js`, pinned by `fxopcodes.test.js` ("Spell:Cast dead veto + direct cast modes", "Spell:CastPoint direct cast + action modes").

## Opcode

**Spell:Cast = 0x92 = 146** (`fx_cast_spell`, FXOpcodes.cpp:4768, EFFECT_NO_ACTOR).
The sequencer / proc opcode: it casts _another_ spell (named by `fx.Resource`).

```
if owner is an actor and !ValidTarget(GA_NO_DEAD): return FX_NOT_APPLIED  # :4772–4777
# (stops e.g. True Sight continuing after death)
Parameter2 == 0 (or a non-actor at fx.Pos, probed only when there is no actor
target — allowsNATarget = !target && map, :4780):             # :4788
    queue ForceSpellRES("<Resource>",[-1],<Parameter1>)   # no deplete, no interrupt
Parameter2 == 1: DirectlyCastSpell(target, Resource, fx.CasterLevel,
                                   /*keepStance*/true, /*deplete*/false)   # :4801
otherwise (the EEs' mode 2, and anything larger):
    DirectlyCastSpell(target, Resource, Parameter1,
                      /*keepStance*/true, /*deplete*/false)             # :4806
return FX_NOT_APPLIED                                     # :4810 (instant)
```

The fourth argument is `keepStance`, not an "instant" flag — `DirectlyCastSpell` hardcodes
`instant = true` and `noInterrupt = true` itself (`Scriptable.cpp:1234`, `:1256`) and forwards
`keepStance` to the End call (`:1235`, `:1257`), where it is the switch that skips the conjure
stance and the completion sound (`:954`, `:990–993`, `:1034`, `:1067–1069`). Passing `true` here is
what makes a nested op-146 cast silent, and the contrast sits one opcode later: the sequencer
activation passes `false` (`FXOpcodes.cpp:7245–7248`) and is audible. Both arms are pinned by
[`casting-time.keepstance.test.js`](../../test/magic/casting-time.keepstance.test.js).

Related: **Spell:Learn = 0x93 = 147** (`fx_learn_spell`) — ported as `fxLearnSpell`, see [spell learning](spellbook-and-learning.md).
**Spell:CastPoint = 0x94 = 148** (`fx_cast_spell_point`, FXOpcodes.cpp:4825) — the point-target twin: `fxCastSpellPoint` queues `ForceSpellPointRES` at `fx.Pos` (Parameter2==0, through `GenerateAction`, so there is no target argument at all), or casts instantly through `directlyCastSpellPoint` at `fx.CasterLevel` (==1) or Parameter1 (everything else) — that second arm is marked `// gemrb extension to mirror fx_cast_spell` upstream (`:4838`), while op 146's `>= 2` arm carries the EEs' own comment (`:4803`), so the two look symmetric but only one is a port extension. One upstream asymmetry
is kept verbatim: **no dead-caster gate** (unlike op 146). The level parameter is not a
second one, though it reads like one. Under `SC_SETLEVEL` the level is **int0** when
`resref0Parameter` names the spell, and **int1** when that resref is empty — because then int0
carries the spell _number_ (`GSUtils.cpp:2462–2468`); `SpellCore` is the identical branch at
`:2300–2306`, comment and all (`int1Parameter; // int0 was the spell id`). The point actions
reach it through `Actions.cpp:2736,2756` (`ForceSpellPoint`, `ReallyForceSpellPoint`).
Inverting the two is silent — the forced cast still happens, at the wrong caster level — so
[`spell-cast-opcode.level.test.js`](../../test/magic/spell-cast-opcode.level.test.js)
drives both cores over a recording sender and pins the level each arm hands to
`castSpell`/`castSpellPoint`, plus the no-`SC_SETLEVEL` case, which stays 0 ("use the caster's
own level") rather than falling back to int0. Note also that a numeric spell id is
`type*1000 + id` with `SPIT, SPPR, SPWI, SPIN, SPCL` in that order (`GSUtils.cpp:145,187`), so
SPWI304 is 2304, not 1304.

Where the destination comes from: `fx.Pos` is **not** filled by an opcode list. A spell's
effect block copies the cast point only for `FX_TARGET_SELF` (`Spell.cpp:273–275`), and every
other effect gets it from its target on first apply (`EffectQueue.cpp:1148`,
`if (target) fx->SetPosition(target->Pos)`). So a point-targeted op 148 needs a targetless
effect or a target standing on the point; the handler reads whatever `fx.Pos` holds.

## Port

The engine follows upstream directly. `Parameter2 == 0`, or a container, door or
infopoint under `fx.Pos` when there is no actor target (`FXOpcodes.cpp:4782–4786`,
then the refetch and the null refusal at `:4792–4794`),
generates `ForceSpellRES("<Resource>",[-1],<Parameter1>)` on the target with
`generateActionDirect` and adds it in front of the caster's queue. Any other `Parameter2`
calls `directlyCastSpell` instantly at `fx.CasterLevel` (mode 1) or `Parameter1` (everything
else), with `keepStance = true` and `deplete = false`, restoring the caster's `SpellResRef`
afterwards. The [executable test](../../test/magic/spell-cast-opcode.test.js)
pins the three opcode numbers from the vendored `effects.ids`, `EFFECT_NO_ACTOR` on op 146
only, the dead-caster veto over all three modes, the exact action text with its
`AddActionInFront` + `ImmediateEvent` order, the `GetScriptable(fx.Pos, 0)` refetch and the
null-target refusal, and the `SpellResRef` save/restore around the instant modes. It also pins the
probe's precondition: a container, door or infopoint sitting on `fx.Pos` forces the queued arm
**only when no actor target was passed** (`:4753`), so mode 1 keeps casting instantly with a target
present and the same scene queues once the target is removed. The retired sim's action-queue bridge and its
deviations are [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/spell-cast-opcode-sim-bridge.md).
