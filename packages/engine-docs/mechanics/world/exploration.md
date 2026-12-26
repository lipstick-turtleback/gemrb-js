# 2. Party, movement, and exploration

[Executable tests](../../test/world/exploration.test.js) · [Map notes](../../test/world/exploration.notes.test.js) · [Gameplay index](../index.md) · [Movement and pathfinding](movement-and-pathfinding.md) · [Fog of war](fog-of-war.md)

## Party selection, orders, and time

Selection determines who gets a player order. The party roster determines
who belongs to the group even when someone else is selected. In the
browser, click a portrait or actor to select, Shift-click to extend,
and drag-select on the map. Ground clicks issue movement. The
right-click menu exposes context verbs such as talk, attack, loot, and
use a travel region. Party AI is a separate campaign flag. With it
disabled, recruited actors retain their override slot and execute their
queued actions. `core/GUI/GameControl.cpp:2274–2337`,
`core/Scriptable/Scriptable.cpp:337–337`.
[Interaction spec](../interface/interaction.md) ·
[Party AI and control](../../../../docs/engine/archive/decisions/through-round-373.md#2026-11-11--round-102-manual-party-control-and-the-opening-bird)

GameTime runs scripts, movement, projectiles, effects, and combat.
BG2's logical defaults are 15 ticks per second, 90 ticks per
six-second round, and 4,500 ticks per in-game hour. Pause stops world
ticks while real time can continue driving the host. Dialogue can
freeze scripts according to its flags. Day/night tint and developer
time jumps in the browser expose the clock. GemRB also has area
light-map and time-driven behavior. `core/GlobalTimer.cpp:122–170`,
`core/Interface.cpp:896–915`.
[Tick order and clocks](../runtime/tick-loop.md) ·
[Day/night port](../../../../docs/engine/archive/decisions/through-round-373.md#2026-11-12--round-148-daynight-ambient-tint)

The action dock's Select All is `GUICommon.SelectAllOnPress`
(`GUIScripts/GUICommon.js`, bound in `GUIScripts/PortraitWindow.js`), which is
`GemRB.GameSelectPC(0, 1)`. Its Stop button is `ActionStopPressed`
(`GUIScripts/ActionsWindow.py:1231–1234`): one `GemRB.ClearActions` per
selected actor, and `ClearActions` refuses an `IF_NOINT` actor outright
(`plugins/GUIScript/GUIScript.js`, `GUIScript.cpp:10740–10760`).
The pause control is `GemRB.GamePause(2, 0)` from the clock button
(`GUIScripts/Clock.py:10–26`). The port's host seam that clears a pending
world interaction when the protagonist stops lives in `apps/game` (rule 13:
a host-side latch, not engine state) — stopping outside a chest must not open
it on the next tick.
[Actor commands](../interface/interaction.md) · [HUD and action bar](../interface/message-window-and-action-bar.md)

## Movement, sight, and discovery

Movement takes world coordinates through an area searchmap with
16×12-pixel cells. Static walls, dynamic door state, and actor footprints
affect routing. The pathfinder steers to reachable cells. A
`MoveToPoint` request inside the actor's current cell clears the
destination and releases its blocking action on the next pass.
Sight has its own rules, including wall flags and the difference
between script `See` and `Detect` for invisible actors.
`core/Scriptable/Movable.cpp:783,838–843`,
`core/PathFinder.cpp:611,970`, `core/Map.cpp:2314–2322`,
`core/Scriptable/Actor.cpp:11482–11512`.
[Pathfinding and line of sight](movement-and-pathfinding.md) ·
[Script vision and selectors](../scripting/bcs-interpreter.md#10-vision-time-identity-and-queue-housekeeping-rounds-5963-landed)

**Exploring awards no experience, and GemRB keeps no exploration percentage.** The only bookkeeping
is the per-area bitmap (`core/Map.h:295` `ExploredBitmap`), written by `Map::FillExplored`
(`core/Map.cpp:3012–3015`) and `Map::ExploreMapChunk` (`core/Map.cpp:3032–3084`), plus the world-map
visited bit (`core/Game.h:138–145`); `GameScript::Explore`/`UndoExplore`/`ExploreMapChunk`
(`core/GameScript/Actions.cpp:5406–5426`) are fog writes that call `ShareXP` zero times, and neither
`exploration.2da` nor a
`GetXPForLevel`/`GetNextLevelXP` exists anywhere in the oracle (0 hits each, measured 2026-12-19).
XP sources are the nine award sites listed on [progression](../characters/progression.md).

Exploration remembers cells the party has seen. The bit grid, the visibility rays and the
shading rule are [fog of war](fog-of-war.md)'s and are not restated here; what this page fixes is
the grid they share with movement — the 16×12-px navmap of
[movement and pathfinding](movement-and-pathfinding.md#1-coordinates--maps), whose
`SEARCHMAP_TILE_WIDTH/HEIGHT/DIAGONAL` are 16/12/20 (`core/Region.h:88–90`), rendered as
arithmetic by the chapter test below. Fog is **on** by default; the host's `?nofog` URL flag
(`packages/host/src/world-view.js`) is a debug opt-out that ORs the engine's own
`DEBUG_SHOW_FOG_UNEXPLORED|DEBUG_SHOW_FOG_INVISIBLE` bits (`core/Map.h:243–245`, read at
`core/Map.cpp:1159–1160`) into `mapDebugFlags` for one `drawSelf` call and restores them
afterwards — it never skips the renderer.
[Fog and map behavior](../../../../docs/engine/archive/decisions/through-round-373.md#2026-11-11--round-124-terrain-fog-of-war-rendering-fogrenderer-parity)

The chapter test `packages/engine-docs/test/world/exploration.test.js` pins the grid the rest
of this page assumes: `SEARCHMAP_TILE_WIDTH/HEIGHT/DIAGONAL` are 16/12/20, a
world point becomes a cell by C `int` division (`(15,11)` is still cell 0,
`(-1,-13)` is cell `(0,-1)`), `toNavmapOrigin`/`toNavmapCenter` give the
top-left pixel and the path-node centre, and the actor's `SMPos` follows its
`Pos` by those divisors.

## Map notes and the area map

Map notes are **Map** state, not item or creature state: `Map::mapnotes`
(`Map.h:321`) with `GetMapNote`/`GetMapNoteCount` (`Map.h:569–571`). A note is a
position plus a strref or inline text, a colour index and a `readonly` bit
(`MapNote`, `Map.h:147–161`). Both constructors clamp the colour to `0..8`
(`Map.cpp:144–157`), and `GetColor` (`Map.cpp:159–174`) maps those nine indices
through `RGBAColor.h:95–105`: black, gray, violet, green, orange (yellow
upstream), red, blue, blue-dark, green-dark.

The three operations are law:

- `AddMapNote(point, note)` (`Map.cpp:2780–2785`) calls `RemoveMapNote(point)`
  first, then appends the note and copies `point` into `note.Pos`. The removal
  runs whatever the incoming note's own `readonly` bit is, so adding at a point
  that holds an **editable** note replaces it (even when the new note is
  readonly), while adding at a point that holds only a `readonly` note appends a
  second note — the removal skips readonly entries.
- `RemoveMapNote(point)` (`Map.cpp:2787–2795`) removes the **first** note that is
  not readonly and whose `Pos` equals the point exactly, then stops.
- `MapNoteAtPoint(point, radius)` (`Map.cpp:2797–2806`) scans **backwards**, so
  the newest note wins, and tests `Distance(point, Pos) < radius` strictly.

The ARE supplies the notes. The BG2 record is 52 B — point, strref, a location
word, a colour word, then 40 bytes skipped (`AREImporter.cpp:1262–1281`;
`AREFormat.js:820–825`) — and every built-in note is added `readonly=false`
because BG2 lets the player edit them (`AREImporter.cpp:1276–1278`). The game
dispatch matters here: on an `AUTOMAP_INI` game the same table is a 532-byte
record — two point dwords, 500 bytes of text, a readonly dword and five unknown
dwords, all in small-map space (`AREImporter.cpp:1294–1316`) — and
`autonote.ini` entries are added as **readonly** notes after an exact-point
`MapNoteAtPoint(point, 1)` duplicate check (`:1318–1347`). The port reads and writes both
forms (`getAutomapNotes`, `putMapnotes`) and builds the `FLAG1` pins from `RONOTE` and
`USERNOTE` when the game has no `FLAG1` (`:1283–1290`). **Port extension:** PST:EE sets
`AUTOMAP_INI` too, but stores BG2's 52-byte record and no extra header dword; the port tells it
apart by `HAS_EE_EFFECTS`. Its 208 areas hold 241 notes, and those with colour 0 are readonly.

There is **no GAM "seen" table for areas**. The only `visited` field in `Game.h`
is `maze_entry.visited` (`Game.h:145,187`, read at `GAMImporter.cpp:1113`), a maze
cell flag. Per-area explored state is the ARE explored bitmap owned by
[fog of war](fog-of-war.md); the "have I been here" bit the player sees on the
world map is the WMP visited bit ([world map](worldmap.md) §4, whose test pins the
save walk: the save writes that live structure, not a separate table).

[`exploration.notes.test.js`](../../test/world/exploration.notes.test.js)
pins the note law with the real classes: the clamp at both ends, the nine-colour
table as literal RGB, replace-an-editable / keep-a-readonly, first-match removal,
and the backwards radius search.

## Doors, locks, traps, and stealth

- Opening or closing a door changes its blocking footprint, associated
  tile state, and linked interaction region. Unlocking checks applicable
  keys and lock rules. The browser exposes opening, picking, bashing,
  and disarming through world interaction.
  `core/Scriptable/Door.cpp:65–124,231–281,310–315`.
  [Door and secret-door behavior](doors.md)
- In BG2 a pickable lock opens at lockpicking skill ≥ difficulty.
  Difficulty 100 is unpickable. Bashing uses a Strength-derived roll.
  Detection, disarm, and trap firing have separate checks, triggers,
  and feedback. The browser exposes manual detection, including a
  developer control. A full recurring search-mode workflow is pending.
  `core/Scriptable/Highlightable.cpp:134–238,270–316`.
  [Thieving rules and XP](../characters/thieving.md)
- Pickpocketing a creature resolves skill and item eligibility
  separately from shop theft. Stealth is its own modal action upstream
  and checks hiding conditions. The port models invisibility for
  targeting and defense, with the full Hide in Shadows/Move Silently
  workflow still open.
  `core/GameScript/Actions.cpp:4647–4789`,
  `core/Scriptable/Actor.cpp:11019–11029,11099–11168`.

## Local exits and overland routes

**Local exits.** Travel regions carry a destination ARE and entrance
name. The named entrance supplies position and facing, then a ±32-pixel
horizontal nudge from its facing (`core/Map.cpp:326–331`: facing strictly between
`W` and `E` — the north band — moves the exit point 32 px left, facing below `W` or
above `E` moves it 32 px right, and exact `W`/`E` move it not at all); the port's
`resolveEntrance` is pinned by `packages/engine/test/area-transfer.test.js`. A party exit
checks that mobile, living party members are in the area and within
`MAX_TRAVELING_DISTANCE` 400 pixels of the actor at the exit
(`core/Scriptable/Scriptable.h:30`, tested at `core/Game.cpp:1308`). The port stages the destination view and
then moves the same live actors through `AreaMap.moveToNewArea`
(`core/Map.js:1213`) and `Map.addActor` (`:1272`), preserving inventory and
campaign state. The keyed Jail Portal uses scripted slot-specific coordinates
through `LeaveAreaLUA`. `core/Map.cpp:258–397`,
`core/Scriptable/InfoPoint.cpp:62–87`, `core/Game.cpp:1282–1317`,
`core/GameScript/Actions.cpp:3216–3234,3263–3275`.
[Local travel and portal rules](area-placement.md#live-area-transfer-and-return-trips)

**Overland routes.** GemRB refreshes WMP reachability and visibility,
finds routes across walkable nodes, and adds `DistanceScale × 4` per
link. It traces the route in travel order and checks encounter chance
on each link until an encounter occurs. GemRB.js reads WMP nodes, links,
flags and encounter data and can show the map MOS with a destination
picker. The picker calls the host area loader directly. Travel time is
GemRB's own `WorldMap::GetDistance` (`core/WorldMap.js:554–558`, feeding the
`TravelTime` caption at `core/GUI/WorldMapControl.js:448`), visit state is
written as areas are reached (`core/WorldMap.js:561`), and ambush resolution
runs the WMP link's encounter chance/areas in the same control
(`core/GUI/WorldMapControl.js:187–216`). Both shipped installs carry a WMP —
BG2:EE's `WORLDMAP.WMP` has 32 areas and 1,315 links, the classic demo's has
26 and 141 — so the browser test can read either instead of supplying
synthetic map data. `core/WorldMap.cpp:248–315,361–395`,
`plugins/GUIScript/GUIScript.cpp:2849–2919`.
[The WMP records, reveal bits and travel law have their own page](worldmap.md) ·
[WMP reader](../../../formats/src/plugins/WMPImporter/WMPImporter.js) ·
[World-map host integration](../../../../docs/engine/archive/decisions/through-round-373.md#2026-11-11--round-133-overland-world-map-window-on-the-wmp-codec)

## Area encounters and rest

Authored actors load from ARE placements or the campaign roster.
Scripts can create or move creatures and change allegiances. The ARE
also carries autonomous spawn points and a rest-encounter table. Their
records are parsed, and the engine runs both: see
[area spawn points](area-spawns.md) and [rest encounters](rest-encounters.md). `plugins/AREImporter/AREImporter.cpp:522–543,996–1020,1041–1178`.
[Area records](../resources/are-entities.md) ·
[Spawn and interruption spec](../runtime/tick-loop.md#6-spawn-points-and-rest-interruptions) ·
[Inn rest and recovery](../items/commerce.md#rooms-and-rest)
