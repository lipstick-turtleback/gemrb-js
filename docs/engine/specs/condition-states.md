# Spec: condition states — Stun (op 45) / Cure:Stun (op 46)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_set_stun_state`,
`fx_cure_stun_state`), `core/EffectQueue.h` (STATE_SET / BASE_STATE_CURE),
`unhardcoded/bg2/effects.ids`. Status: ported round 239 (pass-3 recheck), pinned
by `packages/sim/test/stun-state.test.js`. First of the P1 crowd-control setter
family (hold / fear / web remain — gameplay-gap-review.md).

## State:Stun, op 45 (`0x2d`, effects.ids:47; FXOpcodes.cpp:2397)

```
if STATE_GET(STATE_DEAD) || InCutSceneMode(): return FX_NOT_APPLIED   # :2402
# IWD2 bloodrage / EE eye-fort / power-word-stun (Parameter2==2) — dead on BG2
STATE_SET(STATE_STUNNED)                                              # :2424
# portrait icon :2425 (presentation); SS_AWAKE (Parameter2==1) IWD spell state
return FX_APPLIED
```

`STATE_STUNNED` (0x8, ie_stats.h:89) is a member of `STATE_STILL`
(0xc8 = STUNNED|FROZEN|PETRIFIED), so the existing `isImmobile` /
`immobileTarget` machinery picks it up: the stunned actor cannot move and is
auto-hit. Stun does **not** set `STATE_HELPLESS`, so its scripts still tick
(movement actions fail because it is immobile) — matching upstream, where the
Map::UpdateScripts HELPLESS skip does not fire for a mere stun.

## Cure:Stun, op 46 (`0x2e`, effects.ids:48; FXOpcodes.cpp:2437)

```
BASE_STATE_CURE(STATE_STUNNED)                       # SetBaseBit(STATE_ID, bit, false)
fxqueue.RemoveAllEffects(State:Stun)                 # op 45
fxqueue.RemoveAllEffects(State:HoldNoIcon)           # op 109
# portrait-icon sweeps (presentation)
return FX_NOT_APPLIED
```

Port: `fxCureStunState` base-cures **and** modified-cures the bit (the port's
`makeStateCure` convention cures both layers so the cure is immediate, not
deferred to the next refresh), then `removeAllEffectsByOpcode(45)` +
`removeAllEffectsByOpcode(109)` so the source effects cannot re-apply. This
supersedes the earlier generic `makeStateCure(STATE.STUNNED)` registration,
which cleared the bit but left the stun effect queued to re-assert on refresh.

## Deviations / scope

- IWD2/EE limbs (bloodrage, eye-fort, power-word-stun `Parameter2==2`,
  `SS_AWAKE`) are dead on BG2 — not ported.
- Portrait icons are presentation (rule 5), unported.
- The immediate modified-cure is the port's established `makeStateCure`
  convention; upstream `BASE_STATE_CURE` alone syncs Modified on the next
  RefreshEffects.
