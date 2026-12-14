# Resurrection — Cure:Death (op 32) / Raise Dead

[Executable tests](../../../tests/combat/resurrection.test.js) · [Shipped BG2:EE effect table](../../../tests/combat/resurrection.bg2ee.test.js)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cure_dead_state`, `Resurrect` helper),
`core/Scriptable/Actor.cpp` (`Actor::Resurrect`). Engine: `fxCureDead` and `Actor.resurrect` (see Port below), pinned in `fxopcodes.test.js`. The first port (round 254) lived in the retired sim.

## Opcode

**Cure:Death = 0x20 = 32** (`fx_cure_dead_state`, FXOpcodes.cpp:2128,
EFFECT_TAMING). The gap-review's earlier "57/58 raise dead" numbers were wrong
(0x39 = Alignment:Change, 0x3a = DispelEffects). Handler:

```
if STATE_GET(STATE_DEAD):
    Resurrect(Owner, target, fx, fx->Pos)   # :2133
return FX_NOT_APPLIED                        # :2135 (instant, does not stick)
```

"True seeing" has **no separate opcode** — it is a spell bundling op 193
see-invisible, and that opcode's whole body is `STAT_SET(IE_SEEINVISIBLE,
fx->Parameter2)` returning `FX_APPLIED` (`FXOpcodes.cpp:5717–5722`, registered as
`InvisibleDetection` at `:571`; ported as `fxSeeInvisible`, `handlers.js:3302–3305`,
registered `:6183`). It grants a _checking_ bonus only: the illusion machinery
beside it is `IE_DETECTILLUSIONS`, refreshed from the skill columns
(`Actor.cpp:3130`, `Actor.js:9145`) and read by `IsInvisibleTo`
(`Actor.cpp:11494–11497`). The see-invisible limb is pinned by the chapter test
above.

## Actor::Resurrect — `Actor.cpp:5455–5508`

```
if not Modified[IE_STATE_ID] & STATE_DEAD: return   # :5457
InternalFlags &= IF_FROMGAME; |= IF_ACTIVE | IF_VISIBLE
SetBaseBit(IE_STATE_ID, STATE_DEAD, false)   # :5462
BaseStats[IE_GENERAL] = GEN_HUMANOID
SetBase(IE_STATE_ID, 0); SetBase(IE_AVATARREMOVAL, 0); deadArea.Reset()
if destPoint non-zero: SetPosition(destPoint, true)  # :5467–5468
if ShouldModifyMorale: SetBase(IE_MORALE, 10)        # :5470
SetBase(IE_HITPOINTS, 1)                     # :5473
Stop(); SetStance(IE_ANI_EMERGE)
# death variable afterwards: HAS_KAPUTZ decrements "{}_DEAD", else the local is zeroed
```

The liveness test reads the **modified** `IE_STATE_ID`, so a death-flagged actor with
a clean base stat is still a corpse; the revive clears both the base bit and the base
stat. **HP law:** Raise Dead leaves the target at **1 HP**; a Resurrect spell sets max
HP in a _separate_ effect (the comments at :5471–5472).

## Port

Op 32 is `fxCureDead` (`plugins/FXOpcodes/handlers.js`, `FXOpcodes.cpp:2128`),
which acts only on a dead target. It and the other raise-dead opcodes share
`resurrectCore` (`FXOpcodes.cpp:942–954`), which moves the target to the caster's area through `moveBetweenAreasCore` when the
areas differ, then calls `Actor.resurrect` (`core/Scriptable/Actor.js`,
`Actor.cpp:5455–5508`). That method ports the whole upstream body: the
`IF_ACTIVE | IF_VISIBLE` flags, clearing `STATE_DEAD`, the `GEN_HUMANOID`
reset, morale 10 when `ShouldModifyMorale` allows it, the `IE_ANI_EMERGE`
stance and the `HAS_KAPUTZ` death-variable decrement. The deviations recorded
for the retired sim (same-area only, the flag and morale limbs, a separate
`dead` flag) no longer apply.

The chapter test drives the real `Actor.prototype.resurrect` against a stat-only
fixture, so it pins the living-target early return, the flag/stat/stance/morale
writes in order, the 1-HP law and the zero-destination case; it also runs the
`Cure:Death` handler on a living and a dead target and pins
`FX_NOT_APPLIED` for both. The opcode _number_ is bound from `effects.ids` at
`Globals::Init`, so the BG2:EE test reads GemRB's shipped
`unhardcoded/bg2ee/effects.ids` and pins `0x20`/`0x39`/`0x3a`.
