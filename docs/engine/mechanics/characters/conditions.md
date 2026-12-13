# Condition states — stun, hold, panic, feeblemind, web and charm

[Executable tests](../../../tests/characters/conditions.test.js) · [Modal states](modal-states.md) · [Stat modifiers](stat-modifiers.md)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_set_stun_state`,
`fx_cure_stun_state`, `fx_hold_creature`, `fx_cure_hold_state`),
`core/EffectQueue.{h,cpp}` (STATE_SET / BASE_STATE_CURE / `match_ids`),
`unhardcoded/bg2/effects.ids`.

**Port.** Every handler on this page lives in `plugins/FXOpcodes/handlers.js` and
follows upstream line for line, IWD2/EE spell-state gates and portrait icons
included: `fxSetStun` / `fxCureStun`, `fxHoldCreature` / `fxHoldCreatureNoIcon` /
`fxCureHold`, `fxSetPanic` (the flight is `panicFleeCore` in `boot.js`),
`fxSetFeeblemind` / `fxCureFeeblemind`, `fxSetWeb` and `fxSetCharmed`. The
IDS gate is `matchIds` in `core/EffectQueue.js`. Charm (op 5, `FXOpcodes.cpp:1141`)
flips the target's EA to the caster's side, keeps only the newest charm
(`countEffects` / `getEffectOrder`), clears actions on first apply, shows the
charm/dire/controlled strings and sets `SS_DOMINATION` for domination. The charm
snap-out when the charmer hurts its victim is part of `Actor.refreshEffects`
(see [stat modifiers](stat-modifiers.md#refresheffects-tail-limbs)). The
[executable test](../../../tests/characters/conditions.test.js) parses the
vendored BG2:EE `effects.ids` for the opcode numbers, dispatches the real
handler through `OpcodeRegistry`, and asserts the bit/stat/spell-state result
and the refusals — the stun and hold "not HELPLESS" split, the
`Cure:Hold`-spares-`State:Hold2` quirk, web's extra `STATE_HELPLESS`, the
Feeblemind `INT=3` that must stay queued, panic's base-vs-modified bit chosen by
the timing mode, and the whole `match_ids` table. The retired
sim's port notes for this page are [archived](../../archive/conditions-sim-port.md).

## State:Stun, op 45 (`0x2d`, effects.ids:47; FXOpcodes.cpp:2397)

```
if STATE_GET(STATE_DEAD) || InCutSceneMode(): return FX_NOT_APPLIED   # :2402
# IWD2 bloodrage / EE eye-fort / power-word-stun (Parameter2==2) — dead on BG2
STATE_SET(STATE_STUNNED)                                              # :2424
# portrait icon :2425–2429 (presentation); SS_AWAKE (Parameter2==1) IWD spell state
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

The engine's `fxCureStun` does exactly this, plus the upstream `Icon:Display` sweeps for the held and hopeless icons. The cure is a base cure, so the modified bit clears on the next refresh.

## Scope

- The IWD2/EE limbs (bloodrage, eye of fortitude, power-word stun
  `Parameter2 == 2`, `SS_AWAKE`) are ported but dead on BG2 data.

## State:Hold, op 175 / State:Hold2, op 185 (`0xaf`/`0xb9`; FXOpcodes.cpp:5346)

```
if STATE_GET(STATE_DEAD): return FX_NOT_APPLIED            # :5351
# IWD2 FreeAction/BloodRage/Aegis spell-state gates — dead on BG2
if !match_ids(target, Parameter2, Parameter1): return FX_NOT_APPLIED
SetSpellState(SS_HELD)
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
The engine's `matchIds` (`core/EffectQueue.js`) reads the stats directly; class (5) compares `getActiveClass()` and classmask (9) tests `getClassMask()`. The `GEN_DEAD` PST hack in the general arm is dead on BG2.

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
(`:5127` comment). The engine's `fxCureHold` matches, including the held-icon sweep.

## State:Panic (fear), op 24 (`0x18`; FXOpcodes.cpp:1868)

```
# IWD2 bloodrage / EE eye-mind limbs — dead on BG2
if TimingMode == INSTANT_PERMANENT: BASE_STATE_SET(STATE_PANIC)   # :1884
else: STATE_SET(STATE_PANIC)                                      # :1886
# "run away and reevaluate every round" (:1889–1891): FirstApply || Ticks % round_size
if FirstApply || Ticks % round_size == 0:
    if InParty: SelectActor(false)            # deselect (presentation)
    VerbalConstant(Panic)                     # presentation
    action = caster ? RunAwayFromNoInterrupt([-1], round_size) : RandomWalk()
    action.int2 = 1                           # panic-marked
    if current.int2 == 1: ReleaseCurrentAction()
    AddActionInFront(action)
return FX_PERMANENT                           # :1917
```

The engine's `fxSetPanic` sets the state by timing mode and, on first apply or each round boundary, calls `panicFleeCore` (`boot.js`): deselect, the panic verbal constant, then `RunAwayFromNoInterrupt([-1],300)` from the caster (`RunAwayFrom` under IWD map dimensions) or `RandomWalk()`, marked `int0Parameter = round_size` and `int2Parameter = 1`, and added in front of the queue (releasing the current action only when that action is our own, `int2Parameter == 1`). Tests: `r2277-panic-flee-log.test.js` and, for the timing-mode bit and the per-round re-arm, `../../../tests/characters/conditions.test.js`.

### The flee movement — `Movable::runAwayFrom`

`RunAwayFrom`/`RunAwayFromNoInterrupt` (Actions.cpp:1598/1608) →
`RunAwayFromCore` (GSUtils.cpp:2617) → `Movable::RunAwayFrom` (Movable.cpp:849)
→ `Map::RunAway` (Map.cpp:2686) → `PathFinder::CalculateRunAwayPoint`
(PathFinder.cpp:137). The engine ports this chain; the movement is `Movable.runAwayFrom` (`core/Scriptable/Movable.js`).

## State:Feeblemind, op 76 (`0x4c`; FXOpcodes.cpp:3126)

```
STATE_SET(STATE_FEEBLE)          # :3129
STAT_SET(IE_INT, 3)              # :3130 — intellect irrevocably dropped to 3
# EE portrait icon (presentation)
return FX_APPLIED                # :3136 — always stored, re-asserted each refresh
```

Unlike Panic, Feeblemind always uses `STATE_SET` (modified) and is always
`FX_APPLIED` — the comment (:3133) notes the INT write "wouldn't be easily cured
if it would go away after irrevocably altering another stat", so the effect stays
queued and re-asserts `INT=3` every refresh. The engine's `fxSetFeeblemind` sets the state and `setStat(IE_INT, 3)`, with the EE portrait icon.

## Cure:Feeblemind, op 77 (`0x4d`; FXOpcodes.cpp:3141)

```
BASE_STATE_CURE(STATE_FEEBLE)
fxqueue.RemoveAllEffects(State:Feeblemind)    # op 76
# portrait-icon sweep (presentation)
return FX_NOT_APPLIED
```

The engine's `fxCureFeeblemind` base-cures the bit and removes the source effects and icon. Removing the source effect lets both `STATE_FEEBLE` and the `INT=3` write revert on the next refresh (ResetStats copies Base → Modified).

## Overlay:Web, op 157 (`0x9d`; FXOpcodes.cpp:5051)

```
# IWD2 FreeAction/Aegis spell-state gates — dead on BG2
SetSpellState(SS_WEB)
STAT_SET_PCF(IE_WEB, 1)          # :5059 — web-overlay stack (PCF = presentation)
STAT_SET(IE_HELD, 1)             # :5060 — immobile, like Hold
STATE_SET(STATE_HELPLESS)        # :5061 — ALSO skips scripts (unlike Hold/Stun)
return FX_APPLIED                # :5062
```

Web is the one crowd-control setter that also sets `STATE_HELPLESS`, so the
entangled target skips scripts (Map.cpp:509) as well as being immobile
(`IE_HELD` feeds `isImmobile`). The engine's `fxSetWeb` matches, FreeAction/Aegis gates and `SS_WEB` included; `IE_WEB` is stat 67 (ie_stats.h:289). **No dedicated cure opcode** — the effect expires by duration
(FreeAction op 163 = `fx_cure_slow_state` :5140 only clears movement modifiers,
not web).
