# Resurrection — Cure:Death (op 32) / Raise Dead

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
see-invisible (`fxSeeInvisible`, already ported); its illusion-immunity limbs are
unported.

## Actor::Resurrect — `Actor.cpp:5455`

```
if not STATE_DEAD: return                    # :5456
InternalFlags &= IF_FROMGAME; |= IF_ACTIVE | IF_VISIBLE
clear STATE_DEAD; BaseStats[IE_GENERAL] = GEN_HUMANOID
SetBase(IE_STATE_ID, 0); SetBase(IE_AVATARREMOVAL, 0); deadArea.Reset()
if destPoint non-zero: SetPosition(destPoint)  # :5466
if ShouldModifyMorale: SetBase(IE_MORALE, 10)
SetBase(IE_HITPOINTS, 1)                     # :5471
Stop(); SetStance(IE_ANI_EMERGE)
# HAS_KAPUTZ death-variable readjust (IWD2)
```

**HP law:** Raise Dead leaves the target at **1 HP**; a Resurrect spell sets max HP
in a _separate_ effect (the comment at :5470).

## Port

Op 32 is `fxCureDead` (`plugins/FXOpcodes/handlers.js`, `FXOpcodes.cpp:2128`),
which acts only on a dead target. It and the other raise-dead opcodes share
`resurrectCore` (`FXOpcodes.cpp:941–953`), which moves the target to the caster's area through `moveBetweenAreasCore` when the
areas differ, then calls `Actor.resurrect` (`core/Scriptable/Actor.js`,
`Actor.cpp:5455–5508`). That method ports the whole upstream body: the
`IF_ACTIVE | IF_VISIBLE` flags, clearing `STATE_DEAD`, the `GEN_HUMANOID`
reset, morale 10 when `ShouldModifyMorale` allows it, the `IE_ANI_EMERGE`
stance and the `HAS_KAPUTZ` death-variable decrement. The deviations recorded
for the retired sim (same-area only, the flag and morale limbs, a separate
`dead` flag) no longer apply.
