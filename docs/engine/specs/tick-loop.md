# Spec: host loop, ticks, clocks, and script scheduling

Ground truth: `core/Interface.cpp`, `core/GlobalTimer.cpp`, `core/Game.cpp`,
`core/Map.cpp`, `core/Scriptable/Scriptable.cpp` (GemRB master).
Status of every cited line: verified by reading this checkout.

## 1. Constants

| Name                                         | Value                       | Where                               | Meaning                                                              |
| -------------------------------------------- | --------------------------- | ----------------------------------- | -------------------------------------------------------------------- |
| `Time.defaultTicksPerSec`                    | 15                          | `core/Interface.h:101`              | canonical logical tick rate for all time math                        |
| `Time.ticksPerSec`                           | config (`Time.ticksPerSec`) | `core/Interface.h:102`              | how many world ticks per real second the loop runs                   |
| `oneTick`                                    | `1000 / ticksPerSec` ms     | main loop, `core/Interface.cpp:995` | accumulator step                                                     |
| `round_sec / round_size / attack_round_size` | table                       | `TimeStruct`                        | AD&D round = 6 s (90 logical ticks)                                  |
| `hour_size / day_size`                       | table                       | `TimeStruct`                        | 1 day = 24 in-game hours; `GetHour = (time/15) % day_sec / hour_sec` |
| script stagger                               | 16 ticks                    | `Scriptable.cpp:187`                | each actor evaluates scripts every 16th tick                         |
| `TriggerCountdown`                           | 5 ticks                     | `Scriptable.cpp`                    | extra evaluation window after a trigger fires                        |
| `IdleTicks` threshold                        | 15                          | `TickScripting`                     | idle actors force-evaluate after 15 idle ticks                       |
| `MAX_SCRIPTS`                                | 8                           | `Scriptable.h`                      | script slots                                                         |
| `MAX_MAPS_LOADED`                            | table                       | `Game.cpp`                          | area eviction limit                                                  |
| `CombatCounter` set value                    | 150                         | `Game.cpp`                          | ticks of "recent combat" after an attack                             |

## 2. Host loop (per frame)

```
while running:
  handle OS events (quit flag, quit events)
  GameLoop()                       # Interface.cpp:1892 — winmgr input, gui-script events
  if doGameStateUpdate():          # real elapsed >= oneTick, not frozen
      GSUpdate()                   # Interface.cpp:2466
  winmgr->DrawWindows()            # every frame
```

`GlobalTimer` owns the accumulator: it tracks `RealTime` (increments
**always**, including pauses — drives UI/animations), `Paused`, and a
freeze counter. `Freeze()`/`Unfreeze()` are ref-counted and are the
mechanism behind dialogs, cutscenes, menus (`DF_FREEZE_SCRIPTS`).

## 3. One world tick (`GlobalTimer::Update`, GlobalTimer.cpp:122)

Order is load-bearing (effects see projectile results of the previous tick;
movement is folded in via `DoStepForActor` during `Map::UpdateScripts`):

1. `gameWindow->StepScroll()/FadeSteps()` — if a fade or screen shake is
   active, run only `UpdateFog()` + `UpdateProjectiles()` and stop
   (the world "freezes" visually while spells still explode).
2. per loaded map: `map->UpdateFog()` (fog-of-war edge blur).
3. per loaded map: `map->UpdateEffects()` → each actor `RefreshEffects()`.
4. per loaded map: `map->UpdateProjectiles()` → `Projectile::Update()`,
   erase `!IsStillIntact()`.
5. `game->AdvanceTime(1)` — `GameTime++` (seconds), handles day/night
   rollover (`game->IsDayNightChange`), area songs, weather timer.

Then the **script pass** (§4) and the draw pass.

## 3.5 Pass-1 parity recheck findings (round 233, all landed + pinned)

The recursive branch diff of this spine (`tick-spine.test.js` pins each law):

| Law (cite)                                                                                                                                                                                                                                                                           | Was                         | Now                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------- |
| Run+display queues iterate in **descending screen-Y** order — `Map::SortQueues` (Map.cpp:2465–2472, `b->Pos.y < a->Pos.y`)                                                                                                                                                           | insertion order             | sorted (stable — upstream `std::sort` is unstable; equal-Y ties are our deviation, deterministic) |
| **Display-queue actors still get `fxqueue.Cleanup()`** — "clean up effects on dead actors too" (Map.cpp:566–571)                                                                                                                                                                     | skipped                     | cleanup runs                                                                                      |
| Fog/effects/projectiles refresh the **current area only** — `map = game->GetCurrentArea()` (GlobalTimer.cpp:151/169–171); other loaded maps hibernate                                                                                                                                | all maps                    | current map only                                                                                  |
| **Eviction never removes the current map** — `Game::DelMap` MapIndex guard                                                                                                                                                                                                           | oldest-first blind          | oldest **non-current** first                                                                      |
| `die()` sets **`IF_REALLYDIED \| IF_JUSTDIED`** (Actor.cpp:5660) — the dead getter (Scriptable.cpp:199) stays false until the one last script pass spends JUSTDIED (Scriptable.cpp:268); targeting (GA_NO_DEAD, Actor.cpp:6292–6295) already treats JUSTDIED as dead                 | REALLYDIED only             | both flags; `reevaluateTargets` reads REALLYDIED                                                  |
| The **HELPLESS skip clears `IF_JUSTDIED`** (Map.cpp:510) — a stoned/frozen dying actor still finishes dying                                                                                                                                                                          | flag stuck                  | cleared in the skip limb                                                                          |
| **Pending triggers arm `TriggerCountdown = 5`** before `ExecuteScript` (Scriptable.cpp:264–266) — not only on a fired block                                                                                                                                                          | armed on fire               | armed on any pending trigger                                                                      |
| **Charmed throttle**: `STATE_CHARMED && IdleTicks < 5` vetoes needsUpdate (Scriptable.cpp:252–254)                                                                                                                                                                                   | missing                     | ported (state bit 0x2000, ie_stats.h:101)                                                         |
| **SUMMONDISABLE** joins CASTERHOLD in the evaluation pause (Scriptable.cpp:306–307, IE_SUMMONDISABLE 150 ie_stats.h:416)                                                                                                                                                             | CASTERHOLD only             | both stats                                                                                        |
| **ST_TRAVEL regions exempt from TRAP_DEACTIVATED**: `wasActive = !(Flags & TRAP_DEACTIVATED) \|\| Type == ST_TRAVEL` (Map.cpp:595–604; raw ARE type 2 ≡ ST_TRAVEL 3, AREImporter.cpp:2118)                                                                                           | deactivated travel silenced | exempt                                                                                            |
| **Mid-pass area departure**: an actor moved to another area by the area script no longer scripts from this side (Map.cpp:489–491)                                                                                                                                                    | missing                     | `a.map !== this` skip                                                                             |
| **Bookkeeping precedes suppression**: the countdown arm, `IdleTicks = 0`, JUSTDIED burn and countdown decrement run on EVERY evaluated pass, BEFORE ExecuteScript's cutscene/IF_NOINT/CASTERHOLD/SUMMONDISABLE/dialog suppressions return early (Scriptable.cpp:264–272 vs :278–340) | suppressions skipped it     | restructured to the upstream order (held/cutscene actors drain + finish dying)                    |

Still-open spine gaps (rows in gameplay-gap-review.md §P2): StateOverrideTime
decrement+action, DelMap CanFree() protections, the hibernate/Ignore queue
partition, AdvanceTime ≥1h limbs. Verified-clean (read, matched, no change):
`worldTick` order (frozen-dialog gate ≡ GlobalTimer.cpp:168), `updateScripts`
order (game script → drain → PartyAttack=false → maps → CombatCounter 150/−1
→ BanterBlockTime → evict ≡ Game.cpp:1599–1643), `TickScripting` stagger +
forced-conditions seam + `IF_FORCEUPDATE`, cutscene/override/NOINT suppression,
banter-before-area-comment + CheckBored (GlobalTimer.cpp:178–181 ≡
banter.js banterTick). Audio-only limbs kept unported with cites:
`combatEnded`→ShouldChangeSong (Game.cpp:1616–1629), ChangeSong/ChangeMap in
AdvanceTime, `SetTimedEvent` death-delay (GUIScript-only caller), EveryoneDead
DeathWindow (GUI), `CheckPartyBanter`'s RealTime gate reads our worldTick
counter (banter.js cites it).

## 4. Script pass (`Game::UpdateScripts`, Game.cpp:1599)

```
UpdateScripts():
  scripts[SCR_GLOBAL].update()          # game script
  drain completed async pathfinding     # GemRB deviation (original: sync A*)
  for map in maps:
      map->UpdateScripts()
  if CombatCounter: CombatCounter--
  evict least-recently-used maps beyond MAX_MAPS_LOADED  # save+drop
```

`Map::UpdateScripts` (Map.cpp:424) per map:

```
queue[RunScripts/Display/Ignore] ← actors partitioned by on-screen &
    explored status (display-only actors still animate, never script)
if area script active: area->Update()         # scripts can add actors,
                                              # so re-snapshot actors list
for actor in queue[RunScripts]:
    actor.fxqueue.Cleanup()                   # expire effects first
    if actor has STATE_HELPLESS: continue     # frozen/stoned/pacified:
                                              # no scripts this tick
    actor.Update()                            # → TickScripting → slots
    actor.UpdateActorState()                  # state-dependent bookkeeping
    repath check (if path blocked/actor moved): WalkTo(pathEnd)
    DoStepForActor(actor, game->Ticks)        # Map.cpp:678 — movement
for actor in queue[Display]: actor.Update()   # animation only (not scripts)
for door in doors: door.Update()
for container in containers: container.Update()
for ip in infoPoints: ip.Update()
UpdateSpawns()                                # Map.cpp:2915, §6
```

## 5. Scriptable update and scheduling

`Scriptable::Update` increments both tick counters, reduces the aura cooldown,
and updates the unselectable timer. On expiry, an actor refreshes its circle
and a party member is selected quietly with a portrait refresh event.
Scripting runs before action processing. The cast-interruption flag resets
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

The slot loop carries `Continue` forward, stops on `done` and clears triggers
if a slot reported a change. Actor idle handling follows the loop. Running
scripts can mark themselves dead when replaced or cleared. Their resources
remain alive through the current update and are released after it, while a
replacement keeps its slot (`Scriptable.cpp:120–138,347–369`).

The engine takes the viewport, dialog and cutscene state from its game-control
interface. Actor circle, modal, hardcoded override and idle behavior use
injected services pending their direct ports.

## 6. Spawn points & rest interrupts

`Map::UpdateSpawns` (Map.cpp:2915): reactivates `SPF_WAIT` spawn points only
when the area has no live spawns, party can't see the point, and no PC within
`SPAWN_RANGE*2`. Rest: `CheckRestInterruptsAndPassTime` (Map.cpp ~2944)
rolls the area's day/night rest-header chance, spawns CREs under a difficulty
budget `partyLevel * RestHeader.Difficulty`, and advances `GameTime` by the
hours slept (10-minute steps, healing on top — ported in the rest work).

### CheckRestInterruptsAndPassTime law (dug round 285 — ported round 286)

`Map::CheckRestInterruptsAndPassTime(pos, hours, day)` (Map.cpp:2943–3005), called
by `Game::RestPartyInternal` (Game.cpp:1849, :1859) per rest hour-block:

1. No rest header (`!RestHeader.CreatureNum || !Enabled || !Maximum`) →
   `AdvanceTime(hours * hour_size)`, return 0 (no interrupt).
2. `chance = day ? RestHeader.DayChance : RestHeader.NightChance`;
   `interrupt = RAND(0,99) < chance`. Not interrupted → `AdvanceTime(hours *
   hour_size)`, return 0.
3. BG2 branch (the `IWD_REST_SPAWNS` branch :2962 is dead on BG2):
   `spawnamount = GetTotalPartyLevel(true) * RestHeader.Difficulty` (min 1).
   For each hour `i` in `0..hours`: pick `idx = RAND(0, CreatureNum-1)`, load
   `RestHeader.CreResRef[idx]` (missing → AdvanceTime(1h), continue); display
   `RestHeader.Strref[idx]`; spawn while `spawnamount > 0 && spawncount <
   RestHeader.Maximum` via `SpawnCreature(pos, CreResRef[idx], Size(20,20),
   RandomWalkDistance, &spawnamount, &spawncount)`; **return `hours - i`** (the
   hours NOT slept — the rest is interrupted). Return 0 if the loop completes.

`Game::RestParty` (Game.cpp:1920) loops `RestPartyInternal` until it returns 0
(interrupted) or the hours are consumed; `RestPartyInternal` heals on top. The
RestHeader fields (CreatureNum/Enabled/Maximum/DayChance/NightChance/CreResRef[]/
Strref[]/Difficulty/RandomWalkDistance) come from the ARE rest header.

**Port (round 286):** `AreaMap.checkRestInterruptsAndPassTime(pos, hours, day,
game)` (map.js) ports the law; `Game.restParty(hours=8)` runs it (the interrupt
shortens the sleep) and `Game.getTotalPartyLevel()` sums the party levels. The ARE
restHeader (already parsed, are.js:673) is mounted on the map at area boot.
`spawnRestCreature` is the SpawnCreature seam: the host/test may override via
`map.onSpawnRestCreature`; the default mounts a synthetic hostile creature (the
spawnAmbush pattern, cost 1). Deviations: the actual CRE load from
restHeader.creatureRefs (gamedata->GetCreature + AddActor) and SpawnGroups
(spawns.2da) are follow-ups; the sim heals the full amount up front (the upstream
heals per slept hour); the IWD_REST_SPAWNS branch is dead on BG2. 8 pins in
rest-spawn.test.js.

## 7. Port mapping

| GemRB                 | grb-js target                                         |
| --------------------- | ----------------------------------------------------- |
| `GlobalTimer`         | `packages/sim/src/time.js` — pure accumulator, no rAF |
| `Game::UpdateScripts` | `packages/sim/src/game.js` `#updateScripts()`         |
| `Map::UpdateScripts`  | `packages/sim/src/map.js`                             |
| `TickScripting`       | `packages/engine/src/core/Scriptable/Scriptable.js`   |
| `DoStepForActor`      | `packages/sim/src/movable.js`                         |

The sim package must run headless: `advanceTicks(n)` with an injected RNG
(see plan) and **zero renderer/audio calls in the tick path** — rendering
reads state, never mutates it (the one exception GemRB has, the viewport
fade, stays host-side in JS).

## 8. Tests

- golden tick trace: fixture area + 2 synthetic CREs, run N ticks with
  seeded RNG, snapshot `{tick, [actor: pos, scriptPC?, queueLen]}`;
  rerun with different wall-clock pacing must produce identical trace.
- pause/freeze: freeze at tick k, advance real frames, assert zero world
  change and `RealTime` advances.
- stagger: two actors with `GlobalID%16` differing evaluate on the expected
  ticks (mock script counts evaluations).
- `STATE_HELPLESS` skips scripts but effects still tick (sleeping actor's
  regeneration still accrues, movement halts).
- eviction: `MAX_MAPS_LOADED+1` maps → LRU swapped out (assert save-hook
  called exactly once).
