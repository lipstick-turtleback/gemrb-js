# Area activation, script eligibility and map release

[Executable tests](../../test/world/area-activation.test.js) · [Roster census](../../test/world/area-activation.roster.test.js) · [Placement](area-placement.md) · [Script events](../scripting/events.md) · [Cutscenes](../scripting/cutscenes.md) · [Specification](../index.md)

Keep three decisions separate. Is a map resident? Does it receive an update? Which actors can run scripts during that update? A resident map may be idle, and an actor outside the viewport may still act. The rules below follow GemRB under `gemrb/core`. The identifiers and trigger descriptions in IESDP help decode calls. The NearInfinity and WeiDU readers do not establish this runtime order.

## 1. Load a map and select the view

Fresh starts use `Game::InitActorPos` and start tables (Game.cpp:396–511). Restores use saved actor state. For travel through a named entrance, resolve the destination and offsets using [area placement](area-placement.md).

1. Look up the area by resource name. A cache hit returns its index immediately. Do not initialize actors again.
2. On a miss optionally start the loading screen, extract the saved ARE if applicable, open the ARE stream and importer, then request the map for the current day/night phase. Extraction failure, missing importer or failed parse each set load progress to 100 and return `GEM_ERROR` before registration.
3. Register the map. For each party record whose area matches, call `AddActor(pc, false)`. Place matching persistent NPCs, then call `InitActors`. Thus an area creation script can resolve actors supplied by the GAM as well as local ARE actors.
4. With `SPAWN_INI`, update fog before loading INI spawns so visibility filters see the initial population. Set audio reverb from the area, complete progress and return the index (Game.cpp:668–686,831–907).

The view changes when forced or when a supplied PC belongs to another area. Disable input and drawing across the nested load loop, clear mouse state, end dialogue and clear the hovered actor. Request the PC's area as current. Without a PC request the current area and restore the previous `LastMasterArea` afterward. Request centering only outside cutscene mode, re-enable the control and focus its window if present (GUI/GameControl.cpp:2759–2797). Party insertion belongs to loading. The view switch can reuse a populated map.

### The loading screen window

`Game::LoadMap` runs `StartLoadScreen` then `SetLoadScreen` (Game.cpp:859–862), and `Interface::LoadProgress` drives the `LOAD_PROG` bar to 100, where the bar's `EndReached` closes the window (Interface.cpp:3118–3135). The window itself comes from a CHU pack named `guils` (LoadScreen.py), which only the classic games ship; the control ids differ per game and are profile data (`loadScreenControls`).

Neither EE game ships such a pack. BG2:EE's vendored window asked for BAM `COADBAR`, which that game does not have (`COADBAR_` is one 70 × 61 frame), so its loading screen drew no bar and logged a missing factory; the port authors BG2:EE's window from its own `GPROGBAR` backdrop and `GTRBPBAR` filling bar (`data/unhardcoded/bg2ee-load.js`, `packages/engine/test/bg2ee-load-screen.test.js`).

IWD:EE ships no such pack — its key carries `GUILOAD.CHU` (the save/load list) but no `GUILS.CHU`, and the EE engine paints its loading screen from the `LOADBAR`/`LOADCNTR`/`LOADHINT` art in `.menu` code, which a CHU engine cannot call. Upstream has nothing for it either (`unhardcoded/iwdee/` holds only `gametime.2da`), so `LoadScreen.py` finds no pack at all. **Port addition (rules 11, 25):** the port authors the window (`unhardcoded/iwdee.js` → `guils.chu`) from art IWD:EE does ship — a black 1024×768 field, the game's own `GTRBPBAR` filling bar as control 0, the hint label as control 1, and an empty `GUICTRL` slot as control 4 that `staticLoadArt` leaves alone. IWD:EE has no `GTRBPCAP` end cap (BG1:EE does), so `Progressbar::DrawSelf` draws the fill and warns once per control (Progressbar.cpp:49 dereferences the cap; upstream would crash). Pinned by `packages/engine/test/iwdee-load-screen.test.js`.

## 2. Run one map update

At entry mark a new traversability cache frame, scan for **any nonzero InParty**, generate actor queues and sort them. Determine the area pass from this snapshot (Map.cpp:424–476).

| Party present | Master area | Population         | Area pass                                           |
| ------------- | ----------- | ------------------ | --------------------------------------------------- |
| Yes           | Either      | At least one PC    | Full scriptable update, including action processing |
| No            | Yes         | At least one actor | Process queued area actions only, then continue     |
| No            | Yes         | Empty              | Return                                              |
| No            | No          | Any                | Return                                              |

Read `DF_FREEZE_SCRIPTS` **after** the area pass. If set, return immediately. A text screen opened by the area can thus prevent an actor from starting a cutscene on this update. [Dialogue](../scripting/dialog.md) starts with `DF_IN_DIALOG` and ORs in freeze when `(dlg.Flags & 7) == 0` (DialogHandler.cpp:114–126,172). For example flags 8 request freeze and flags 9 do not. Check the actual control flags because other operations may already have set them. Cutscene mode separately filters script slot evaluation (Scriptable/Scriptable.cpp:281–289). Existing orders can still drain on an eligible owner. The port reads the control as `core->GetGameControl()` does at every Map.cpp site: the map's seam, then the game's, then the control `StartGameControl` stored (Interface.cpp:701–710). The fog fill (Map.cpp:3082) checks `Interface::InCutSceneMode` (Interface.cpp:2457–2468). An unset seam therefore no longer drops these gates (UE-WR-3, r2181). Pathing without a game still resolves immediately, because every `Game` builds its own scheduler (Game.js).

If execution continues, follow Map.cpp:477–628 in order.

1. Clear the Time Stop owner if the stop has expired. Snapshot game ticks for synchronized movement. Walk the sorted RunScripts queue in reverse. Skip actors that changed maps and actors affected by [Time Stop](../magic/time-stop.md) before cleaning up effects.
2. Clean up the actor's effects. If both state override fields are zero, a helpless actor clears `IF_JUSTDIED` and skips the remainder, except race 190 under `RULES_3ED`. Sleep alone does not trigger this branch.
3. Call `Update`, `UpdateActorState`, then `SetSpeed(false)`. A random backoff consumes the movement branch. Repath when it expires with positive speed. Otherwise run the [movement step](movement-and-pathfinding.md). Map.cpp:531–541 makes no extra path request for a nearby actor. Waiting in a cutscene no longer grants NPCBump (REF096-2). Explicit effects still enable bumping under the usual target rules (`Actor.cpp:6348–6358`). [Test](../../../engine/test/map-update.test.js)
4. Clean up effects on the Display queue in reverse. Update doors, then containers, then map information points in index order. Process portal drawing before the deactivation check. Skip deactivated points except travel. Ordinary triggers update directly.
5. For proximity and travel iterate the RunScripts queue again in reverse. Proximity entry records the one-based point index on the actor and requests the point's enter sound. Travel skips actors blocked by `CannotPassEntrance`, rejects dialogue travel with a message, then calls `UseExit` on entry. Play the requested sound at the trap launch point and update the point once after the loop.
6. Call [UpdateSpawns](area-spawns.md), then regenerate and sort the queues. This second queue generation matters for dormant actor counters. There is no second party-presence check at this call site.

## 3. Stagger — why scripts don't all run on the same tick

Apply [script scheduling](../runtime/tick-loop.md) after queue selection. At `TickScripting` entry, require `Ticks % 16 == globalID % 16` unless this is an area with `Ticks <= 1`. An actor with ID 35 passes the phase test at local ticks 3 and 19. A really dead owner without the just-died bit returns before incrementing ScriptTicks. The remaining update conditions and [action queue](../scripting/action-queue.md) determine what executes (Scriptable/Scriptable.cpp:187–223). Passing the phase test alone never promises a response.

## 4. Assign actor priority

Evaluate rows top down using the schedule at game time (Map.cpp:2388–2426). Visibility here comes from the map's [visibility state](fog-of-war.md).

| State                                                  | Result                                    |
| ------------------------------------------------------ | ----------------------------------------- |
| Active, twitch stance and idle                         | Display                                   |
| Other active                                           | RunScripts if scheduled, otherwise Ignore |
| Inactive, twitch or die stance                         | Display                                   |
| Other inactive, scheduled and either visible or forced | Activate and RunScripts                   |
| Remaining actors                                       | Ignore                                    |

For active actors, visible avatars without avatar removal participate in hostile autopause checks. Newly activated actors meeting the same visibility and avatar conditions also signal ActorSpottedByPlayer. A forced wake in fog skips that signal.

`ForceScriptCheck` is short-circuited for unscheduled or visible actors. When called, initialize a zero lastScriptCheck to the actor's Ticks, increment lastScriptCheck and test whether its difference from Ticks is at least three. On success reset to Ticks and return true (Scriptable/Actor.cpp:8430–8440). At a fixed Ticks of 20 and a zero counter, calls yield 21, 22 and then a reset to 20 with success. Counting wall-clock frames instead would give a different wake time.

## 5. Resolve LeaderOf and GroupOf

Both [selectors](../scripting/object-selectors.md) take the first actor target or fall back to an actor sender. Clear the previous target list. Without a subject return the empty list.

- `LeaderOf` looks up the subject's LastFollowed global ID in its own current map and adds the result with the supplied targeting flags. A missing ID leaves the result empty. Follow, RunFollow, ProtectObject and FollowObjectFormation can populate this field (GameScript/Actions.cpp:7184,7206,7243,7277).
- `GroupOf` reads the subject's IE_SPECIFIC, scans the **sender's** map in reverse actor order and offers matching actors to the filtered list with distance zero.

See GameScript/Objects.cpp:265–284,408–421 and IESDP `files/ids/bg2/object.htm:13` for selector 2. In a greeting guarded by `See(LeaderOf(Myself))`, sharing a party or group cannot supply a missing LastFollowed. A valid follow relationship can satisfy the selector, leaving the sight check to decide.

## 6. Evaluate See, Detect, LOS and Range

GemRB GameScript/Triggers.cpp:2387–2414 dispatches to GameScript/GSUtils.cpp:563–650. Compare IESDP `scripting/triggers/bg2triggers.htm:78,90,372`. Preserve the side effects even when a later condition fails.

| Trigger | Extra flags | With RULES_3ED | After sight succeeds |
| ------- | ----------: | -------------: | -------------------- |
| See     |           4 |              0 | Return success       |
| Detect  |           2 |              2 | Return success       |
| LOS     |           5 |              3 | Also evaluate Range  |

Always exclude unscheduled actors. Add GA_NO_DEAD when integer argument zero is zero, GA_DETECT for mask 2 and GA_NO_HIDDEN for mask 4. Resolve the object with these flags. Fail for a missing object, an actor failing ValidTarget, a null target area or different areas.

For an actor sender use GetVisualRange. The shared helper can halve this by integer division when requested. A nonactor uses VOODOO_VISUAL_RANGE. Compare Distance from sender position to target against the directional limit below, where θ comes from AngleFromPoints(target.Pos, sender.Pos) (Core.cpp:175–181,201–204).

```text
limit = feet / sqrt((sin(θ) / 12)^2 + (cos(θ) / 16)^2)
inRange = Distance(sender.Pos, target) <= limit
```

Ten feet gives 160 pixels along the horizontal axis and 120 vertically. A nonactor outside RULES_3ED succeeds at this point. Otherwise require map line of sight from target.SMPos to sender.SMPos. Success writes LastTrigger. Unless mask 1 is set, a distinct actor target also supplies LastSeen and LastMarked when the sender is an actor or RULES_3ED applies. This includes Detect in GemRB. The upstream comment questions retail parity for that write.

**Range** resolves its own target and rejects missing or different-area targets. An actor sender immediately records LastMarked and uses its SMPos. A proximity, travel or ordinary trigger uses the use point when present, otherwise Pos. A door uses its closest approach and other senders use Pos. Convert world points to search-map coordinates, including the target's Pos. Compare squared separation with `(int0 + 1)²` using DiffCore mode int1, defaulting to less than or equal. On success record the range trigger and target ID (GameScript/Triggers.cpp:1545–1591, GameScript/GSUtils.cpp:1924–1952).

For range 4, offsets (3,4) pass at 25 and (4,4) fail at 32. Both update an actor sender's LastMarked. Consequently LOS can return false with LastTrigger already written by sight and LastMarked written by Range.

For links into and out of an ambush, see [world map travel](worldmap.md).

**The ambush entry's icon sequence is an `ieDword` sentinel (WMT-1, r2103).** `SetEncounterArea`
writes `ae.IconSeq = -1` into an `ieDword` field (`WorldMap.cpp:427`, `WorldMap.h:79`), so the stored
pattern is `0xFFFFFFFF` — exactly what `GetMapIcon` compares against (`IconSeq == (ieDword) -1`, `:44`).
The port stored the JS number `-1`, which slipped past that guard, reached
`AnimationFactory.getCycleSize(-1)` (no `index_t` narrowing) and threw on `cycles[-1]`: after the first
random encounter **every** world-map draw and hover threw, `OnMouseOver` never set `Area`, and the click
path that clears the ambush was unreachable — map travel was dead for the session. Store the pattern
(`0xffffffff`), as rule 26's storage law says for every `ieDword`. The other two world-map gaps are
wiring, both latent (no shipped install carries the tables): the control's `gamedata` for PST area
aliases (`WorldMapControl.cpp:35`, WMT-2) and `getGlobal` for the `WORLDE.2DA` reveal rows
(`WorldMap.cpp:517–537`, WMT-3) — both now supplied by the engine's own bag.

## 7. Check whether a map can be released

Map.cpp:2600–2630 scans all actors. Any one of the following vetoes release.

- Modified EA at or below EA_FAMILIAR or a positive InParty field (Scriptable/Actor.cpp:11427–11431).
- IF_USEEXIT.
- A current action flagged AF_CHASE whose CurrentActionTarget resolves locally to a party member.
- Actor identity equal to the current cutscene runner.
- MC_LIMBO_CREATURE in IE_MC_FLAGS.

Otherwise CanFree succeeds. This grants permission to unload without ordering an immediate eviction. With two maps each containing a neutral nonparty actor and no other vetoes, switching the runner between them switches which map is retained. Using allegiance zero accidentally pins both through the first condition.

## Persistent NPCs at campaign boot

The demo's resource index supplies `BALDUR.GAM` as `GAMEV2.0`. It has
22 nonparty roster entries of 0x160 bytes each
(`GAMImporter.cpp:32–35/191–196`; re-measured on the demo and pinned by
[`area-activation.roster.test.js`](../../test/world/area-activation.roster.test.js)). Three
belong to AR0602.

| CRE       | Script name | Position     |
| --------- | ----------- | ------------ |
| `JAHEIR7` | `jaheira`   | (3898, 2676) |
| `MINSC7`  | `Minsc`     | (4029, 2759) |
| `IMOEN10` | `Imoen`     | (3198, 2837) |

These entries reference separate CRE resources. The importer reads
the record's CRE location, resref, facing, area and position
(`GAMImporter.cpp:336–348`). An embedded CRE offset chooses a slice of
the GAM. A zero offset chooses the external resource
(`GAMImporter.cpp:459–485`). The record supplies position, facing and
talk count (`GAMImporter.cpp:489–496`). `Game::PlacePersistents`
attaches matching NPCs to the loaded map (`Game.cpp:831–845`).

Normal browser campaign startup loads that roster and attaches entries
for the current area after its ARE actors. Travel uses the same roster
for newly visited areas, and the browser's area cache preserves live
instances on return. Explicit area previews use ARE placements alone.
The parser covers BG2 V2.0 and V2.1 nonparty placements, including
embedded CREs. `ReadPoint` supplies signed coordinates
(`DataStream.cpp:76–82`). The starter levels use the authored roster
CREs. GemRB's `NPCLEVEL.2da` replacement only upgrades eligible NPCs
when the average party level exceeds their level (`Game.cpp:910–957`).
That replacement is covered, and native classic/EE save loading restores the
GAM rosters, globals, journal, familiars, saved locations and active area.
`NPCAreaViewed` uses the matching party record first, then the importer's
`STARTARE` fallback (`GAMImporter.cpp:158–182`). PST-only KAPUTZ restoration
remains a separate non-BG2 item.

### Scripted creatures

`CreateCreature` loads the requested CRE, attaches the actor to the
sender's area and uses its absolute point and `int0` facing
(`Actions.cpp:757–760`, `GSUtils.cpp:858–927`). The point `(-1,-1)`
means the sender's position for actor and area senders. For the demo opening, follow the authored NEWGAME response through the
[cutscene runner](../scripting/cutscenes.md). The [BG2:EE fixture](../../test/scripting/cutscenes.bg2ee.test.js)
checks the separate Enhanced Edition resources.

### A creature record without a creature

"Lounge Guard 1" of `OH8100` is marked as stored in the area, with a size of 0. It is the only such
record in the 423 areas of BG2:EE. Upstream reads the empty block and drops the guard
(`plugins/AREImporter/AREImporter.cpp:1092–1102`). Port deviation (owner directive, ARE-CRESIZE-1):
a size of 0 means the named creature file, like the other four guards.

### Active engine region mounting

The active ARE importer now adds decoded info points to the engine `TileMap`
before applying door state (`AREImporter.cpp:606–690`, `Door.cpp:91–98`). The
boot cache prefetches their BCS files and statically named creature/cutscene
dependencies. `Map::UpdateScripts` checks proximity entries and ticks the
region scripts (`Map.cpp:564–623`); the temporary host routes clicked trigger
regions through the `GameControl::HandleActiveRegion` click/last-marked/script
path (`GameControl.cpp:2101–2168`). The real AR0602 tests exercise `POOL1` on
click, `ELROOM03` on entry, and the `Door0601`/`Tran0601` link. Travel regions
are mounted and the browser now loads destinations and switches the view
(§ "Area travel" below); failed destination lookup is reported once per
destination.

`Map::ClearTrap` clears the actor's trap latch when the indexed region or its
polygon is absent, or when the actor leaves that polygon (`Map.cpp:3380–3390`).
For a bbox-only region this means the latch clears on the next update; this is
GemRB's behavior, even though the entry test accepts the bounding box.

## Area travel — the click gate, the game-loop switch, and the async seam

The first region (demo: AR0602 ↔ AR0601) travels through authored ST_TRAVEL
regions. The law, now ported end to end:

1. **Click gate — `UseExit`.** A travel region does **not** fire just because an
   actor stands in it. `Map::UpdateScripts` only calls `Map::UseExit` when
   `!actor->CannotPassEntrance(exitID)` (`Map.cpp:595–613`), which requires
   `lastExit == exitID && IF_USEEXIT` (`Actor.cpp:10897–10912`). Those are set by
   `Actor::UseExit(exitID)` (`Actor.cpp:10914–10933`), which the GUI calls when
   the player **clicks** the exit: `GameControl::PerformSelectedAction` runs
   `selected[i]->UseExit(exitID)` for each selected actor, then commands movement
   to the click point (`GameControl.cpp:2411–2425`, `CommandSelectedMovement`
   :2435+ uses `CreateMovement`, which preserves `IF_USEEXIT`). Only
   `Actor::MovementCommand` clears it (`UseExit(0)`, `Actor.cpp:11621`). The port does
   the same in its `GameControl.performSelectedAction`; the host takes no part in it.
2. **`Map::UseExit` → `MoveToNewArea`.** `InfoPoint::CheckTravel` picks the travel
   mode (`InfoPoint.cpp`; `TRAVEL_PARTY` → `CT_WHOLE` when the party is near,
   else `CT_GO_CLOSER`). `Map::MoveToNewArea` (`Map.cpp:258–354`) resolves the
   destination map, computes the entrance landing (`resolveEntrance`, the
   horizontal facing offset `Map.cpp:323–326`), and queues
   `LeaveArea("<area>",[x.y],face)` on each eligible party member. The action
   runs `MoveBetweenAreasCore` (`GSUtils.cpp:1408–1447`): remove from source,
   `AddActor` to destination, mark the worldmap entry visited, set position /
   stance / orientation, and flag `ScreenFlags::CenterOnActor`.
3. **Game-loop switch — `ChangeMap`.** `Interface::GameLoop` calls
   `gc->ChangeMap(GetFirstSelectedPC(true), false)` **before** `UpdateScripts`
   whenever something is selected (`Interface.cpp:1908–1911`).
   `GameControl::ChangeMap` (`GameControl.cpp:2759–2797`) sees
   `pc->AreaName != game->CurrentArea`, ends any dialog, calls
   `Game::GetMap(pc->AreaName, true)` (which enters the map and places
   persistents), sets `CenterOnActor` unless a cutscene owns the viewport, then
   `MoveViewportTo(pc->Pos)`. `GetFirstSelectedPC` (`Interface.cpp:3571–3592`)
   returns the selected PC with the lowest `InParty` slot, falling back to
   `FindPC(1)` when forced. The port keeps all three pieces: `Interface::GameLoop`
   is `gameLoop` in `core/Interface.js` (`:2226–2236`), the control is the real
   `core/GUI/GameControl.js` `changeMap` (`:600–638`), and the boot loop passes
   that live control (`boot.js:7982`), so `changeMap` still runs before
   `game.updateScripts()` in the same order.
4. **Async seam (documented deviation).** GemRB's `GetMap` loads the destination
   synchronously. The browser cache may not hold it yet, so both
   `Map::MoveToNewArea` and `gameControl.changeMap` emit a `travel-unavailable`
   debug event **once per destination** and retry on the next tick. The host
   prefetches on that event (`composeAreaView` floor + searchmap +
   `cache.prefetchArea`), then the engine's retry succeeds and the host swaps its
   projected view (floor, interactives, door art, piles, sprites, camera) when
   `game.currentArea` changes. A failed load keeps the source intact
   (`GSUtils.cpp:1416`), so the party never falls out of the world.

   The world-map picker calls CreateMovement once
   (`GUIMACommon.py:34`, `GUIScript.cpp:2774–2790`). When the destination is
   missing, that call awaits the host's shared area preparation and resumes
   `Map::MoveToNewArea` on the same game and source map (`Map.cpp:258–282`).
   Explicit area preparation retries a cached missing ARE read once the
   platform makes the file available (`ResourceManager.cpp:166`).
   Journey time and feedback follow successful movement dispatch
   (`GUIMACommon.py:37–57`). The port reports failure if the platform
   preparation throws or no eligible actor remains in the source roster.
   An empty roster also leaves the world-map origin and autosave alone.
   The active map can still be the source until the next `ChangeMap` even
   after the actors have left it.

   `LeaveArea`, its LUA variants, `MoveBetweenAreas` and `MoveGlobal` use the
   script dispatcher's retry for direct transfers. This covers persistent
   actors and area-local actors whose `MoveToArea` effect could not be created.
   When the browser starts preparing an uncached destination, the dispatcher
   retains the current action and its followers. Once preparation finishes,
   the action attempts the move. A failed load releases the action and emits
   `script-travel-failed` while keeping the actor on the source map. Successful cross-area
   transfers emit `actor-area-changed`. The host suspends subsequent simulation
   ticks and clock time during map or view preparation; work already inside the
   current map update may still finish before the suspension takes effect.
   Nonpersistent actors keep GemRB's `MoveToArea` effect path when the opcode
   can be created. This path leaves destination loading until the normal area
   loader needs it. Departure visuals play on the source map once the action
   runs, and loading art and entry operands are written at the same point.

   `MoveGlobalsTo` moves matching party members first, in reverse roster order,
   then relocates matching NPCs (`Actions.cpp:698–730`). The first party move
   loads the destination synchronously upstream. The asynchronous seam waits
   before either roster changes when that load is pending; an NPC-only batch
   does not request a load, matching upstream's `FindMap` check.

   `RestorePartyLocation` and `ExitPocketPlane` visit PCs in roster order,
   reusing the last saved location for later joiners; only the former clears
   its saved locations. `ExitPocketPlane` then moves familiars to player one's
   location (`Actions.cpp:663–695,1538–1558`). `TeleportParty` moves PCs and
   then loaded familiars to its destination (`Actions.cpp:646–651`,
   `Game.cpp:2674–2688`). The resource seam prepares each required destination
   before running the batch, including a familiar-only teleport, so a pending
   load cannot split the party or erase locations ahead of the retry.

Pinned headlessly on the demo disc (`boot-scripts.test.js` "first-region
travel"): AR0602 → AR0601 lands at the authored `Exit0602` entrance, the cache
miss is reported once, `ChangeMap` enters the destination and centers, same-area
`ChangeMap` is a no-op, and the return trip lands at AR0602's `Exit0601`.
`first-selected-pc.test.js` pins the slot/fallback law. Scratch browser probes
run during those rounds (throwaway scripts under `grb-tmp`, not kept in the
tree) revalidated the live EE view swap both ways, area-local NPC deferral/resume, and `MoveGlobalsTo`, `ExitPocketPlane`
and `RestorePartyLocations`, including forced uncached return trips. The focused
travel/escape tests cover those paths. `TeleportParty` remains headless-only because the shipped `action.ids` does not
define the symbol (452 symbols in BG2:EE, BG:EE and IWD:EE alike; measured
2026-12-14), so no script can name it and only the headless tests reach the
handler at `ActionLinks.js:3275–3285`. The forced AR0603 probe completed
preparation, map load, party transfer and selection, but headless Chromium then
stopped delivering animation frames while every host suspension gate was clear
and the engine was unpaused. A manually delivered frame completed the host
swap, identifying an rAF-delivery artifact rather than a travel failure. Forced
AR0604 preparation remains a separate unresolved diagnostic.
