# Spec: resurrection — Cure:Death (op 32) / Raise Dead

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cure_dead_state`, `Resurrect` helper),
`core/Scriptable/Actor.cpp` (`Actor::Resurrect`). Status: ported round 254 (pass-3
recheck), pinned by `raise-dead.test.js`.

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
in a _separate_ effect (the comment at :5470). The port sets `hp = 1`.

## Port

- `combat.js resurrectActor(target, destPoint)`: gate on `IF_REALLYDIED` (the port's
  STATE_DEAD substitute, `die()`), clear `IF_REALLYDIED | IF_JUSTDIED` + the
  `STATE_DEAD` bit (stats `stateCure` + `target.state`), `hp = 1`, `movable.stop()`,
  clear `currentTarget`/`inCombat`, reposition via `teleportActor` when destPoint is
  non-zero.
- `spells.js fxCureDeadState` (op 32): if `IF_REALLYDIED`, `resurrectActor(target,
  fx.position)`; `FX_NOT_APPLIED`.

## Deviations

- The upstream `Resurrect` helper's inter-area `MoveBetweenAreasCore` limb
  (FXOpcodes.cpp:950) is unported — same-area resurrection only.
- `IF_FROMGAME/ACTIVE/VISIBLE` flag shuffle, `GEN_HUMANOID` reset, morale=10
  (`ShouldModifyMorale`), the `IE_ANI_EMERGE` stance (presentation, rule 5), and the
  `HAS_KAPUTZ` death-variable readjust (IWD2) are unported.
- STATE_DEAD is read from the sim's death flags (the documented `dead`-flag
  deviation shared with the other state cures).
