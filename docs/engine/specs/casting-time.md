# Spec: casting time (mental speed + CastingSpeedModifier) — BG2

Oracle: `core/Scriptable/Scriptable.cpp` (`Scriptable::SpellCast`),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_castingspeed_modifier`),
`core/EffectQueue.h` (`STAT_MOD`). Status: ported round 238 (pass-3 recheck),
pinned by `packages/sim/test/casting-time.test.js`.

## The law (`Scriptable::SpellCast`, Scriptable.cpp:1346–1390)

```
casting_time = header->CastingTime
if actor:
    fx  = fxqueue.HasEffectWithParam(CastingSpeedModifier, 2)   # :1365 param2==2
    max = fx ? fx->Parameter1 : 1000                            # :1366–1368
    if max < 10 && casting_time > max: casting_time = max       # :1369–1370 (BGEE2 cap)
    else: casting_time -= (int) Modified[IE_MENTALSPEED]        # :1371 signed
    casting_time = Clamp(casting_time, 0, 10)                   # :1373
duration = casting_time * round_size / 10                       # :1381
if instant: duration = 0                                        # :1382
```

- **Mental speed** (`IE_MENTALSPEED`, stat 77) is subtracted **signed**: a
  positive value shortens the cast, a negative value lengthens it. Slow sets
  `MENTALSPEED −2` (`fx_set_slowed_state`), so a slowed caster takes longer.
- **CastingSpeedModifier cap**: an op-189 effect with `Parameter2 == 2` caps the
  casting time at `Parameter1` (a BGEE2 mechanic); on that branch mental speed is
  NOT subtracted. Classic BG2 ships no `param2==2` records, so the cap is latent
  on the demo but ported verbatim.
- The clamp is `[0, 10]`; `round_size = 60` ticks (6 s × 10 Hz), so casting time
  N → `N × 6` ticks.

## CastingSpeedModifier, op 189 (`0xbd`, effects.ids:191)

`fx_castingspeed_modifier` (FXOpcodes.cpp:238) is `STAT_MOD(IE_MENTALSPEED)` =
`NewStat(MENTALSPEED, Parameter1, Parameter2)` (EffectQueue.h:101) and returns
`FX_APPLIED`. The `param2==2` casting-time cap is handled "in the user"
(SpellCast above), not in the handler. Port: `fxCastingSpeedModifier` →
`stats.newStat(STAT.MENTALSPEED, p1, p2)`, `FX_RESULT.APPLIED`.

## Port mapping

| GemRB                                         | grb-js                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `SpellCast` casting-time block                | `spells.js spellCastingTicks(header, instant, caster)`                         |
| `(int) Modified[IE_MENTALSPEED]`              | `caster.stats.getSignedStat(STAT.MENTALSPEED)` (unsigned storage, signed read) |
| `HasEffectWithParam(CastingSpeedModifier, 2)` | `caster.fxqueue.hasOpcodeWithParam(OPCODE_CASTING_SPEED, 2)`                   |
| `fx_castingspeed_modifier`                    | `fxCastingSpeedModifier` (op 189 in `OPCODE_HANDLERS`)                         |

Callers: `continueCast` (target cast) and the point-cast arm both pass `owner`.
`spellCastingTicks(header, instant)` without a caster keeps the plain clamp (the
helper / non-actor path, pinned by the original spell-casting test).

## Deviations / scope

- Applies to **script casts** (the SpellCore countdown). Spellbook casts
  (`castSpellNow`) still resolve instantly — no casting window yet (the remaining
  casting-time gap, gameplay-gap-review.md P0).
- The clamp is applied even without a caster (the port helper's established
  behavior); upstream clamps only inside `if (actor)`. Non-actor casts do not
  occur in the sim, so this is harmless.
- Casting glow / stance / sound are presentation (rule 5), unported.
