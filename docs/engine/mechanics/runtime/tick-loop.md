# Host loop, ticks, clocks, and script scheduling

[Executable tests](../../../tests/runtime/tick-loop.test.js) · [Frame order](../../../tests/runtime/tick-loop.order.test.js) · [World-tick passes](../../../tests/runtime/tick-loop.passes.test.js) · [Specification](../index.md) · [Clocks and frame scheduling](clocks.md) · [Pause](pause.md) · [Time Stop](../magic/time-stop.md)

## 1. Constants

Use the [ruleset time table](clocks.md#ruleset-time) for the distinction between milliseconds, logical ticks, rounds, turns and saved seconds. The following constants belong to the script and area passes.

| Name                      | Value    | Where                    | Meaning                                                      |
| ------------------------- | -------- | ------------------------ | ------------------------------------------------------------ |
| script stagger            | 16 ticks | `Scriptable.cpp:191`     | each actor reaches its phase every 16 local updates          |
| `TriggerCountdown`        | 5        | `Scriptable.cpp:264–271` | pending events arm before the same pass decrements           |
| `IdleTicks` threshold     | 15       | `Scriptable.cpp:211`     | request evaluation when IdleTicks exceeds 15                 |
| `MAX_SCRIPTS`             | 8        | `Scriptable.h:41`        | script slots                                                 |
| `MAX_MAPS_LOADED`         | 1        | `Game.cpp:67`            | resident count above which the script pass attempts eviction |
| `CombatCounter` set value | 150      | `Game.cpp:1619`          | ticks of "recent combat" after an attack                     |

## 2. Host loop (per frame)

`Interface::Main`'s loop is `do { … } while (SwapBuffers(CapFPS) == GEM_OK && !(QuitFlag & QF_KILL))`
(`Interface.cpp:1030–1079`). One iteration, in this order:

1. **Timer sweep** — every running `Timers` entry gets `Update(time)` and finished timers
   are erased (`:1031–1038`). `time` here is the sample taken at the **end of the previous**
   iteration (`:1024` seeds it, `:1053` refreshes it), so the sweep never sees this frame's
   clock.
2. **Quit-pending drain** — `while (QuitFlag && QuitFlag != QF_KILL) HandleFlags()`
   (`:1041–1043`). Upstream relies on every pass clearing what it handled. The port stops the
   drain after a pass that changes neither `QuitFlag` nor the suspended load, logs an ERROR, and
   retries on the next frame, so an unhandled bit cannot freeze the host without a word
   (rule-21 bound, UE-LOOP-1, r2186). A script may ask for another one while it loads, as the pages of the
   character creation with nothing to choose do. All of them run in the same frame, as upstream; one that comes round
   again waits for the next frame (SCRIPTCHAIN-1).
3. **Events, only when a game control exists** — `if (EventFlag) HandleEvents()`, then
   `HandleGUIBehaviour(gamectrl)` on every gamectrl frame regardless of
   `EventFlag` (`:1045–1051`).
4. **Clock sample and the tick gate** — `time = GetMilliseconds()`; the tick is due when
   `time - lastGameUpdate >= 1000 / Time.ticksPerSec` (`:1053–1056`), i.e. 66 ms at the
   default 15 ticks per second.
5. **A due tick** — `GameLoop()`, then `GlobalColorCycle.AdvanceTime(time)`, then
   `lastGameUpdate = time` (`:1057–1063`). `Interface::GameLoop` itself (`:1892–1913`) is:
   derive `update_scripts` from `DF_FREEZE_SCRIPTS`, `GSUpdate(update_scripts)` — which runs
   `GlobalTimer::Update`, or `Freeze` when the bit is set — then, with a game, retarget the
   map to the first selected PC when something is selected, and run `game->UpdateScripts()`
   only when that call returned true. **`ChangeMap` sits outside that gate**: a paused frame
   still retargets the map.
6. **Draw, every frame** — `winmgr->DrawWindows()` (`:1065`), then the FPS block when
   `config.DrawFPS` (`:1066–1077`).

So rendering is independent of the tick: a frame inside the interval draws and does nothing
else, and the timer result gates the script pass on its own. Follow the
[two time checks](clocks.md#two-time-checks-per-frame) for what the timer does with a long
gap; a pause selects `Freeze`, which can still move the viewport, step fades and increment
`RealTime`. The order above, the 66 ms gate and the paused `ChangeMap` are pinned by
[the frame-order test](../../../tests/runtime/tick-loop.order.test.js) against the real
`mainLoopFrame`.

## 3. One world tick (`GlobalTimer::Update`, GlobalTimer.cpp:122)

On an ordinary eligible update, refresh fog, effects and projectiles on the **current** area
(`:169–171`), advance GameTime by one logical tick (`AdvanceTime(1)`, `:175`), [attempt banter and
comments, check boredom](../scripting/banter.md) (`:178–181`), then increment RealTime (`:186`).
The script pass is **not** part of this call: `Interface::GameLoop` runs `game->UpdateScripts()`
only after `GSUpdate` reports an update (`Interface.cpp:1901–1911`). A long host delay cannot
produce multiple world ticks from one timer call — GameTime moves by exactly one — but the same
gap _does_ multiply the viewport and fade steps: `UpdateViewport` computes
`count = advance / interval` and hands it to `DoStep`/`DoFadeStep` (`GlobalTimer.cpp:108–120`),
which is why a frame after a stall can pan and fade several steps at once. See
[boundary examples](clocks.md#reproducible-timer-traces) for initialization, dialogue, lag, pause
and fades.

The three passes are pinned by [the world-tick test](../../../tests/runtime/tick-loop.passes.test.js)
against the real `GlobalTimer.update`: the eligible tick's call order including the
`checkPartyBanter()` → `checkAreaComment()` short circuit, a `DF_FREEZE_SCRIPTS` dialogue skipping
every call but `RealTime++`, and the fade/shake branch refreshing only fog (when no fade is
running) and projectiles. The clock arithmetic around them is
[the clocks test](../../../tests/runtime/clocks.test.js).

## 3.5 Parity recheck — the laws this spine must keep (round 233)

The recursive branch diff of this spine, law by law. The middle column is the reading that
gets the law wrong — each one is what the retired sim did, and each produced a wrong frame:

| Law (cite)                                                                                                                                                                                                                                                                                                                                                                                           | The misreading that breaks it   | What the law requires                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run+display queues iterate in **descending screen-Y** order — `Map::SortQueues` (Map.cpp:2465–2472, `b->Pos.y < a->Pos.y`)                                                                                                                                                                                                                                                                           | insertion order                 | sorted (stable — upstream `std::sort` is unstable; equal-Y ties are our deviation, deterministic)                                                                                                 |
| **Display-queue actors still get `fxqueue.Cleanup()`** — "clean up effects on dead actors too" (Map.cpp:566–571)                                                                                                                                                                                                                                                                                     | skipped                         | cleanup runs                                                                                                                                                                                      |
| Fog/effects/projectiles refresh the **current area only** — `map = game->GetCurrentArea()` (GlobalTimer.cpp:151/169–171); other loaded maps hibernate                                                                                                                                                                                                                                                | all maps                        | current map only                                                                                                                                                                                  |
| **Eviction never removes the current map** — `Game::DelMap` MapIndex guard                                                                                                                                                                                                                                                                                                                           | oldest-first blind              | oldest **non-current** first                                                                                                                                                                      |
| `die()` sets **`IF_REALLYDIED \| IF_JUSTDIED`** in one statement (Actor.cpp:5658–5660, "otherwise it is the same as REALLYDIED"). The one-more-script-pass gate is `Scriptable.cpp:201–204` (`(flags & (REALLYDIED\|JUSTDIED)) == REALLYDIED` → return), and `TickScripting` spends JUSTDIED at `:268`. `GA_NO_DEAD` (`Actor.cpp:6292–6295`) tests **REALLYDIED then STATE_DEAD** and never JUSTDIED | JUSTDIED is a separate dead bit | both flags set together; the gate keys on the pair, targeting on REALLYDIED + STATE_DEAD (port `Scriptable.js:520`, `Actor.validTarget` `Actor.js:4830–4837`; engine pin `targets-valid.test.js`) |
| The **HELPLESS skip clears `IF_JUSTDIED`** (Map.cpp:510) — a stoned/frozen dying actor still finishes dying                                                                                                                                                                                                                                                                                          | flag stuck                      | cleared in the skip limb                                                                                                                                                                          |
| **Pending triggers arm `TriggerCountdown = 5`** before `ExecuteScript` (Scriptable.cpp:264–266) — not only on a fired block                                                                                                                                                                                                                                                                          | armed on fire                   | armed on any pending trigger                                                                                                                                                                      |
| **Charmed throttle**: `STATE_CHARMED && IdleTicks < 5` vetoes needsUpdate (Scriptable.cpp:254–257)                                                                                                                                                                                                                                                                                                   | missing                         | ported (state bit 0x2000, ie_stats.h:101)                                                                                                                                                         |
| **SUMMONDISABLE** joins CASTERHOLD in the evaluation pause (Scriptable.cpp:306–307, IE_SUMMONDISABLE 150 ie_stats.h:416)                                                                                                                                                                                                                                                                             | CASTERHOLD only                 | both stats                                                                                                                                                                                        |
| **ST_TRAVEL regions exempt from TRAP_DEACTIVATED**: `wasActive = !(Flags & TRAP_DEACTIVATED) \|\| Type == ST_TRAVEL` (Map.cpp:595–604; raw ARE type 2 ≡ ST_TRAVEL 3, AREImporter.cpp:2118)                                                                                                                                                                                                           | deactivated travel silenced     | exempt                                                                                                                                                                                            |
| **Mid-pass area departure**: an actor moved to another area by the area script no longer scripts from this side (Map.cpp:488–489)                                                                                                                                                                                                                                                                    | missing                         | `a.map !== this` skip                                                                                                                                                                             |
| **Bookkeeping precedes suppression**: the countdown arm, `IdleTicks = 0`, JUSTDIED burn and countdown decrement run on EVERY evaluated pass, BEFORE ExecuteScript's cutscene/IF_NOINT/CASTERHOLD/SUMMONDISABLE/dialog suppressions return early (Scriptable.cpp:264–271 vs :278–340)                                                                                                                 | suppressions skipped it         | restructured to the upstream order (held/cutscene actors drain + finish dying)                                                                                                                    |

The current [Game.updateScripts](../../../../packages/engine/src/core/Game.js) handles combat transitions, music selection and the death window. [GlobalTimer](../../../../packages/engine/src/core/GlobalTimer.js) calls the area comment check only when the party banter check fails. For replay, [record the random requests](random-draws.md) in execution order.

## 4. Script pass (`Game::UpdateScripts`, Game.cpp:1599–1671)

`Interface` calls the script pass after a successful `GSUpdate` and
selected-party map handling (`Interface.cpp:1892–1912`). The pass itself:

1. Runs the game's normal `Scriptable::Update`, drains completed paths, and
   clears `PartyAttack`. It visits resident maps by index against the live
   map count, so a map appended during the pass can run immediately.
2. Sets the combat counter to 150 on an attack. Otherwise a positive counter
   loses one tick. An attack hard-switches the song and reaching zero requests
   a soft switch. On other ticks, silence accumulates until one round of
   silent ticks has elapsed and requests a soft switch. Music playback and
   combat transitions leave the partial silence count in place
   (`Game.cpp:1576–1596,1616–1629`).
3. Decrements positive state-override and banter timers. Above the resident
   limit it attempts eviction over forward indexes using the initial count.
   When deletion shifts a map into the just-visited slot, that map waits for
   a later pass. The current map is protected, as is a master area if
   `AnotherArea` is empty and eviction is unforced. The latter records the
   master area; encountering the current map records that map. The exit
   spawn runs before the size and master gates. `CanFree` precedes familiar
   repositioning (skip mapless familiars and those running EscapeArea),
   PST's final action processing, purge, deselection, swapout and pathfinder
   deletion notification. Removing an earlier slot adjusts `MapIndex`
   (`Game.cpp:747–824`).
4. Synchronizes the path scheduler against the resulting map list. A pending
   event runs when its counter is zero and is then cleared. The timer still
   decrements on the firing tick (`Game.cpp:1643–1655,1673–1677`).
5. Checks game over before party overflow. An empty roster ends the game.
   Protagonist mode tests the first PC's no-save states and `IF_JUSTDIED`.
   Team mode requires all PCs to have no-save states. With death checks off,
   PST can respawn Nameless when the first PC is in a no-save state. Game
   over disables further protagonist checks, opens the death window and
   disables the non-dialog views. Overflow is gated by game control, dialog,
   container and freeze flags, and a positive party limit. The limit is set to
   zero before opening the reform window (`Game.cpp:1517–1573,1657–1671`).

The Party Reform window uses the live roster and the configured party
cap for its overflow count. Records opens the same window manually
(`GUIScripts/GUIREC.py:222–225`, `GUIScripts/PartyReform.py:17–58,103–128`).
Remove opens the companion confirmation, where Escape cancels and Enter
calls LeaveParty using the selected party slot. BG2 and EE request the
companion's post-dismissal dialogue (`GUIScripts/PartyReform.py:65–101`,
`plugins/GUIScript/GUIScript.cpp:123–132,10417–10455`).
The port clears Remove for protected selections and checks that the
confirmation still addresses the original companion.

The [rest button](../world/party-rest.md#entry-points) schedules its default action only when the pre-rest scripts do not handle it. The [timed event counter](clocks.md#two-time-checks-per-frame) advances during game script passes.

The direct engine port stores the silent-tick counter on the `Game` instance.
Music, UI, scheduler and area services supply the side effects.
`AreaMap.canFree` blocks eviction for extended-party actors (party members
or EA at most familiar), actors using an exit, chasers with a local PC target,
the cutscene runner and limbo creatures (`Map.cpp:2607–2636`,
`Actor.cpp:11353–11357`). The optional host check can veto eviction too.

### Map script pass

The map marks a new traversal-cache frame and samples party presence before
generating and sorting the actor queues. A non-master area with no PCs, or
an empty master area with no PCs, returns. An area with PCs calls `Update`;
a nonempty master area with NPCs only calls `ProcessActions`. The dialog freeze
check follows those calls (`Map.cpp:424–478`).

Queue generation walks actors backwards, deleting actors whose
`CheckOnDeath` succeeds. Active, idle twitching actors go into Display;
other active actors run only when scheduled. Inactive twitching or dying
actors go into Display. Other inactive actors activate and run when scheduled
and visible or due for `ForceScriptCheck`. Visible active or newly activated
actors can trigger autopause, and newly activated visible actors can trigger
spotting. Avatar removal suppresses both notifications. Queues are sorted
by descending Y (`Map.cpp:2395–2472`).
Visible hostiles must have EA strictly above the evil cutoff and lack
`IF_STOPATTACK`. IWD2 also excludes `MC_ENABLED`. Eligible enemies set
`IF_TRIGGER_AP`. The prior queue build's visible-hostile state and the
actor's trigger flag suppress repeated pauses (`Map.cpp:1704–1715`).
The direct port preserves reverse actor insertion order for equal-Y ties.
`ForceScriptCheck` increments a counter on each eligible invisible queue
check and activates after three checks against the actor's tick counter.
The pre- and post-script builds can both advance it (`Actor.cpp:8390–8400`).
Schedule masks use the half-hour offset and GemRB's unsigned `GetHour` input.
With the BG2 time table, time zero resolves to schedule bit 4
(`Core.cpp:256–262`, `Interface.h:115`, `includes/globals.h:158`).

After the dialog gate the map clears the owner of an expired [Time Stop](../magic/time-stop.md#which-updates-run). The actor exemption test uses that owner, while projectile motion tests the global deadline.

The map walks the original RunScripts queue in reverse, skipping actors that
have moved away or are frozen by time stop. It cleans effects before checking
`STATE_HELPLESS`. The helpless skip clears `IF_JUSTDIED` unless state override
is active or the IWD2 race-190 exception applies. Actors that proceed run
`Update`, `UpdateActorState` and `SetSpeed` before movement. Backoff can
decrement to a repath without a step. Moving actors can repath around nearby
actors before stepping, and stalled cutscene actors can bump. The Display
queue gets effect cleanup only (`Map.cpp:485–571`).
The step gate checks current-map membership, speed, immobility, death and
the actor's base `STATE_CANTMOVE` mask (`Map.cpp:678–689`). Immobility
checks caster hold, held, still states and time stop
(`Actor.cpp:6662–6678`). A repath skips an unchanged destination and clears
the path and retry counter when the retry limit has already been exceeded
(`Actor.cpp:8293–8311`).

Doors and containers update before regions. Regions draw portals before the
activation check, and travel regions are exempt from deactivation. Generic
triggers update directly. Proximity regions test entry, record the one-based
trap index, and play the enter sound when used. Travel regions check entrance
eligibility and dialog before testing entry and using the exit. Spawn updates
are followed by queue regeneration and sorting (`Map.cpp:573–646`).
The direct pass uses the mounted region's entry and travel rules and
executes destination transfers through the script runtime. A decoded
search map supplies direct landing-cell adjustment and occupancy. Area
loading, most actor-state work, movement, spawns, bestiary
and presentation use injected operations. Queue removal handles
`IF_CLEANUP`, stops and detaches actors, and delegates death finalization,
party demotion and search-map cleanup (`Actor.cpp:5788–5856`,
`Map.cpp:1773–1795`).

`AreaMap.updateEffects` refreshes resident actors in reverse order
(`Map.cpp:1602–1608`). Deferred NPC arrivals complete in that phase
once their destination is current. See [deferred NPC transfers](../world/area-placement.md#deferred-npc-transfers).

## 5. Scriptable update and scheduling

`Scriptable::Update` increments both tick counters, reduces the aura cooldown,
and updates the unselectable timer. On expiry, an actor refreshes its circle
and a party member is selected quietly with a portrait refresh event.
Scripting runs before [action processing](../scripting/action-queue.md#processing-one-visit). The cast-interruption flag resets
after both (`Scriptable.cpp:161–185`).

`TickScripting` runs at `Ticks % 16 == GlobalID % 16` with an exception
for an area on its first tick. The phase gate precedes forced updates and
the death check. An actor with `IF_REALLYDIED` and `IF_JUSTDIED` can evaluate
once more. A really dead actor without `IF_JUSTDIED` stops before incrementing
the script tick counter (`Scriptable.cpp:187–206`).

- An empty current action, positive trigger countdown, more than 15 idle
  checks or a forced update requests evaluation. The forced flag clears
  once consumed. A scriptable whose position is on-screen can also
  request evaluation if explored. Actors check the four corners of their
  drawing bounds. Other scriptables check their position. A mapless
  scriptable counts as explored (`Scriptable.cpp:208–238`).
- Games without `START_ACTIVE` inhibit actors strictly between the
  controllable and evil cutoffs when unexplored or when their drawing
  bounds do not intersect the viewport. `MC_IGNORE_INHIBIT_AI` and
  `IE_ENABLEOFFSCREENAI` bypass this gate. BG2 enables `START_ACTIVE`
  (`Scriptable.cpp:240–252`, BG2 `gemrb.ini:155`).
- Charm suppresses updates until five idle checks have accumulated, including
  when an event requests evaluation. On a permitted pass, existing triggers
  set the countdown to five, the idle count and `IF_JUSTDIED` clear, and a
  positive countdown decrements before script slots run
  (`Scriptable.cpp:254–274`).

`ExecuteScript` applies the following gates before visiting slots
(`Scriptable.cpp:276–345`):

- Cutscenes suppress scripts unless `CUTSCENE_AREASCRIPTS` permits area or
  proximity scripts. The same feature exempts area scripts from the
  final-dialog `DF_POSTPONE_SCRIPTS` gate.
- A busy sender with `IF_NOINT`, an uninterruptible current or queued action,
  or a current `ActionOverride` action suppresses evaluation. A false
  interruptible flag with no current or queued action signals an invariant
  violation.
- Actor caster hold or summon-disable stats suppress evaluation. An active
  unselectable timer with type bit zero clear suppresses evaluation except
  for a party actor named Edwin.
- Actual dialog participants skip evaluation unless the actor has
  `IE_IGNOREDIALOGPAUSE`. This check applies independently of
  `DF_FREEZE_SCRIPTS`.
- A selectable party actor with a current action, battle song or shaman
  dance clears the boredom timer when it exceeds 100. Disabling party AI
  limits the party actor to its override slot. A hardcoded actor action
  override consumes triggers and returns before the slot loop.

See [event lifetime](../scripting/events.md#evaluation-and-clearing) for the distinction between done and changed. The slot loop carries `Continue` forward, stops on `done` and clears triggers
if a slot reported a change. Actor idle handling follows the loop. Running
scripts can mark themselves dead when replaced or cleared. Their resources
remain alive through the current update and are released after it, while a
replacement keeps its slot (`Scriptable.cpp:120–138,347–369`).

**Port deviation (UE-SCR-1): a slot that throws is caught.** Upstream's slot
loop has no handler (`Scriptable.cpp:348–359`), so a fault ends the process.
In the port a throw from `GameScript.update` is a port defect, and the loop
catches it so the tick goes on to the next slot. The ERROR is logged once per
script instance and message, because the loop runs every tick: a script
failing the same way 600 times logs one line, and a different message logs
again. Pinned by `r2113-round23-pins.test.js` "UE-SCR-1".

The engine takes the viewport, dialog and cutscene state from its game-control
interface. Actor circle, modal, hardcoded override and idle behavior use
injected services pending their direct ports.

## 6. Spawn points and rest interruptions

See [area spawn points](../world/area-spawns.md) for fog-triggered encounters.
For rest, [encounter resolution](../world/rest-encounters.md) advances the area clock and returns hours still unslept. The caller uses the returned duration to determine recovery. The clock delta can differ from the credited sleep time in the classic IWD missing-creature branch.

[Party rest](../world/party-rest.md) owns eligibility, roster indexing, healing, recharge, repeats and dreams. Repeated healing passes suppress ordinary time transitions before replaying the final eight-hour transition. The displayed duration can be eight hours less than the elapsed clock time.

`Game.advanceTime` increments the unsigned tick counter. Crossing an
hour clears the weather-ready bit, refreshes the clock, checks current
area inventory expiry and changes music if the day band changed. A skip
of at least one hour applies Constitution or effect-based regeneration
and recalls familiars in a day/night area. Heal-only mode keeps
regeneration while suppressing the other hour-skip work. The full hour
skip also runs the BG1 automatic door-closing pass. Scripted time changes
shift the party fatigue timers forward and suppress the transition movie
when the area switches tilesets
(`Game.cpp:1429–1513`, `Actor.cpp:3158–3171,8161–8170`,
`Interface.cpp:140–162,3996–4011`).

`Game::AdvanceTime` takes an unsigned 32-bit duration for every branch
(`Game.cpp:1429–1494`). A scripted advance adds that duration to both
party fatigue timers. On the 64-bit oracle, those timers are `tick_t`
(`Actor.h:319–320`, `includes/globals.h:160`). The initial rest estimate
uses unsigned 32-bit arithmetic before being stored in the wider timer.
Later checks divide elapsed `tick_t` values by the four-hour period and
store the difference as a 32-bit fatigue increment. Outside the
`AREA_OVERRIDE` branch, the Constitution comparison reads modified
fatigue as signed before the `fatigmod.2da` luck lookup
(`Actor.cpp:3183–3209`).

Constitution recovery reads the cached `hpconbon` columns through
`GetConstitutionBonus`. The rate is scaled by the default ticks per
second except for the first party member under `AREA_OVERRIDE`, who
uses the TNO column as-is. The live tick takes the unsigned clock modulo
that rate. The full-hour skip divides the unsigned duration by the rate
and passes the quotient to `Heal(int)` (`Actor.cpp:3117–3126,3158–3171`,
`Game.cpp:1464–1474`, `Interface.cpp:140–163,3996–4011`).

The regeneration effect narrows its frequency multiplier to 32 bits
before applying haste or slow. Its next-heal latch keeps the low 32 bits
of the scheduled tick. Percent mode uses the low 32 bits of maximum HP
times the authored percentage before dividing by 100
(`FXOpcodes.cpp:958–967,3478–3535`, `Actor.cpp:11699–11709`).

## 7. Port mapping

| Operation                            | Current owner                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------- |
| Frame accumulator and world update   | [GlobalTimer.js](../../../../packages/engine/src/core/GlobalTimer.js)                        |
| Game script and loaded map iteration | [Game.js](../../../../packages/engine/src/core/Game.js) updateScripts                        |
| Area scripts and movement dispatch   | [Map.js](../../../../packages/engine/src/core/Map.js) updateScripts and doStepForActor       |
| Per-object stagger                   | [Scriptable.js](../../../../packages/engine/src/core/Scriptable/Scriptable.js) tickScripting |

Capture the [random stream](random-draws.md) and game clock separately in headless tests. Equal seeds alone cannot establish equal scripted results across standard libraries.

## 8. Tests

- For a golden trace use two synthetic actors and record the clock samples, random draws, actor positions, script state and queue lengths. Compare identical samples first. When pacing changes, check the [frame gates](clocks.md#two-time-checks-per-frame) before comparing world states.
- pause/freeze: freeze at tick k, advance real frames, assert zero world
  change and `RealTime` advances.
- stagger: two actors with `GlobalID%16` differing evaluate on the expected
  ticks (mock script counts evaluations).
- `STATE_HELPLESS` skips scripts but effects still tick (sleeping actor's
  regeneration still accrues, movement halts).
- eviction: `MAX_MAPS_LOADED+1` maps → eligible non-current map swapped out
  (assert save-hook called exactly once).

## 9. Game familiar slots + item-expiry resolution (round 664, Batch 287)

Pinned by `batch287-game-familiar-expiry.test.js`:

- `GetFamiliar` / `SetFamiliar` (`Game.cpp:1179–1187`) read/write the fixed
  `Familiars[9]` resref array (`Game.h:228`); slots default to empty.
- `ResolveItemExpiry` (`Game.cpp:292–300`) computes the current hour
  (`GameTime / hour_size`, integer division) and calls
  `Inventory.ResolveItemExpiry(hour)` on **every PC then every NPC** inventory,
  converting relative create-item-for-days delays to absolute hours. An empty
  party is a no-op.

## 10. The service lists behind `svc()`

Port addition. GemRB reaches everything through the global `core`. Here each scriptable gets a list of services, and
`svc()` answers it with the defaults of `Scriptable`, `Movable` and `Actor` filled in (`core/ServiceCache.js`).

- The answer is kept for each scriptable and built again when anything in its list changes. A tick asks thousands
  of times, so the check has to be cheap: only the lowest layer compares the list, the other two compare the layer below.
- All actors share the list of `bootEngine`, about 230 entries. It is frozen when the boot is done. A frozen list is
  not compared again, and a later write to it throws.
- What changes while playing (game time, difficulty, the combat counter) is a getter, read where it is used.

Pinned by `r1632-untested-sources.test.js`.
