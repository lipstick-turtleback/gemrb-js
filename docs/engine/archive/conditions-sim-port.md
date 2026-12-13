# Condition states: retired-sim port notes

Archived verbatim from [`conditions.md`](../mechanics/characters/conditions.md)
on 2026-12-13 (AGENTS.md rule 25). This is the whole page as it stood; its port
notes described the retired `@grb/sim`. The live page keeps the upstream law and
names the engine handlers.

## Condition states — Stun (op 45/46) and Hold (op 175/185/162)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_set_stun_state`,
`fx_cure_stun_state`, `fx_hold_creature`, `fx_cure_hold_state`),
`core/EffectQueue.{h,cpp}` (STATE_SET / BASE_STATE_CURE / `match_ids`),
`unhardcoded/bg2/effects.ids`. Status: Stun ported round 239, Hold round 240
(pass-3 recheck), pinned by `stun-state.test.js` / `hold-state.test.js`. The P1
crowd-control setter family is complete: Panic/fear r241, Feeblemind r242, Web r243,
and Charm (op 5) r268 (`charm-state.test.js`). Charm flips the target's EA to the
caster's side (FXOpcodes.cpp:1141): GENERAL race gate (Parameter1), flavor switch
(Parameter2: 0/1 charmed, 2/3 dire, 4 domination, 5 thrall; 1000+ no-message twins),
FirstApply ClearActions + caster-enemy/player-charmed flags in DiceThrown/DiceSides,
newest-only suppression (countEffects/getEffectOrder). IE_EA via setStat (resetStats
restores); actor.allegiance flipped and restored on the expiry pass. EA_CHARMEDPC=254,
IE_THRULLCHARM=149. IWD2 spell-state gates + SS_DOMINATION unported; charm message
host-side; cure-removal allegiance restoration a follow-up. Charm snap-out
(Actor.cpp:2781-2799) landed r269: a charmed actor hurt by its charmer snaps out —
EA_CHARMED + good attacker (EA<=GOODCUTOFF) → ENEMY, EA_CHARMEDPC + evil attacker
(EA>=EVILCUTOFF) → PC; only the plain charm (Parameter2 1/1001) is removed, dire stays.
The sim runs the attackedby limb from damageActor with the hitter (objects.LastAttacker
unported); the tombstoned charm skips the expiry restore so the reverted EA sticks.

## State:Stun, op 45 (`0x2d`, effects.ids:47; FXOpcodes.cpp:2397)

```
if STATE_GET(STATE_DEAD) || InCutSceneMode(): return FX_NOT_APPLIED   # :2402
## IWD2 bloodrage / EE eye-fort / power-word-stun (Parameter2==2) — dead on BG2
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

## State:Panic (fear), op 24 (`0x18`; FXOpcodes.cpp:1868)

```
# IWD2 bloodrage / EE eye-mind limbs — dead on BG2
if TimingMode == INSTANT_PERMANENT: BASE_STATE_SET(STATE_PANIC)   # :1884
else: STATE_SET(STATE_PANIC)                                      # :1887
# "run away and reevaluate every round" (:1892): FirstApply || Ticks % round_size
if FirstApply || Ticks % round_size == 0:
    if InParty: SelectActor(false)            # deselect (presentation)
    VerbalConstant(Panic)                     # presentation
    action = caster ? RunAwayFromNoInterrupt([-1], round_size) : RandomWalk()
    action.int2 = 1                           # panic-marked
    if current.int2 == 1: ReleaseCurrentAction()
    AddActionInFront(action)
return FX_PERMANENT                           # :1917
```

Port (`fxSetPanicState`): sets STATE_PANIC (base/modified by timing) and queues
the flee action — `RunAwayFromNoInterrupt` from the caster when present, else
`RandomWalk` — re-queued every round (`fx._panicArmed` marker stands in for
`fx.FirstApply`, which the port does not carry). Deviations: the flee is queued
via `queueActions` (upstream `AddActionInFront`); the party deselect + panic
verbal constant are presentation. Cure:Panic (op 161, `makeStateCure`) clears it.

### The flee movement — `Movable::runAwayFrom`

`RunAwayFrom`/`RunAwayFromNoInterrupt` (Actions.cpp:1598/1608) →
`RunAwayFromCore` (GSUtils.cpp:2617) → `Movable::RunAwayFrom` (Movable.cpp:849)
→ `Map::RunAway` (Map.cpp:2686) → `PathFinder::CalculateRunAwayPoint`
(PathFinder.cpp:137). Ported scoped as `Movable::runAwayFrom(source, maxDistance,
rng)` + the `RunAwayFrom*` action family: normalize the away-vector by
stepTime/speed, extend it up to `maxDistance` tile-diagonals checking **terrain**
passability (`allowActors: true` — the upstream `GetBlockedInRadiusTile` reads
tileProps, not actor stamps), randomly rotating when blocked (corner-backoff,
16 tries), then `walkTo` the flee point. `maxDistance = int0 × stepTime / speed`
(GSUtils.cpp:2662). Deviations: the async `ScheduleFindPath(RunAway)` is the
port's synchronous `walkTo`; the NoInterrupt/LeaveArea flags and the LeaveArea
morale reset are unported; the action holds while the walk is live and releases
on arrival (the re-flee cadence is driven by the handler re-queuing each round).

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
queued and re-asserts `INT=3` every refresh. Port (`fxSetFeeblemindedState`):
`stateSet(STATE.FEEBLE)` + `newStat(STAT.INT, 3, MOD_TYPE.ABSOLUTE)`.

## Cure:Feeblemind, op 77 (`0x4d`; FXOpcodes.cpp:3141)

```
BASE_STATE_CURE(STATE_FEEBLE)
fxqueue.RemoveAllEffects(State:Feeblemind)    # op 76
# portrait-icon sweep (presentation)
return FX_NOT_APPLIED
```

Port (`fxCureFeeblemindedState`): base+modified cure (the port's `makeStateCure`
immediate-cure convention) + `removeAllEffectsByOpcode(76)`. Removing the source
effect lets both `STATE_FEEBLE` and the `INT=3` write revert on the next refresh
(ResetStats copies Base → Modified). Supersedes the earlier generic
`makeStateCure(STATE.FEEBLE)` registration, which cleared the bit but left the
effect queued to re-assert INT=3.

## Overlay:Web, op 157 (`0x9d`; FXOpcodes.cpp:5051)

```
# IWD2 FreeAction/Aegis spell-state gates — dead on BG2
SetSpellState(SS_WEB)            # spell state, unported
STAT_SET_PCF(IE_WEB, 1)          # :5058 — web-overlay stack (PCF = presentation)
STAT_SET(IE_HELD, 1)             # :5059 — immobile, like Hold
STATE_SET(STATE_HELPLESS)        # :5060 — ALSO skips scripts (unlike Hold/Stun)
return FX_APPLIED                # :5061
```

Web is the one crowd-control setter that also sets `STATE_HELPLESS`, so the
entangled target skips scripts (Map.cpp:509) as well as being immobile
(`IE_HELD` feeds `isImmobile`). Port (`fxSetWebState`): `newStat(STAT.WEB, 1,
ABSOLUTE)` + `newStat(STAT.HELD, 1, ABSOLUTE)` + `stateSet(STATE.HELPLESS)`;
`STAT.WEB = 67` (ie_stats.h:289) added. The `IE_WEB` PCF (web overlay animation)
is presentation. **No dedicated cure opcode** — the effect expires by duration
(FreeAction op 163 = `fx_cure_slow_state` :5140 only clears movement modifiers,
not web). With Web landed, all five P1 crowd-control setters are ported.
