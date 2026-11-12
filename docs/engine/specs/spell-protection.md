# Spec: spell-level absorption (minor globe) and the globe overlays

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_protection_spelllevel`,
`fx_set_minorglobe_state`, `fx_set_shieldglobe_state`), `core/EffectQueue.cpp`
(immunity gates). Status: op 102 aligned + globe overlays ported round 245
(pass-3 recheck), pinned by `spell-protection.test.js` / `globe-overlay.test.js`.

## The immunity-family approach (context)

The port's Protection/immunity family (op 101 opcode, 201 spell-shield, 204/205/206
school/secondary/source, 223/226 decrementing, 259 spell-trap) keeps the protection
record **live in the fx queue** and checks it at apply time (`check_type` gates in
`applyEffect` / `applySpellEffects`). The upstream `IE_IMMUNITY` stat bits
(`IMM_LEVEL`, `IMM_OPCODE`, …, EffectQueue.h:65+) are treated as **presentation**
in the port — the live record is the source of truth. This is the documented
deviation shared by the whole family.

## op 102 Protection:SpellLevel (minor globe) — `FXOpcodes.cpp:3571`

```
value = Parameter1
if value <= 9:
    STAT_BIT_OR(IE_MINORGLOBE, 1 << value)   # :3578
    STAT_BIT_OR(IE_IMMUNITY, IMM_LEVEL)      # :3579
    return FX_APPLIED
return FX_NOT_APPLIED
```

**Round 245 alignment:** op 102 was the lone exception to the family approach — it
wrote the `IE_MINORGLOBE` bitmask and `applySpellEffects` read that bitmask directly
(`globe & (1 << spellLevel)`). It now returns `FX_APPLIED` and keeps the record live
(`Parameter1` = protected level); the absorption gate reads it via
`EffectQueue.hasOpcodeWithParam1(102, spellLevel)`. The `MINORGLOBE`/`IMMUNITY` stat
writes are presentation in the port's approach. A minor-globe spell applies one
op-102 record per protected level; each is checked independently.

## Globe overlays — op 155 / op 156

| op                             | handler                          | effect                                                                                        |
| ------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------- |
| 155 `0x9b` Overlay:MinorGlobe  | `fx_set_minorglobe_state` :5027  | dead → NOT_APPLIED; `STAT_BIT_OR_PCF(IE_MINORGLOBE, 1)` sets the **bit-0 marker**; FX_APPLIED |
| 156 `0x9c` Overlay:ShieldGlobe | `fx_set_shieldglobe_state` :5040 | dead → NOT_APPLIED; `STAT_SET_PCF(IE_SHIELDGLOBE, 1)`; FX_APPLIED                             |

`IE_SHIELDGLOBE` (65, ie_stats.h:287) has **no C++ consumer** — a pure marker; the
actual spell-shield absorption is the decrementing op-201 record. The `MINORGLOBE`
bit-0 marker is likewise presentation once op 102 reads the live record.

**Why the alignment had to come first (round 244 dig):** while the absorption gate
read the `MINORGLOBE` bitmask, porting op 155's bit-0 marker would have set
`globe & (1 << 0)` and mis-absorbed **level-0** spells. Aligning op 102 to the
live-record gate makes the marker inert, so the overlays are safe. The
`globe-overlay.test.js` level-0 regression pins this.

## Deviations

- `IE_IMMUNITY` / `IE_MINORGLOBE` / `IE_SHIELDGLOBE` stat writes are presentation;
  the live fx records drive absorption (the family-wide documented approach).
- The globe overlay PCFs (globe animation) are presentation (rule 5), unported.
- `STAT.SHIELDGLOBE = 65` added; `STAT.MINORGLOBE = 64` is now the op-155 marker.
