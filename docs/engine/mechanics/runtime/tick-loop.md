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
| `MAX_MAPS_LOADED`                            | 1                           | `Game.cpp:67`                       | resident count above which the script pass attempts eviction         |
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

Legacy sim notes (rows in gameplay-gap-review.md §P2): StateOverrideTime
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
   (`Game.cpp:1576–1596,1614–1629`).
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

The Rest button closes the focused top window and checks the living
companions' `PDIALOG` pre-rest scripts in reverse party order. The
expansion chooses the dream-script column. Each temporary GameScript
runs once and releases its cache reference. If no script handles Rest,
the button schedules the ordinary rest callback for two frames later.
BG2:EE reports a refusal in the message pane
(`MenuWindow.py:307–333`, `GUIScript.cpp:11536–11574`).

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

After the dialog gate the map clears the owner of an expired time stop.
`TimeStoppedFor` checks for a stored owner, with exceptions for the owner
and actors with `IE_DISABLETIMESTOP`. The duration query clamps the signed
remaining time at zero, and a time stop is active strictly before its end
tick (`Map.cpp:480–483`, `Game.cpp:2137–2152,2431–2440`).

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
(`Map.cpp:1602–1609`). Deferred NPC arrivals complete in that phase
once their destination is current. See [deferred NPC transfers](../world/area-placement.md#deferred-npc-transfers).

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

## 6. Spawn points and rest interruptions

See [area spawn points](../world/area-spawns.md) for fog-triggered encounters.
The current area's `CheckRestInterruptsAndPassTime` returns the hours left
unslept (`Map.cpp:2943–3005`). A disabled, empty or zero-maximum rest
header advances the whole interval. Otherwise one 0–99 roll must be
strictly below the supplied day/night chance.

- **BG2** starts with a budget of at least one, otherwise header difficulty
  multiplied by total living party level. For each hour it picks a rest
  header entry and probes that CRE resource. Missing resources advance the
  clock one hour and retry without rerolling chance. A successful probe
  displays the entry's gold text with sound, then uses the shared creature
  placement path with a 20×20 search radius, the authored walk distance,
  and the shared budget and count. The loop stops at zero budget, the
  maximum, or a failed placement. It returns the remaining hours even if
  the probe succeeded but placement produced no actor.
- **IWD** advances one hour before one probe. A missing CRE returns zero
  after that hour. A successful probe displays the entry's message and
  spawns up to `max(1, maximum + RAND(-2,2))` times, plus one in Heart
  of Fury mode. Each placement uses the ordinary first-spawn rule.
- **Caller** supplies the daytime flag. GemRB's party rest caller chooses
  07:00–20:59 using the script trigger day band
  (`Game.cpp:1849–1859`, `Triggers.cpp:3965–3978`).

The direct area mounts the decoded ARE rest header and resolves the probe
and spawned instances through GameData. An injected presentation callback
receives the encounter strref. The legacy sim still uses its synthetic
rest-spawn path.

`Game.canPartyRest` evaluates DisableRest effects before optional control,
party proximity, enemy and area checks. The area check covers no-save
flags, PST's repurposed flag combinations, area types and familiars in
incompatible areas. Outdoors can allow rest early in games without the
IWD visited-area feature. Nearby enemies must be scheduled, able to
attack, visible as avatars, and above the evil cutoff. The 400-pixel
distance comparison includes the boundary
(`Game.cpp:1533–1539,1743–1846`, `Map.cpp:1659–1682`).

The party rest pass attempts eight hours. An immediate interruption
skips recovery. Partial rest scales a nonzero HP amount by hours slept,
with a minimum of one. Party actors and familiars clear movement and
modal state before healing. Partial rest detoxifies and recharges item
uses without resetting fatigue. Upstream calls RestoreSpellLevel with
type −1, which selects a mask that excludes every book in
FindUnchargedSpell. A full rest resets fatigue and intoxication, updates
fatigue timers, recharges items and the book, and emits PartyRested.
The party pass retains GemRB's original roster indexing with the alive
filter and skips null slots in JS
(`Game.cpp:222–237,1849–1911`, `Actor.cpp:9290–9349`,
`Spellbook.cpp:815–835`, `Inventory.cpp:2070–2091`).

The rest wrapper repeats only when healing is enabled, HP is nonzero,
the first pass requests more healing and the caller allows repeats.
Extra passes skip encounter checks and suppress ordinary clock side
effects. The final time transition is replayed for presentation. The
display-hours counter adds eight for each repeat pass that requests
another pass, retaining GemRB's loop boundary. Healing-spell selection,
the temporary healed-message protection effect, dream processing, and
spellbook charging are still service boundaries or pending ports. A
completed rest fires the game and area triggers and updates the action
bar. The script bindings support RestParty, RestPartyEx, RestUntilHealed,
Rest and RestNoSpells. The actor-only forms remove fatigue without
passing time (`Game.cpp:1920–2010`, `Actions.cpp:5520–5570`).

An inn confirmation charges the quoted room price and passes the
selected row's HP gain from `restheal.2da` to `RestParty`. It enables
the party-distance check, suppresses repeat rests, and selects the inn
dream (`GUIScripts/GUISTORE.py:1935–1944`, `Game.h:100–107`).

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
(`FXOpcodes.cpp:958–967,3478–3535`, `Actor.cpp:11699–11710`).

## 7. Port mapping

| GemRB                 | grb-js target                                                                 |
| --------------------- | ----------------------------------------------------------------------------- |
| `GlobalTimer`         | `packages/sim/src/time.js` — pure accumulator, no rAF                         |
| `Game::UpdateScripts` | `packages/engine/src/core/Game.js`; legacy tick in `packages/sim/src/game.js` |
| `Map::UpdateScripts`  | `packages/engine/src/core/Map.js`; legacy tick in `packages/sim/src/map.js`   |
| `TickScripting`       | `packages/engine/src/core/Scriptable/Scriptable.js`                           |
| `DoStepForActor`      | `packages/sim/src/movable.js`                                                 |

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
