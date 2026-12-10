# Spec: casting time (mental speed + CastingSpeedModifier) — BG2

Oracle: `core/Scriptable/Scriptable.cpp` (`Scriptable::SpellCast`),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_castingspeed_modifier`),
`core/EffectQueue.h` (`STAT_MOD`). Status: ported round 238 (pass-3 recheck),
pinned by `packages/engine/test/batch80-spellcast.test.js` and
`r1767-nonactor-cast-getspell.test.js`, and re-measured on the retail BG2:EE install at r2212:
`round_size` = **90**, `attack_round_size` = **100**.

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
- The clamp is `[0, 10]`; `round_size` is the game's own ini value — **90** ticks on BG2:EE
  (6 s × 15 Hz), so casting time
  N → `N × 9` ticks.

## CastingSpeedModifier, op 189 (`0xbd`, effects.ids:191)

`fx_castingspeed_modifier` (FXOpcodes.cpp:238) is `STAT_MOD(IE_MENTALSPEED)` =
`NewStat(MENTALSPEED, Parameter1, Parameter2)` (EffectQueue.h:101) and returns
`FX_APPLIED`. The `param2==2` casting-time cap is handled "in the user"
(SpellCast above), not in the handler. Port: `fxCastingSpeedModifier` →
`stats.newStat(STAT.MENTALSPEED, p1, p2)`, `FX_RESULT.APPLIED`.

## Port mapping

| GemRB                                         | grb-js                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `SpellCast` casting-time block                | `Scriptable.spellCast(instant, target, level)` (`Scriptable.js:1144`)     |
| `(int) Modified[IE_MENTALSPEED]`              | `caster.getModifiedSigned?.(MENTALSPEED)` (unsigned storage, signed read) |
| `HasEffectWithParam(CastingSpeedModifier, 2)` | `caster.fxqueue.hasOpcodeWithParam(OPCODE_CASTING_SPEED, 2)`              |
| `fx_castingspeed_modifier`                    | `fxCastingSpeedModifier` (op 189 in `OPCODE_HANDLERS`)                    |

Callers: `castSpell` (`Scriptable.js:1740`, the point-cast arm) and its
target-cast sibling (`:1804`). (r1686 W10-FXA-18: this table cited
`spells.js spellCastingTicks(...)` and `continueCast`, neither of which exists
any more — the live path is `Scriptable.spellCast`, driven from `castSpell`.)

## Deviations / scope

- Applies to **script casts and spellbook casts** alike: `castSpell` →
  `spellCast` is the one casting-time path (`Scriptable.js:1730`), so the earlier
  "spellbook casts still resolve instantly" note is obsolete.
- The clamp is applied even without a caster (the port helper's established
  behavior); upstream clamps only inside `if (actor)`. Non-actor casts do not
  occur in the sim, so this is harmless.
- The casting glow is applied by `Spell.addCastingGlow`; the glow resource and
  the casting sound ride the audio/video seams.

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
