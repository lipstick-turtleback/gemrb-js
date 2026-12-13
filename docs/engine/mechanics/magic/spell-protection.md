# Spell-level absorption (minor globe) and the globe overlays

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_protection_spelllevel`,
`fx_set_minorglobe_state`, `fx_set_shieldglobe_state`), `core/EffectQueue.cpp`
(immunity gates). Engine: `fxProtectionSpellLevel`, `fxSetMinorGlobe` and `fxSetShieldGlobe` in `plugins/FXOpcodes/handlers.js`; the gate is the effect check in `core/EffectQueue.js`.

## Where absorption is decided

Upstream decides spell-level absorption from the **live effect record**, not from
the stat bits: `EffectQueue::check_type` rejects an effect whose `Power` (spell
level) matches a live `Protection:SpellLevel` record with that `Parameter1`
(`HasEffectWithParamPair(fx_level_immunity_ref, fx.Power, 0)`, `EffectQueue.cpp:786`,
skipped for self-cast), and the decrementing op-200 twin at `:829–830`. The engine
does the same in `core/EffectQueue.js` (logging "Resisted by level immunity"). The
`IE_MINORGLOBE` / `IE_IMMUNITY` bits op 102 writes have no C++ reader outside the
opcodes themselves.

## op 102 Protection:SpellLevel (minor globe) — `FXOpcodes.cpp:3571`

```
value = Parameter1
if value <= 9:
    STAT_BIT_OR(IE_MINORGLOBE, 1 << value)   # :3578
    STAT_BIT_OR(IE_IMMUNITY, IMM_LEVEL)      # :3579
    return FX_APPLIED
return FX_NOT_APPLIED
```

A minor-globe spell applies one op-102 record per protected level; each is checked independently.

## Globe overlays — op 155 / op 156

| op                             | handler                          | effect                                                                                        |
| ------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------- |
| 155 `0x9b` Overlay:MinorGlobe  | `fx_set_minorglobe_state` :5027  | dead → NOT_APPLIED; `STAT_BIT_OR_PCF(IE_MINORGLOBE, 1)` sets the **bit-0 marker**; FX_APPLIED |
| 156 `0x9c` Overlay:ShieldGlobe | `fx_set_shieldglobe_state` :5040 | dead → NOT_APPLIED; `STAT_SET_PCF(IE_SHIELDGLOBE, 1)`; FX_APPLIED                             |

`IE_SHIELDGLOBE` (65, ie_stats.h:287) has **no C++ consumer** — a pure marker; the
actual spell-shield absorption is the decrementing op-201 record. The `MINORGLOBE` bit-0 marker only drives the overlay PCF, since absorption reads the live record.

## Overlays

`pcf_minorglobe` / `pcf_shieldglobe` (`Actor.cpp:1397/1385`, engine
`core/Scriptable/Actor.js`) toggle the globe overlays when the marker stats change.
No deviations are known for this page; the retired sim's notes on its "family
approach" are [archived](../../archive/spell-protection-sim-notes.md).
