# Casting time (mental speed + CastingSpeedModifier) — BG2

Oracle: `core/Scriptable/Scriptable.cpp` (`Scriptable::SpellCast`),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_castingspeed_modifier`),
`core/EffectQueue.h` (`STAT_MOD`). Status: ported round 238 (pass-3 recheck),
pinned by `packages/engine/test/batch80-spellcast.test.js` and
`r1767-nonactor-cast-getspell.test.js`, and re-measured on the retail BG2:EE install at r2212:
`round_size` = **90**, `attack_round_size` = **100**. The branch this page describes — the
`CastingSpeedModifier` cap arm and its mental-speed alternative — is also pinned as a chapter
test: [`spellcasting.cast.test.js`](../../../tests/magic/spellcasting.cast.test.js).

## The law (`Scriptable::SpellCast`, Scriptable.cpp:1346–1390)

```
casting_time = (int) header->CastingTime                      # :1360
if actor:
    fx  = fxqueue.HasEffectWithParam(CastingSpeedModifier, 2)   # :1365 param2==2
    max = fx ? (int) fx->Parameter1 : 1000                      # :1366–1368
    if max < 10 && casting_time > max: casting_time = max       # :1370–1371
    else: casting_time -= (int) Modified[IE_MENTALSPEED]        # :1373 signed
    casting_time = Clamp(casting_time, 0, 10)                   # :1375
duration = uint32(casting_time * round_size) / 10               # :1379
if instant: duration = 0                                        # :1380–1382
```

- **Mental speed** (`IE_MENTALSPEED`, stat 77) is subtracted **signed**: a
  positive value shortens the cast, a negative value lengthens it. Slow sets
  `MENTALSPEED −2` (`fx_set_slowed_state`), so a slowed caster takes longer.
- **CastingSpeedModifier cap**: an op-189 effect with `Parameter2 == 2` caps the
  casting time at `Parameter1` (a BGEE2 mechanic); on that branch mental speed is
  NOT subtracted. Classic BG2 ships no `param2==2` records, so the cap is latent
  on the demo but ported verbatim.
- The clamp is `[0, 10]`; `round_size` is read from `gametime.2da` — **90** ticks on BG2:EE
  (6 s × 15 Hz), so casting time
  N → `N × 9` ticks. Non-actors use the signed header time directly.
  The product narrows to 32 unsigned bits before integer division
  (`Spell.h:69`, `Interface.h:105`, `Scriptable.cpp:1359–1382`).

## CastingSpeedModifier, op 189 (`0xbd`, effects.ids:191)

`fx_castingspeed_modifier` (FXOpcodes.cpp:5557–5564) is `STAT_MOD(IE_MENTALSPEED)` =
`NewStat(MENTALSPEED, Parameter1, Parameter2)` (EffectQueue.h:101) and returns
`FX_APPLIED`. The `param2==2` casting-time cap is handled "in the user"
(SpellCast above), not in the handler. Port: `fxCastingSpeed`
(`plugins/FXOpcodes/handlers.js:1578`, registered under the descriptor name
`"CastingSpeedModifier"` at `:6040`) calls `STAT_MOD(target, IE_MENTALSPEED, fx)`,
which is `target.newStat(IE_MENTALSPEED, fx.Parameter1, fx.Parameter2)`
(`core/EffectQueue.js:186`), and returns `FX_RESULT.APPLIED`. (The function is
not called `fxCastingSpeedModifier`; the op-189 constant and the descriptor keep
the IDS name.)

## Port mapping

`Scriptable.spellCast` computes the delay for both actor- and
point-targeted casts. It resolves the cap from the caster's effect
queue and reads mental speed as signed. `Spell.addCastingGlow` uses
the resulting delay (`Scriptable.cpp:1360–1391`).

### Spell lookup during scripted casts

Cast preparation makes a mutable spell copy. Completion reads the
spell type and sound before visiting the validity gates. Spellcraft
reads its level and name for the identification check. The port releases
each lookup when it has its copy or metadata, and also balances the
casting-sanity lookup (`Scriptable.cpp:943–948,1023–1028,1099–1214,1348–1413`).

Directly cast spells and wild-surge replacements check resource
existence. A replacement's first cached lookup is made when casting
begins. The surge check releases the original spell even when a taming
opcode prevents the surge (`Scriptable.cpp:1219–1258,1333,1442–1492`).
