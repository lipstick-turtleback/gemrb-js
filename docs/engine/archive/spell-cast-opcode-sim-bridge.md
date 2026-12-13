# Spell:Cast (op 146): retired-sim action-queue bridge

Archived verbatim from [`spell-cast-opcode.md`](../mechanics/magic/spell-cast-opcode.md)
on 2026-12-13 (AGENTS.md rule 25). These sections described the retired `@grb/sim`
(`script-actions.js`, `scriptable.js`); the engine casts as upstream does.

### Port — the action-queue bridge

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

### The name-dispatch case fix (round 256)

Porting op 146 exposed a latent bug: `script-actions.js:101` registers
`actionsByName.set(name.toLowerCase(), …)`, but `scriptable.js handlerFor` looked up
`actionsByName.get(action.name)` with the **raw** case — so a mixed-case
`{name:"ReallyForceSpell"}` never resolved ("no handler … action dropped"). The panic
tests only asserted the queue, not execution, so it lay hidden. `handlerFor` now
lowercases the name (matching the registration and the trigger lookup,
script-actions.js:137).

### Deviations

- The non-actor-target limb (container / door / infopoint at `fx.Pos`,
  FXOpcodes.cpp:4755-4766) is unported — actor targets only.
- The level-0 → caster-level resolution uses `caster.level` (the port has no class-stat
  `GetCasterLevel`, the same documented deviation as the ForceSpell action).
