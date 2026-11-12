# Spec: condition states — Stun (op 45/46) and Hold (op 175/185/162)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_set_stun_state`,
`fx_cure_stun_state`, `fx_hold_creature`, `fx_cure_hold_state`),
`core/EffectQueue.{h,cpp}` (STATE_SET / BASE_STATE_CURE / `match_ids`),
`unhardcoded/bg2/effects.ids`. Status: Stun ported round 239, Hold round 240
(pass-3 recheck), pinned by `stun-state.test.js` / `hold-state.test.js`. Part of
the P1 crowd-control setter family (fear / web remain — gameplay-gap-review.md).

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

## State:Hold, op 175 / State:Hold2, op 185 (`0xaf`/`0xb9`; FXOpcodes.cpp:5346)

```
if STATE_GET(STATE_DEAD): return FX_NOT_APPLIED            # :5351
# IWD2 FreeAction/BloodRage/Aegis spell-state gates — dead on BG2
if !match_ids(target, Parameter2, Parameter1): return FX_NOT_APPLIED
SetSpellState(SS_HELD)                                     # spell state, unported
STAT_SET(IE_HELD, 1)                                       # SetStat(HELD, 1, 0)
# portrait icon (presentation)
return FX_APPLIED
```

`IE_HELD` (stat 58) feeds `isImmobile` directly (Actor.cpp:6667) — the held actor
cannot move and is auto-hit. Like Stun, Hold does **not** set `STATE_HELPLESS`,
so its scripts still tick. Both op 175 and op 185 run `fx_hold_creature`.

### `match_ids` (EffectQueue.cpp:180–241) — the IDS-targeting gate

`value == 0` → no restriction (true). Otherwise `table` selects the stat:
0 faction, 1 team, 2 EA (`ID_Allegiance`), 3 general, 4 race, 5 class, 6 specific,
7 gender, 8 alignment (two 4-bit bands, both must match when non-zero), 9 classmask.
Port (`matchIds`, exported): the stat cases read the ported STAT slots; EA uses
the port's Allegiance equality convention. **Deviations:** class (5) and
classmask (9) need `GetActiveClass`/`GetClassMask` (unported) → no match; the
`GEN_DEAD` PST hack in the general arm is dead on BG2.

## Cure:Hold, op 162 (`0xa2`; FXOpcodes.cpp:5124)

```
fxqueue.RemoveAllEffects(State:Hold)          # op 175
fxqueue.RemoveAllEffects(State:HoldNoIcon)    # op 109
# portrait-icon sweep (presentation)
return FX_NOT_APPLIED
```

Cure:Hold removes the hold **effects**, not a state bit — once they are
tombstoned, `IE_HELD` clears on the next refresh (ResetStats copies Base →
Modified). **Upstream quirk kept:** it does NOT remove State:Hold2 (op 185)
(`:5127` comment). This supersedes the earlier generic `makeStateCure(HELPLESS)`
registration for op 162, which cleared a state bit Hold never sets.
