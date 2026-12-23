# Spell-level absorption (minor globe) and the globe overlays

[Specification](../index.md) · [Executable tests](../../../tests/magic/spell-protection.test.js) · [Globe overlays](../../../tests/magic/spell-protection.overlay.test.js) · [PCF table](../../../tests/magic/spell-protection.pcf.test.js) · [Effects](effects.md) · [Casting time](casting-time.md)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_protection_spelllevel`,
`fx_set_minorglobe_state`, `fx_set_shieldglobe_state`), `core/EffectQueue.cpp`
(immunity gates), `includes/ie_stats.h` (the marker stat numbers). Engine: `fxProtectionSpellLevel`, `fxSetMinorGlobe` and `fxSetShieldGlobe` in `plugins/FXOpcodes/handlers.js`; the gate is the effect check in `core/EffectQueue.js`.

## Where absorption is decided

Upstream decides spell-level absorption from the **live effect record**, not from
the stat bits: `EffectQueue::check_type` rejects an effect whose `Power` (spell
level) matches a live `Protection:SpellLevel` record with that `Parameter1`
(`HasEffectWithParamPair(fx_level_immunity_ref, fx.Power, 0)`, `EffectQueue.cpp:786`,
skipped for self-cast), and the decrementing twin does the same for
`Protection:SpellLevelDec` — **op 201, `0xc9`** (`:829–830`). Two different
parameter layouts are involved, and they are not interchangeable:

- the **plain** record keeps the protected level in `Parameter1` and must have
  `Parameter2 == 0` — `HasEffectWithParamPair(ref, fx.Power, 0)` (`:786`);
- the **decrementing** record keeps the level in `Parameter2` and the remaining
  uses in `Parameter1` — `HasEffectWithParam(fx_level_immunity_dec_ref, fx.Power)`
  (`:829`), which compares `Parameter2`. `DecreaseParam1OfEffect` (`:1823–1839`)
  then subtracts the incoming spell's **power** from `Parameter1` of _every_ live
  op-201 record, clamping at zero, not only the matching level's (`:830`).

The twin is also gated four ways: the effect needs a `Power`, must not carry
`Resistance == FX_NO_RESIST_BYPASS_BOUNCE`, must not be self-cast, and must not be
a `SecondaryType == 4` (_MagicAttack_) spell (`:829`). The plain record has none
of those guards except `!self`, so _MagicAttack_ does **not** pierce a plain
minor globe. The engine does the same in `core/EffectQueue.js` (logging "Resisted
by level immunity" / "Resisted by level immunity (decrementing)").

The **bits** are a different story. `IE_MINORGLOBE` (64, `includes/ie_stats.h:286`)
and `IE_IMMUNITY` (203, `:500`) are written by op 102 so the overlay and the
"protected" scripting checks see them, but the _level_ bits op 102 writes —
`1 << value` into MINORGLOBE and `IMM_LEVEL` (4, `EffectQueue.h:65`) into
IE_IMMUNITY — have no reader outside the opcodes: `IMM_LEVEL` has exactly one
_use_ site outside its own definition, the `STAT_BIT_OR` that sets it
(`FXOpcodes.cpp:3579`; the definition is `EffectQueue.h:65`).
Other `IE_IMMUNITY` bits are read (`IMM_GUARDIAN` at `Triggers.cpp:4151` and
`Actor.cpp:7734`), and `HasImmunityEffects` tests the whole word the level bit lives in
(`Triggers.cpp:4170–4179`), so the stat itself is live — only these two bits are markers.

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
The level is a **bit index**, so level 0 sets bit 0 (`1`), level 9 sets bit 9
(`0x200`), and level 10 and above write nothing and report `FX_NOT_APPLIED`
(`:3577–3582`).

## Globe overlays — op 155 / op 156

| op                             | handler                          | effect                                                                                        |
| ------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------- |
| 155 `0x9b` Overlay:MinorGlobe  | `fx_set_minorglobe_state` :5027  | dead → NOT_APPLIED; `STAT_BIT_OR_PCF(IE_MINORGLOBE, 1)` sets the **bit-0 marker**; FX_APPLIED |
| 156 `0x9c` Overlay:ShieldGlobe | `fx_set_shieldglobe_state` :5040 | dead → NOT_APPLIED; `STAT_SET_PCF(IE_SHIELDGLOBE, 1)`; FX_APPLIED                             |

`IE_SHIELDGLOBE` (65, ie_stats.h:287) has **no C++ consumer** — a pure marker written
only here and by the IWD plugin (`IWDOpcodes.cpp:2245`); the actual spell-shield
absorption is the decrementing op-201 record. The `MINORGLOBE` bit-0 marker only
drives the overlay PCF, since absorption reads the live record. Both handlers test
`STATE_DEAD` **before** touching the stat, so a dead target keeps a clean word
(`:5030–5032`, `:5043–5045`).

## Overlays

`pcf_minorglobe` / `pcf_shieldglobe` (`Actor.cpp:1397/1385`, engine
`core/Scriptable/Actor.js`) toggle the globe overlays when the marker stats change.
The dispatch is a **stat-indexed table**, not a name lookup:
`post_change_functions[MAX_STATS]` (`Actor.cpp:1525–1558`) holds 256 slots of which
51 are named, and slots **64 / 65 / 66 / 67** are `pcf_minorglobe` /
`pcf_shieldglobe` / `pcf_grease` / `pcf_web` (`:1534`), with `pcf_bounce` at 253
(`:1557`). Slot 64 _is_ `IE_MINORGLOBE` and 65 _is_ `IE_SHIELDGLOBE`; a slot that
moves by one silently attaches an overlay to a different stat. Two sites run the
table: `Actor::SetStat` (`:2524–2542`) runs the slot **only when the clamped value
differs** and the caller asked for it, and the `RefreshEffects` tail
(`:2858–2864`) runs every changed slot — every slot at all on the first pass. So
op 102's `1 << value` write reaches `pcf_minorglobe`, and only its bit-0 test
(`newValue & 1`) decides the overlay; the VVC cells are removed when the bit
clears (`:1404–1406`; the shield globe's twin is `:1392–1394`). Because of the
change test a repeated write of the same word raises nothing a second time.

Which of the two sites runs is decided by the **write macro**, and the globe handlers do not use
the same one (`core/EffectQueue.h:90–93`): `STAT_BIT_OR` and `STAT_SET` pass `pcf = 0`, so op 102's
two writes (`FXOpcodes.cpp:3578–3579`) are seen only when the next `RefreshEffects` walks the changed
slots; `STAT_SET_PCF` passes `pcf = 1` (op 156, `:5046`), and `STAT_BIT_OR_PCF` is `NewStat(stat,
1, MOD_BITOR)`, which ORs into **`BaseStats`** and then calls `SetStat(…, 1)` (`Actor.cpp:3450`; op
155, `:5035`). So the overlays' own marker bits raise their animation at write time, while a
minor-globe level bit waits for the refresh — and op 155 leaves its bit in the _base_ word, which a
`RefreshEffects` rebuild keeps, where op 156's `SetStat` write is re-established only by re-running
the queued effect. Two
numbers must not be confused here: the **stat** is
`IE_MINORGLOBE` 64 / `IE_SHIELDGLOBE` 65, while the **overlay** is
`OV_MINORGLOBE` 6 / `OV_SHIELDGLOBE` 3 (`includes/overlays.h:20` and `:23`, port
`includes/overlays.js`) — the shield globe is overlay 3, not 65 and not 7
(`OV_GLOBE`). [`spell-protection.overlay.test.js`](../../../tests/magic/spell-protection.overlay.test.js)
drives both PCFs directly: a level-3 op-102 write (`0b1000`) leaves the globe
down, bit 0 raises it, clearing bit 0 removes the cells, and a second raise does
not stack a second VVC.
[`spell-protection.pcf.test.js`](../../../tests/magic/spell-protection.pcf.test.js)
pins the table itself — the 51 named slots at their exact indices, slot 64/65
reached through a real stat write, the four overlay indices, the bounce slot's
whole-word test, and both dispatch sites' change laws.

No deviations are known for this page; the retired sim's notes on its "family
approach" are [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/spell-protection-sim-notes.md).

[`spell-protection.test.js`](../../../tests/magic/spell-protection.test.js) pins
all of the above through the real handlers and the real `EffectQueue` gate: the
bit each op-102 level writes (including the level-10 refusal), both overlay
handlers' dead/alive arms with the overlay PCF observing the stat, and the
absorption arms — matching level, self-cast, the _MagicAttack_ pierce (twin only),
and the parameter layouts above: a record with its level in the wrong parameter
does not resist, and one absorb spends `Parameter1` on every live op-201 record
(`5 − 3 = 2` on the level-3 record while the level-7 record's `2 − 3` clamps to 0).
The overlay half of §"Overlays" — which is _not_ visible through the opcode
handlers, because they only write the stat — is pinned separately by
[`spell-protection.overlay.test.js`](../../../tests/magic/spell-protection.overlay.test.js).
