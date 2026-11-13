# Spec: Spell:Cast (op 146) — forced casts via the action bridge

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cast_spell`), `core/GameScript/
GSUtils.cpp` (SpellCore). Status: ported round 256 (pass-3 recheck), pinned by
`spell-cast-opcode.test.js`.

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

Related: **Spell:Learn = 0x93 = 147** (`fx_learn_spell`, LearnSpell) — unported.
**Spell:CastPoint = 0x94 = 148** (`fx_cast_spell_point`, FXOpcodes.cpp:4799) — ported
round 257 as the point-target twin: `fxCastSpellPoint` queues `ForceSpellPoint`
(Parameter2==0) / `ReallyForceSpellPoint` (==1 at fx.casterLevel, ==2 at Parameter1,
both instant; registered round 257 as spellPointCoreAction(NOINTERRUPT|SETLEVEL|INSTANT),
the Actions.cpp:2751 wrapper). The point rides `action.x/y`. Two upstream asymmetries
kept verbatim: **no dead-caster gate** (unlike op 146), and SpellPointCore's resref form
reads the level from **int1** (not int0). op 148 is also in applyEffect's
`fx.position`-carrying condition (Spell.cpp:265–277) so the destination reaches the
handler. With no projectile server the payload follows Projectile::Payload()'s
caster-fallback (Projectile.cpp:436–441). Pinned by spell-cast-point-opcode.test.js.

## Port — the action-queue bridge

The effect handler is **sync** while the `spellLoader` is **async**, so the cast cannot
run inline. `fxCastSpell` instead queues the **existing** SpellCore actions on the
caster (the same ones scripts use, script-actions.js:1222-1226):

- `Parameter2 == 0` → `ForceSpell` (SC.NOINTERRUPT | SC.SETLEVEL).
- `Parameter2 == 1 / 2` → `ReallyForceSpell` (adds SC.INSTANT).

The action is `{ name, str0: fx.resource, int0: level, objects: [target.globalId] }`.
The target rides as its **globalId** because `resolveObject` has no raw-actor
passthrough (`GAMEID_MIN = 1000`, `Map.addActor` assigns from there). `level 0` resolves
to `caster.level` (ForceSpellRES "caster or provided level"). Dead caster or empty
resource → `FX_NOT_APPLIED`, no action queued. The async cast then rides
`caster.processActions()` exactly like a scripted ForceSpell.

## The name-dispatch case fix (round 256)

Porting op 146 exposed a latent bug: `script-actions.js:101` registers
`actionsByName.set(name.toLowerCase(), …)`, but `scriptable.js handlerFor` looked up
`actionsByName.get(action.name)` with the **raw** case — so a mixed-case
`{name:"ReallyForceSpell"}` never resolved ("no handler … action dropped"). The panic
tests only asserted the queue, not execution, so it lay hidden. `handlerFor` now
lowercases the name (matching the registration and the trigger lookup,
script-actions.js:137).

## Deviations

- The non-actor-target limb (container / door / infopoint at `fx.Pos`,
  FXOpcodes.cpp:4755-4766) is unported — actor targets only.
- The level-0 → caster-level resolution uses `caster.level` (the port has no class-stat
  `GetCasterLevel`, the same documented deviation as the ForceSpell action).
