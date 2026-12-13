# Spell:Cast (op 146) — forced casts via the action bridge

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cast_spell`), `core/GameScript/
GSUtils.cpp` (SpellCore). Engine: `fxCastSpell` / `fxCastSpellPoint` in `plugins/FXOpcodes/handlers.js`, pinned by `fxopcodes.test.js` ("Spell:Cast dead veto + direct cast modes", "Spell:CastPoint direct cast + action modes").

## Opcode

**Spell:Cast = 0x92 = 146** (`fx_cast_spell`, FXOpcodes.cpp:4741, EFFECT_NO_ACTOR).
The sequencer / proc opcode: it casts _another_ spell (named by `fx.Resource`).

```
if owner is an actor and !ValidTarget(GA_NO_DEAD): return FX_NOT_APPLIED  # :4744
# (stops e.g. True Sight continuing after death)
Parameter2 == 0 (or a non-actor target at fx.Pos):
    queue ForceSpellRES("<Resource>",[-1],<Parameter1>)   # no deplete, no interrupt
Parameter2 == 1: DirectlyCastSpell(target, Resource, fx.CasterLevel, instant)
Parameter2 == 2 (EE): DirectlyCastSpell(target, Resource, Parameter1, instant)
return FX_NOT_APPLIED                                     # :4784 (instant)
```

Related: **Spell:Learn = 0x93 = 147** (`fx_learn_spell`) — ported as `fxLearnSpell`, see [spell learning](spellbook-and-learning.md).
**Spell:CastPoint = 0x94 = 148** (`fx_cast_spell_point`, FXOpcodes.cpp:4799) — the point-target twin: `fxCastSpellPoint` queues `ForceSpellPointRES` at `fx.Pos` (Parameter2==0), or casts instantly through `directlyCastSpellPoint` at `fx.CasterLevel` (==1) or Parameter1 (==2). Two upstream asymmetries
kept verbatim: **no dead-caster gate** (unlike op 146), and SpellPointCore's resref form
reads the level from **int1** (not int0). op 148 is also in applyEffect's
`fx.position`-carrying condition (Spell.cpp:265–277) so the destination reaches the
handler.

## Port

The engine follows upstream directly. `Parameter2 == 0`, or a container, door or
infopoint under `fx.Pos` when there is no actor target (`FXOpcodes.cpp:4755–4766`),
generates `ForceSpellRES("<Resource>",[-1],<Parameter1>)` on the target with
`generateActionDirect` and adds it in front of the caster's queue. `Parameter2` 1 or 2
calls `directlyCastSpell` instantly at `fx.CasterLevel` or `Parameter1`, restoring the
caster's `SpellResRef` afterwards. The retired sim's action-queue bridge and its
deviations are [archived](../../archive/spell-cast-opcode-sim-bridge.md).
