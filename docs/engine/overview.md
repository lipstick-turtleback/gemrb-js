# How the Infinity Engine works

A behavioral description of the engine, reverse-anchored to the GemRB source
(checked out read-only at `_blobs_/gemrb-master`, treated here by paths
relative to its `gemrb/` directory, e.g. `core/Interface.cpp:995`).
It is the reference document for our port: every subsystem described here
has a concrete spec in [`specs/`](./specs/) and a place in the
[full-port roadmap](./full-port-roadmap.md).

Where GemRB knowingly deviates from the original BG2 engine (Pathfinder
threading, Python GUI, …) the deviation is called out, because **our target
is original-BG2 behavior, not GemRB behavior**.

---

## 1. The 30-second model

The engine is a **fixed-tick world simulation behind a free-rate renderer**.

```
┌─────────────────────────────────────────────────────────────────┐
│ Interface::Main loop (every display frame, ~as fast as we draw)  │
│   doGameEvents → GameLoop → doGameStateUpdate → winmgr->Draw     │
└───────────────┬─────────────────────────────────────────────────┘
                │ when >= oneTick ms accumulated (oneTick = 1000/ticksPerSec)
                ▼
┌─────────────────────────────────────────────────────────────────┐
│ GlobalTimer::Update — one logical game tick                     │
│   viewport/fade steps → Map::UpdateFog → Map::UpdateEffects     │
│   → Map::UpdateProjectiles → Game::AdvanceTime(1)               │
└───────────────┬─────────────────────────────────────────────────┘
                │ the tick is then handed to every loaded Map
                ▼
┌─────────────────────────────────────────────────────────────────┐
│ Map::UpdateScripts (called from Game::UpdateScripts)            │
│   area script → per-actor script slots → doors/containers/IPs   │
└─────────────────────────────────────────────────────────────────┘
```

Key facts, all verified in GemRB:

- The host loop lives in `Interface::Main` (`core/Interface.cpp:995`). It
  polls events, runs `GameLoop`, and when `doGameStateUpdate` returns true it
  runs `GSUpdate` (`core/Interface.cpp:2466`) which calls
  `GlobalTimer::Update()`. Rendering (`DrawWindows`) happens every frame
  regardless of tick state.
- `oneTick = 1000 / Time.ticksPerSec` (`core/Interface.cpp` main loop);
  `TimeStruct` (`core/Interface.h:100`) holds both a **logical** tick rate
  (`ticksPerSec`, config `Time.ticksPerSec`) and the canonical
  `defaultTicksPerSec = 15` used for all time math (`GetHour`,
  `Ticks2Ms`, round/turn/hour sizes). So a game "round" is 6 s = 90 logical
  ticks regardless of rendering speed.
- Pausing does **not** stop the process: it freezes the timer
  (`GlobalTimer::Freeze()` via the `DF_FREEZE_SCRIPTS` flag) while
  `RealTime++` keeps counting (`core/GlobalTimer.cpp:122`,
  `Game::RealTime` in `core/Game.h`). Two clocks exist forever:
  `Game::Ticks`/`GameTime` (paused by freeze) and `RealTime` (never paused,
  drives menus/animations).
- While a screen fade or shake is running, the world tick skips almost
  everything: only fog + projectile updates run
  (`core/GlobalTimer.cpp:122ff`).

Why this matters for the port: the whole simulation is a **pure function of
tick count** given initial state and seeded random numbers. That is what makes
a headless, renderer-less, deterministic test harness possible
(see the plan, "Deterministic simulation traces").

## 2. Boot: plugins and game selection

GemRB is a plugin factory: `GemRB_Core` opens `chitin.key`, reads
`game.ini`+`GemRB.cfg`, picks the game type (`GFFlags`, e.g. `BG2`), then
dynamically loads importer plugins by **extension → plugin class**:
`ARE`→AREImporter, `CRE`→CREImporter, `BIF`/`KEY`→BIFImporter/KEYImporter,
`WED`→WEDImporter, `BAM/MOS/TIS`→image plugins, `BCS`→GameScript,
`DLG`→dialog, `2DA/IDS`→tables, `SPL/ITM/EFF`→effects, `PRO`→projectiles,
`STO`→stores, `WMP`→worldmap, `SAV/GAM`→save games, plus the `GUIScript`
(Python), `SDLVideo`, `OpenALAudio` and `ZLibManager` runtime plugins
(`gemrb/plugins/*`). `gamedata->GetResource*` consults the extension table
(`IE_*_CLASS_ID` constants) and dispatches.

**Port note:** our `packages/core/src/formats/*` are the "importer plugins"
(plain JS functions), and `packages/core/src/resources/*` is the KEY/BIF
resource index — no plugin loading is needed; a dispatch table keyed by
extension is enough. Audio/video/GUIScript plugins become injectable adapters
(see plan §mocks).

## 3. Resource pipeline

Priority (later wins): **KEY/BIF archives → game root loose files →
`override/`** (plus, on EE, mod directories). `chitin.key` lists
`data/*.bif` files and a resource table (resref + extension + BIF index +
entry index). `ResourceManager` caches decoded objects (`gamedata->Get*`
families: `GetResource`, `GetResourceStream`, `Exists`, `GetSpriteForResRef`,
`GetCreature`, `GetScript` …). The TLK (`dialog.tlk`) sits outside BIFs and
backs every string; `game->GetStrRef(id)` resolves text lazily.
`docs/bg2-demo-data.md` documents our on-disk layout mirror.

## 4. Game → Maps → Actors object graph

- `Game` (`core/Game.h:207`) owns: `PCs`, `NPCs`, a small vector of loaded
  `Maps` (`MAX_MAPS_LOADED` eviction in `Game::UpdateScripts`,
  `core/Game.cpp:1599`), the journal, party positions (`GAMLocationEntry`),
  **game global variables** (`kaputz`, the `GAMEV` variable store),
  `CombatCounter`, `GameTime`/`RealTime`, weather bits, gold, reputation,
  current/worldmap area resrefs.
- `Map` (`core/Map.h:282`) is one ARE area: `TileMap*` (tiles, searchmap,
  doors, infopoints), `ExploredBitmap`/`VisibleBitmap`, `actors[]`,
  `entrances[]`, `containers[]` (as `Container`), `infopoints[]`, `spawns[]`,
  `ambients[]`, `mapnotes[]`, `projectiles[]`, `vvcCells[]` (visual effects on
  tiles), wall polygon groups (for occlusion), scripted `animations[]`, and
  the **per-tick actor priority queues** (`queue[int(Priority::Ignore)]`).
- `Actor` extends `Movable` extends `Selectable` extends `Scriptable`:
  650+ stats (`BaseStats`/`Modified` arrays, `core/Scriptable/Actor.h:447`),
  an `EffectQueue`, an inventory, a per-creature `Scriptable` script-slot
  array, stance/speed/path, and a `GlobalID` used for script staggering.
- ARE areas reference CRE files **or embed them**: an ARE actor record with
  `creOffset != 0 && !(flags & AF_CRE_NOT_LOADED)` carries a full CRE blob
  in the ARE file (`core/Map.h:97-98`).

The original BG2 executable keeps the same graph; GemRB is a faithful clone
of it.

## 5. One tick, in detail

`GlobalTimer::Update()` (after the host loop accumulated `oneTick` ms):

1. Viewport pan/fade step (skip to 6 if a fade is active).
2. `map->UpdateFog()`, `map->UpdateEffects()` (`Map.cpp:1602` — every actor
   `RefreshEffects()`), `map->UpdateProjectiles()` (`Map.cpp:1610` — each
   `Projectile::Update()`, erase finished).
3. `game->AdvanceTime(1)` → `GameTime++` (world clock, seconds).

Then `Game::UpdateScripts()` (`core/Game.cpp:1599`):

1. Game/global script slot update.
2. Drain completed async pathfinding results (GemRB deviation; our port may
   do synchronous A* as original BG2 did — see spec).
3. For each loaded map: `Map::UpdateScripts()` (`core/Map.cpp:424`):
   - area script runs first (priority `RunScripts`);
   - actors are sorted into `RunScripts` / `Display` / `Ignore` priority
     queues (off-screen, unexplored, or hostile-hidden actors degrade);
   - per actor: `fxqueue.Cleanup()` → skip while `STATE_HELPLESS` →
     `actor->Update()` (runs its 8 script slots) → `UpdateActorState()` →
     speed recompute → repath checks →
     `DoStepForActor(actor, game->Ticks)` (`Map.cpp:678`: skip immobile,
     off-map, dead, `STATE_CANTMOVE`) — **all actors in the map move using
     the same `time` stamp**, which keeps movement deterministic;
   - doors, containers and infopoints `Update()` — their trigger scripts
     (trap scripts, open/close conditions) get the same evaluation chance.
4. `CombatCounter` decays (150 set when an attack starts — used by
   `InCombat()` / autopause).
5. Maps beyond `MAX_MAPS_LOADED` get swapped out (saved + dropped).

Script evaluation per actor is **staggered**: an actor's scripts only run on
ticks where `Ticks % 16 == GlobalID % 16`
(`Scriptable::TickScripting`, `core/Scriptable/Scriptable.cpp:187`), unless
forced (it is on screen & explored, just got a trigger, or is idle > 15
ticks). Off-screen neutral actors between `EA_CONTROLLABLE` and
`EA_EVILCUTOFF` may skip entirely in BG2. A fired trigger sets
`TriggerCountdown = 5` (5 more evaluation ticks). Full rules:
[`specs/tick-loop.md`](./specs/tick-loop.md).

## 6. Scripts: slots, BCS, triggers, actions

Every `Scriptable` has 8 script slots (`Scriptable.h:32-41`, `scrlev.ids`):
`OVERRIDE, AREA, SPECIFICS, RESERVED, CLASS, RACE, GENERAL, DEFAULT`
(MAX_SCRIPTS=8). Slots execute in order until one queues an action or sets
the `done` flag; OVERRIDE can pre-empt the rest (`ACF_OVERRIDE`), cutscenes
and dialogs suppress normal scripts.

A slot points at a `.BCS` file: a **line-record, text-like binary** compiled
script (`SC` header, `CR` response block → `CO` condition → `TR` trigger
(+`OB` object) → `RS` response set → `RE weight` → `AC action` —
`core/GameScript/ParseBCS.cpp:177`, loaded in `GameScript::CacheScript`,
`core/GameScript/GameScript.cpp:1818`). Parsing is not a problem: blocks are
just arrays of tagged lines.

The interpreter (`GameScript::Update`, `core/GameScript/GameScript.cpp:1859`):

- only when `IF_ACTIVE` is set on the scriptable;
- re-rolls `RandomNumValue` once per tick so `RandomNum()` triggers are
  stable _within_ the tick;
- evaluates **response blocks in file order; first true block wins**;
- if an action is already running: `IF_NOINT` or the same
  `lastResponseBlock` → leave it alone; otherwise `MySelf->Stop()` interrupts;
- executes the block's response set (1 response → run; several → weighted
  random by `RE weight`, or EE `Switch` cases);
- `Continue()` as the _last_ action keeps execution flowing into the _next_
  script slot's blocks this same tick (`continueExecution`).

Queued actions run through `Scriptable::ProcessActions`
(`Scriptable.cpp:506`): one action at a time; the action stays `CurrentAction`
while it has `AF_BLOCKING` semantics (movement, attack windup) and ticks
`CurrentActionTicks` up; `Wait(n)` freezes the queue. Action _flags_ come from
game tables (`scrinst`, `dlginst`, `instant`, `actsleep`, `chase` —
`GameScript::InitTables`); the same action may be "instant" in scripts but
delayed in dialogs per game.

Full semantics, including dialog interaction:
[`specs/bcs-interpreter.md`](./specs/bcs-interpreter.md).

## 7. Stats, effects, magic

A creature is `BaseStats[]` → (effects) → `Modified[]`. Every logical tick
`Map::UpdateEffects` asks each actor to `RefreshEffects()`
(`core/Scriptable/Actor.cpp:2740`): effects are sorted by opcode and applied
in a fixed order (`IE_AC` is computed before damage, etc.), so the stats are
a pure fold over the effect queue.

An effect (`core/Effect.h:87`) = opcode, target selection, power (level),
two params, **timing mode** 0–10 (+ internal 11), duration, probability
range, dice, saving throw, resistance flags, up to 4 resources, caster level,
source info. ITM/SPL/EFF all produce arrays of these. Opcodes are dispatched
through `EffectQueue::ApplyEffect` (`core/EffectQueue.cpp:1127`) with the
opcode implementation table living in the `FXOpcodes` plugin
(`EffectQueue_RegisterOpcodes`, `core/EffectQueue.h:186`) — for the port this
is a plain `{ [opcode]: fn }` object.

Timing modes (the single most important effect spec, `core/Effect.h:33-44`):
0 limited, 1 permanent, 2 while-equipped, 3 delayed→limited, 4 delayed→
permanent, 5 delayed→unsaved, 6 pending(duration, absolute onset), 7
expired-hook, 8 unsaved permanent, 9 permanent-after-death, 10 limited-in-
ticks. Conversion table (e.g. 3→0, 4→9, 5→8) and cleanup/FirstApply rules:
[`specs/effects.md`](./specs/effects.md).

Combat math itself (THAC0, damage roll vs AC, saving throws) lives in
`Actor::PerformAttack`, `GetDefense`, `LuckyRoll`, and `Projectile::hit`
callbacks — ported and pinned in [`specs/stat-mods.md`](./specs/stat-mods.md)
and [`specs/saving-throws.md`](./specs/saving-throws.md).

## 8. Movement & pathfinding

`WalkTo(dest)` on a Movable requests a path (in GemRB: async, via a
threaded A*, state machine `NoMovement/FindPathScheduled/PathSearchFailed/
Moving`, `core/Scriptable/Movable.h:51-56` — _*original BG2 does synchronous
A* on the searchmap_*, and `docs/en/Engine/Multithreaded_pathfinding.md`
documents GemRB's deviation). `DoStep` (`Movable.cpp:319`) then walks the
path: step length = `scale * speed/100` (0 speed = cannot move), sub-pixel
accumulation (`stepFractionX/Y`), and per-axis scaling through
`PathFinder::ScaleDeltas` (`core/PathFinder.cpp:611`) which normalizes steps
**in tile space** because the navmap is anisotropic: a searchmap cell is
16 px wide × 12 px tall (`SEARCHMAP_TILE_WIDTH/HEIGHT`, `core/Region.h:88-89`).
Collision lookahead is `((circleSize<3?3:circleSize)-1)*3` px. Doors toggle
their footprint into the searchmap (opaque/impassable) via
`Door::UpdateDoor` (`core/Scriptable/Door.cpp:65`).

Full spec incl. flags, repathing, and the actor-vs-actor blocking:
[`specs/movement-pathfinding.md`](./specs/movement-pathfinding.md).

## 9. Projectiles, spells, animations

Casting resolves ITM/SPL → EFF array → per-effect `Projectile` creation
(areapro.2da: projectile id → resource `RESOURCE1/2/3`, sounds, extension
flags at PRO offset 0x2c: bounce, travel, curve, explode, line AoE…).
`Projectile::Update()` advances along the path, handles explode-on-hit, and
on impact calls `castSpell` → target selection → `EffectQueue::AddAllEffects`.
Explosions may leave `vvcCells` (tile overlays) and scripted animations
(`ScriptedAnimation` — BAM or CHU sequences with VVC/overlay logic).
GemRB's `docs/en/Engine/Projectile.txt` lists all extension flags and the
areapro.2da column offsets.

## 10. Dialog

DLG files compile to `Dialog` = a list of `DialogState` (speaker text, weight,
condition) → `DialogTransition` (text, condition, action list, next dialog
or state index) (`core/Dialog.h:36-58`). `DialogHandler::DialogChooseInitial`
(`core/DialogHandler.cpp:230`) picks the first/weighted-random state whose
condition passes, runs its actions, then presents the transitions whose
conditions pass; choosing one runs its actions (which may `SetGlobal`, start
scripts, spawn, or `Dialogue()` into another DLG) and either descends to the
next state or exits. Dialog flags (`IE_DLG_*`, `core/Dialog.h:20-31`) carry
journal section, solved/unsolved, and BGEE "immediate/delayed actions"
semantics. During dialog the engine freezes scriptable AI except the
interlocutors, and the Python GUI runs the dialogue UI — our port replaces
that GUI with a plain-JS one (plan §mocks).
[`specs/dialog.md`](./specs/dialog.md).

## 11. GUI & input (GemRB-specific, ported as plain JS)

C++ side: `Window`/`View`/`Control` widgets with a `GameControl`
(`MapControl` viewport: camera, selection, walking cursor, targeting) and a
GUI-scripting boundary (`ScriptEngine` plugin, `core/ScriptEngine.h:65`):
all game logic is exposed to Python (`GUIScripts/bg2/*.py`), which drives
windows through a ~200-function `GemRB` module. Events fired from the engine
(`EF_CONTROL`, `EF_SELECTION`, …, `core/Interface.h`) call into Python.

This is GemRB's biggest _architectural deviation_ from the original engine
(where the GUI was native, script-driven by `GUIEDIT`/`CHU`/`TURBO`-like
mechanisms). For the port: widgets + game controls in JS, the CHU/CHUv2 GUI
layout tables parsed as data, and the Python layer replaced by direct JS —
behavioral equivalence matters only for **what the scripts can observe**
(what actions they get, when scripts run, what GUI state gets saved).

## 12. Save / load

A save slot is a directory (`save/<slot>/`) containing `<prefix>.gam`
(game-level state: party CRE snapshots, journal, globals, positions —
`plugins/GAMImporter/GAMImporter.h:21`), one `<prefix>.are` per area that
was visited/loaded (each a _modified ARE_: actors, containers, explored
bit, with **embedded CRE blobs** replacing live actors), `<prefix>.wmp`
(worldmap state), plus BMP preview/portraits. Writing (SaveGameIterator,
`core/SaveGameIterator.cpp:386`): swap out live maps (area→ARE), write
worldmap, **zlib-compress the `.ARE`/`.STO` cache files**, write `.gam`,
preview images. Loading = reverse: GAM parses headers, then each referenced
ARE rehydrates actors (embedded or CRE files), globals (`kaputz`) restored,
`game->AdvanceTime` etc.
[`specs/savegame.md`](./specs/savegame.md).

## 13. Audio, video, ambience (mock targets)

OpenAL positional audio (`OpenALAudio` plugin) with channels
(Specific/Party/Ambient/Combat…), ARE `ambients[]` (212-byte records:
resref, position, radius, volume, day/night flags) looping area sounds;
BAM/MOS/TIS/TLK/IDS/2DA/DLG/EFF/SPL/STO/ITM/PRO/INI/CHU/WMP importers as
listed above; movies via ffmpeg plugin. All irrelevant to simulation
except the _tick hooks_ they share; ported as silent recording mocks.

---

## Spec index

The [BG2 gameplay mechanics reference](mechanics/index.md) follows the player-facing rules in gameplay order.
The [mechanics verification checklist](specs/mechanics-verification-checklist.md)
gives an audit sequence and evidence format for comparing those rules with GemRB.

| Spec                                                                                     | Content                                                                                      |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [specs/tick-loop.md](./specs/tick-loop.md)                                               | host loop, ticks, clocks, pause/fade, update order, actor scheduling                         |
| [specs/pause.md](./specs/pause.md)                                                       | soft pause: what freezes, what greys, what keeps running                                     |
| [specs/boot-order.md](./specs/boot-order.md)                                             | process start → Start script → LoadGame/EnterGame; how every host entry maps onto it         |
| [specs/area-boot-sequence.md](./specs/area-boot-sequence.md)                             | area activation, script stagger, persistent NPCs at campaign boot                            |
| [specs/area-placement.md](./specs/area-placement.md)                                     | entrance placement, live area transfer and return trips                                      |
| [specs/bcs-interpreter.md](./specs/bcs-interpreter.md)                                   | BCS format, slots, block/trigger/action evaluation, action queue                             |
| [specs/are-entities.md](./specs/are-entities.md)                                         | ARE layout + every entity record (verified strides from real BG2 data)                       |
| [specs/cre-format.md](./specs/cre-format.md)                                             | CRE V1.0/V1.1 layout, quirks, round-trip contract (3154/3154 real)                           |
| [specs/effects.md](./specs/effects.md)                                                   | effect record, timing modes, queue lifecycle, opcode dispatch                                |
| [specs/stat-mods.md](./specs/stat-mods.md)                                               | combat hit chain: THAC0/APR/GetDefense/LuckyRoll, typed damage, ability rows                 |
| [specs/saving-throws.md](./specs/saving-throws.md)                                       | SavingThrowType bitmask, five-d20 cache, C-unsigned halving                                  |
| [specs/equipment-effects.md](./specs/equipment-effects.md)                               | ITM equipping fx, AC/weapon dice, regeneration, poison                                       |
| [specs/projectiles.md](./specs/projectiles.md)                                           | PRO decode, flight, impact, cast-through-projectile                                          |
| [specs/movement-pathfinding.md](./specs/movement-pathfinding.md)                         | DoStep math, navmap, searchmap flags, pathfinding, LOS                                       |
| [specs/doors.md](./specs/doors.md)                                                       | door state machine, bash/pick/disarm, art swap                                               |
| [specs/containers.md](./specs/containers.md)                                             | ground containers, random treasure, TileMap pick law                                         |
| [specs/inventory.md](./specs/inventory.md)                                               | stack model, slot-matrix equip, icons, paperdoll                                             |
| [specs/thieving.md](./specs/thieving.md)                                                 | lockpick/bash/trap-detect/disarm/pickpocket laws                                             |
| [specs/interaction.md](./specs/interaction.md)                                           | GemRB click law, cursor, right-click menu, mouse controls                                    |
| [specs/dialog.md](./specs/dialog.md)                                                     | DLG runtime model + DialogHandler flow                                                       |
| [specs/banter.md](./specs/banter.md)                                                     | banter + area-comment timer, verbal constants                                                |
| [specs/rendering-order.md](./specs/rendering-order.md)                                   | draw/z-order stack, ground circles                                                           |
| [specs/logging.md](./specs/logging.md)                                                   | LogEvent shape, fixed categories, live dev-console filter, every log site                    |
| [specs/map-loading-and-drawing.md](./specs/map-loading-and-drawing.md)                   | area load/memory, terrain tiles, wall stencils, lighting, area animations, caches, host gaps |
| [specs/map-load-referee.md](./specs/map-load-referee.md)                                 | referee: area load order + DrawMap vs our port, with prioritised actions                     |
| [specs/actor-animations.md](./specs/actor-animations.md)                                 | stance/facing/orientation enum, walk cycles                                                  |
| [specs/avatar-animation.md](./specs/avatar-animation.md)                                 | avatars.2da lookup, BAM blocks, horizontal reflection                                        |
| [specs/savegame.md](./specs/savegame.md)                                                 | save dir layout, GAM/ARE/WMP, compression, port round-trip                                   |
| [specs/casting-time.md](./specs/casting-time.md)                                         | casting-time initiative, speed factor, interruption window                                   |
| [specs/casting-window.md](./specs/casting-window.md)                                     | spell-cast timing/sequencer window, concentration                                            |
| [specs/spell-cast-opcode.md](./specs/spell-cast-opcode.md)                               | Spell:Cast (op 146) forced casts via the action bridge                                       |
| [specs/spell-disruption.md](./specs/spell-disruption.md)                                 | hit/damage disruption, concentration checks                                                  |
| [specs/spell-protection.md](./specs/spell-protection.md)                                 | spell protections, op 146/147 interactions, spell shield                                     |
| [specs/spellbook-learning.md](./specs/spellbook-learning.md)                             | known/memorized bookkeeping, learn/scribe rules                                              |
| [specs/wild-surge.md](./specs/wild-surge.md)                                             | wild surge roll, surge table, Nahal's reckoning                                              |
| [specs/modal-states.md](./specs/modal-states.md)                                         | modal actions (bard song, turn undead, stealth), timing                                      |
| [specs/condition-states.md](./specs/condition-states.md)                                 | STATE_* bitmask, condition application/removal                                               |
| [specs/feats.md](./specs/feats.md)                                                       | IWD2 feat table, feat effects on combat/saves                                                |
| [specs/weapon-immunity.md](./specs/weapon-immunity.md)                                   | weapon immunity, enchantment threshold, damage type                                          |
| [specs/resurrection.md](./specs/resurrection.md)                                         | raise dead / resurrection, constitution loss                                                 |
| [specs/area-spawns.md](./specs/area-spawns.md)                                           | spawn points, schedules, creature appearance                                                 |
| [specs/fog-exploration.md](./specs/fog-exploration.md)                                   | fog of war, exploration, visibility rays                                                     |
| [specs/game-area-lookup.md](./specs/game-area-lookup.md)                                 | area lookup, master area, area transitions                                                   |
| [specs/script-object-matching.md](./specs/script-object-matching.md)                     | BCS object selectors, IDS matching, target resolution                                        |
| [specs/journal.md](./specs/journal.md)                                                   | journal entries, sections, quest grouping                                                    |
| [specs/feature-audit.md](./specs/feature-audit.md)                                       | playable-slice audit, integrated opening encounter                                           |
| [specs/mechanics-verification-checklist.md](./specs/mechanics-verification-checklist.md) | gameplay-rule audit sequence + evidence format                                               |
| [specs/message-window-hud.md](./specs/message-window-hud.md)                             | message-window CHU geometry, MWinBG art, scrollbar + display resize laws                     |
| [specs/gui-controls-draw.md](./specs/gui-controls-draw.md)                               | Button/ScrollBar DrawSelf + GUIAnimation laws, DI seams                                      |
| [specs/gui-draw-chain.md](./specs/gui-draw-chain.md)                                     | View::Draw chain, screen-absolute convert terminus, event-space law, WM composition          |
| [specs/gui-fonts.md](./specs/gui-fonts.md)                                               | fonts.2da + LoadFonts/GetFont resolution, glyph/color blit laws                              |
| [archive/implementation-plan.md](./archive/implementation-plan.md)                       | (historical) early build/test order and mock boundaries                                      |
| [parity-recheck-plan.md](./parity-recheck-plan.md)                                       | recursive code-vs-GemRB parity re-audit                                                      |
