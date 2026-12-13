# Spell:Cast (op 146) — forced casts via the action bridge

[Executable tests](../../../tests/magic/spell-cast-opcode.test.js) · [Specification](../index.md) · [Spell learning](spellbook-and-learning.md) · [Casting time](casting-time.md) · [Effects](effects.md)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cast_spell`), `core/GameScript/
GSUtils.cpp` (SpellCore). Engine: `fxCastSpell` / `fxCastSpellPoint` in `plugins/FXOpcodes/handlers.js`, pinned by `fxopcodes.test.js` ("Spell:Cast dead veto + direct cast modes", "Spell:CastPoint direct cast + action modes").

## Opcode

**Spell:Cast = 0x92 = 146** (`fx_cast_spell`, FXOpcodes.cpp:4741, EFFECT_NO_ACTOR).
The sequencer / proc opcode: it casts _another_ spell (named by `fx.Resource`).

```
if owner is an actor and !ValidTarget(GA_NO_DEAD): return FX_NOT_APPLIED  # :4744–4749
# (stops e.g. True Sight continuing after death)
Parameter2 == 0 (or a container/door/infopoint at fx.Pos):   # :4761
    queue ForceSpellRES("<Resource>",[-1],<Parameter1>)   # no deplete, no interrupt
Parameter2 == 1: DirectlyCastSpell(target, Resource, fx.CasterLevel, instant)
otherwise (the EEs' mode 2, and anything larger):
    DirectlyCastSpell(target, Resource, Parameter1, instant)
return FX_NOT_APPLIED                                     # :4783 (instant)
```

Related: **Spell:Learn = 0x93 = 147** (`fx_learn_spell`) — ported as `fxLearnSpell`, see [spell learning](spellbook-and-learning.md).
**Spell:CastPoint = 0x94 = 148** (`fx_cast_spell_point`, FXOpcodes.cpp:4798) — the point-target twin: `fxCastSpellPoint` queues `ForceSpellPointRES` at `fx.Pos` (Parameter2==0, through `GenerateAction`, so there is no target argument at all), or casts instantly through `directlyCastSpellPoint` at `fx.CasterLevel` (==1) or Parameter1 (everything else). Two upstream asymmetries
kept verbatim: **no dead-caster gate** (unlike op 146), and `SpellPointCore`'s resref form
reads the level from **int1** (not int0) — `GSUtils.cpp:2429–2434`, the `SC_SETLEVEL` branch
the point actions reach through `Actions.cpp:2733,2753`.

Where the destination comes from: `fx.Pos` is **not** filled by an opcode list. A spell's
effect block copies the cast point only for `FX_TARGET_SELF` (`Spell.cpp:273–275`), and every
other effect gets it from its target on first apply (`EffectQueue.cpp:1145`,
`if (target) fx->SetPosition(target->Pos)`). So a point-targeted op 148 needs a targetless
effect or a target standing on the point; the handler reads whatever `fx.Pos` holds.

## Port

The engine follows upstream directly. `Parameter2 == 0`, or a container, door or
infopoint under `fx.Pos` when there is no actor target (`FXOpcodes.cpp:4755–4759`,
then the refetch and the null refusal at `:4764–4767`),
generates `ForceSpellRES("<Resource>",[-1],<Parameter1>)` on the target with
`generateActionDirect` and adds it in front of the caster's queue. Any other `Parameter2`
calls `directlyCastSpell` instantly at `fx.CasterLevel` (1) or `Parameter1`, restoring the
caster's `SpellResRef` afterwards. The [executable test](../../../tests/magic/spell-cast-opcode.test.js)
pins the three opcode numbers from the vendored `effects.ids`, `EFFECT_NO_ACTOR` on op 146
only, the dead-caster veto over all three modes, the exact action text with its
`AddActionInFront` + `ImmediateEvent` order, the `GetScriptable(fx.Pos, 0)` refetch and the
null-target refusal, and the `SpellResRef` save/restore around the instant modes. The retired sim's action-queue bridge and its
deviations are [archived](../../archive/spell-cast-opcode-sim-bridge.md).
