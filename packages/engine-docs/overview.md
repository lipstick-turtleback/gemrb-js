# How the Infinity Engine works

A behavioral description of the engine, reverse-anchored to the GemRB source
(checked out read-only at `_refs_/gemrb-master`, treated here by paths
relative to its `gemrb/` directory, e.g. `core/Interface.cpp:996`).
It is the reference document for our port: every subsystem described here
has a concrete page in [`mechanics/`](mechanics/index.md) and a slot in the
[older remaining-parts plan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/remaining-parts-plan.md) — the ordering contract this page
was first written against, the [full-port roadmap](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/full-port-roadmap.md),
is archived and marked superseded.

Where GemRB knowingly deviates from the original BG2 engine (Pathfinder
threading, Python GUI, …) the deviation is called out, because **our target
is original-BG2 behavior, not GemRB behavior**.

---

## 1. The 30-second model

The engine is a **fixed-tick world simulation behind a free-rate renderer**.

```
┌─────────────────────────────────────────────────────────────────┐
│ Interface::Main — one display frame                             │
│   timers → HandleFlags → HandleEvents → HandleGUIBehaviour      │
│   → [GameLoop, only when ≥ oneTick ms have accumulated]         │
│   → winmgr->DrawWindows() — every frame, tick or not            │
└───────────────┬─────────────────────────────────────────────────┘
                │ GameLoop: update_scripts = !(DF_FREEZE_SCRIPTS)
                ▼
┌─────────────────────────────────────────────────────────────────┐
│ Interface::GSUpdate(update_scripts)                              │
│   true  → GlobalTimer::Update()   (one logical game tick)        │
│   false → GlobalTimer::Freeze()   (still counts RealTime)        │
└───────────────┬─────────────────────────────────────────────────┘
                │ only when the timer actually stepped
                ▼
│ Game::UpdateScripts → every loaded Map::UpdateScripts
│   area script → per-actor script slots → doors/containers/IPs
```

Key facts, all verified in GemRB:

- The host loop lives in `Interface::Main` (`core/Interface.cpp:996`): each
  frame runs the live timers, drains `HandleFlags`, polls events and hardcoded
  GUI behaviour, and only when `time - lastGameUpdate >= oneTick` calls
  `GameLoop()` and steps the colour cycle (`:1056–1064`). `winmgr->DrawWindows()`
  runs every frame (`:1066`).
- `GameLoop` computes `update_scripts = !(gc->GetDialogueFlags() & DF_FREEZE_SCRIPTS)`
  and calls `GSUpdate` (`core/Interface.cpp:1897–1906`); `GSUpdate` either steps
  the timer (`GlobalTimer::Update()`) or freezes it (`GlobalTimer::Freeze()`,
  `core/Interface.cpp:2471–2479`). `game->UpdateScripts()` runs **only when the
  timer actually stepped** (`:1908–1911`) — a frozen timer suppresses the whole
  script pass, not just the clock.
- `oneTick = 1000 / Time.ticksPerSec` (`:1056`);
  `TimeStruct` (`core/Interface.h:101`) holds both a **logical** tick rate
  (`ticksPerSec`, config `Time.ticksPerSec`) and the canonical
  `defaultTicksPerSec = 15` (`:101`) used for all time math (`GetHour`,
  `Ticks2Ms`, round/turn/hour sizes). The round itself is per-game table data, not a
  constant: `ReadGameTimeTable` sets `round_size = ROUND_SECONDS × 15`
  (`core/Interface.cpp:896–905`), so a BG/BG2 round is 6 s = 90 logical ticks, IWD's is
  7 s and PST's 5 s — regardless of rendering speed (`unhardcoded/<GameType>/gametime.2da`).
- Pausing does **not** stop the process: `GlobalTimer::Freeze` steps the
  viewport, re-arms its clock and counts `game->RealTime++`
  (`core/GlobalTimer.cpp:17–31`), while `Game::Ticks`/`GameTime` stand still.
  Two clocks exist forever: `Game::Ticks`/`GameTime` (paused by the freeze) and
  `RealTime` (`core/Game.h:254`, never paused — it drives menus and animations).
  Pinned by `packages/engine-docs/test/runtime/pause.freeze.test.js`.
- A screen fade or shake does not step the world: `GlobalTimer::Update` returns
  after fog (skipped while `fadeToCounter` runs) and projectiles (only while
  `shakeCounter` runs), counting `RealTime++` (`core/GlobalTimer.cpp:156–164`).
- The port keeps the split: `GlobalTimer.freeze()` counts `realTime`
  (`packages/engine/src/core/GlobalTimer.js:86–94`) and `update()` runs the tick
  (`:206–257`), with one documented deviation — `update()` keeps the millisecond
  remainder so the tick rate does not quantise to the frame time
  (`docs/engine/archive/decisions/2026-11-17-to-18.md`, the 2026-11-18 `GlobalTimer`
  entry; the live `decisions.md` no longer carries it).

Why this matters for the port: the whole simulation is a **pure function of
tick count** given initial state and seeded random numbers. That is what makes
a headless, renderer-less, deterministic test harness possible
(see the plan, "Deterministic simulation traces").

## 2. Boot: plugins and game selection

GemRB is a plugin factory. `main` (`GemRB.cpp:17`) parses the configuration
first — `LoadFromArgs` (`core/InterfaceConfig.cpp:361–403`), which takes a bare path
argument as `GamePath` (`:395`) and merges `-c <file>` when given; with no `-c` it
falls back to `LoadDefaultCFG` (`:75–152`), which tries `<datadir>/gemrb.cfg`, then the
XDG config dir, `~/.gemrb`, a system config dir, the packaged name and finally the
current directory. `GamePath`, `GameType` and the module paths come out of that file.
Inside the `Interface` constructor the search path is mounted, the game-type setup
resource `gemrb.ini` is loaded (`core/Interface.cpp:428`, `LoadGemRBINI` `:1497–1502`)
and the game's own ini is read (default `baldur.ini`, `:430–447`). Everything
else is a plugin chosen by **extension → plugin class**:
`ARE`→AREImporter, `CRE`→CREImporter, `BIF`/`KEY`→BIFImporter/KEYImporter,
`WED`→WEDImporter, `BAM/MOS/TIS`→image plugins, `BCS`→GameScript,
`DLG`→dialog, `2DA/IDS`→tables, `SPL/ITM/EFF`→effects, `PRO`→projectiles,
`STO`→stores, `WMP`→worldmap, `SAV/GAM`→save games, plus the `GUIScript`
(Python), `SDLVideo`, `OpenALAudio` and `ZLibManager` runtime plugins
(`plugins/*`). A resource request names a type — the `IE_*_CLASS_ID`
constants — and `PluginMgr::GetResourceDesc` (`core/PluginMgr.cpp:28–31`)
returns the registered descriptors for it: each pairs an extension with a
factory and a KEY key-type, which is what the search path below probes with
and what the plugin's parser is called as.

**Port note:** the engine keeps GemRB's plugin layout instead of a flat
dispatch table. Each importer lives at its upstream path under
`packages/engine/src/plugins/<Name>/` (for example `AREImporter`,
`KEYImporter`, `SPLImporter`) and registers with `core/PluginMgr.js`
(`ResourceDesc` lists keyed by type id, `PluginMgr.h:53`). Only the loading
step differs: there is no loader — `core/PluginLoader.js` is an eight-line
header recording that readiness is "replaced", and the ES imports in
`boot.js` are the loader. Registration is explicit: each importer module calls
`PluginMgr.Get().registerResource(type, create, ext, keyType)`
(`core/PluginMgr.js:72–75`, e.g. `plugins/PNGImporter/PNGImporter.js:612`), and
`core/ResourceManager.js` mirrors `ResourceManager.cpp`. Audio, video and
filesystem reach the platform through the closed
[platform interface](../../docs/engine/platform-interface.md); the Python `GUIScript` layer has
no interpreter here: `plugins/GUIScript/GUIScript.js` ports the module's entry
points as plain functions that the GUIScripts' callers use directly.

## 3. Resource pipeline

Every request is a **synchronous walk of one ordered source list, first hit wins**
(`ResourceManager::Exists` / `GetResourceStream` scan `searchPath` forward,
`core/ResourceManager.cpp:128–183`; the list is built in `core/Interface.cpp:333–425`).
Priority therefore runs down that list: cache → configured `ModPath` dirs → GemRB's
`override/<GameType>` and `override/shared` → the user profile's and the installation's
`movies/portraits/sounds/scripts/override` → loose `data/` → configured CD roots → **`chitin.key`** → GemRB's
`unhardcoded/` tables → the optional font dir. The BIFFs are the _last_ game-data source,
not the first: an override file shadows the BIFF, never the reverse. `chitin.key` itself is
a BIFF list plus a resource table of 8-byte resref, 2-byte type and a 4-byte locator (bif
index in the high 12 bits, entry index in the low 20:
`plugins/KEYImporter/KEYImporter.cpp:153–164`, `:216–217`).
[Resource search order and overrides](mechanics/resources/resource-search.md) owns the
ten-row table and each operation's loop order; [KEY and BIFF lookup](mechanics/resources/resource-archives.md)
owns the archive format — do not restate either here.

Nothing is cached in the manager itself: both search loops still open with
"TODO: check various caches" (`core/ResourceManager.cpp:132`, `:149`). Decoded
**items and spells** are reference-counted in `GameData` (`ResRefRCCache<Item> ItemCache`,
`SpellCache`), while **effects and palettes** are plain resref-keyed maps, not refcounted
(`ResRefMap<std::unique_ptr<Effect>> EffectCache`, `ResRefMap<Holder<Palette>> PaletteCache`,
`core/GameData.h:235–238`); creatures are created fresh per request
(`GetCreature`, `:133`). `GameData` _is_ a `ResourceManager` (`:123`), so the stream-level
family is `gamedata->GetResourceStream` (`ResourceManager.h:45`), `Exists` (`:41–43`) and
`GetResourceHolder` (`:47–51`), with the typed decryptors above them — there is no
`gamedata->GetResource`, `GetSpriteForResRef` or `GetScript`.

Strings: `dialog.tlk` is opened as a **bare file from the game root**, not through the search
path (EE falls back to `<language>/dialog.tlk`), into a TLK `StringMgr`
(`Interface.cpp:500–514`); a language with an alternate female TLK also mounts `dialogf.tlk`
as `strings2` (`:516–534`); a strref carrying the `ALTREF` bit resolves from `strings2`
instead (`Interface.cpp:1370–1375`, bit at `includes/ie_types.h:42`). `core->GetString(strref)` (`Interface.h:398`) seeks that strref's
26-byte entry on demand (`TLKImporter.cpp:356–375`). Strrefs at or above `OVERRIDE_START`
(450000) and the six BIO strrefs do **not** come from `dialog.tlk`: they resolve from
GemRB's auxiliary string store in the cache dir (`default.toh` + `default.tot`,
`TlkOverride.cpp:291`, `:312`; ranges `includes/ie_types.h:38–40`).
See [test data locations](../../README.md#test-data-locations).

## 4. Game → Maps → Actors object graph

- `Game` (`core/Game.h:207`) owns: `PCs`, `NPCs`, a small vector of loaded
  `Maps` (`MAX_MAPS_LOADED` eviction in `Game::UpdateScripts`,
  `core/Game.cpp:1603`), the journal, party positions (`GAMLocationEntry`),
  **game global variables** (`kaputz`, the `GAMEV` variable store),
  `CombatCounter`, `GameTime`/`RealTime`, weather bits, gold, reputation,
  current/worldmap area resrefs.
- `Map` (`core/Map.h:282`) is one ARE area: `TileMap*` (tiles, searchmap,
  doors, `containers` as `Container`, `infoPoints` — they belong to the TileMap,
  not to `Map`, `core/TileMap.h:55–87`), `ExploredBitmap`/`VisibleBitmap`,
  `actors[]`, `entrances[]`, `spawns[]`, `ambients[]`, `mapnotes[]`,
  `projectiles[]`, `vvcCells[]` (visual effects on tiles), wall polygon groups
  (for occlusion), scripted `animations[]`, and the **per-tick actor priority
  queues** (`queue[int(Priority::Ignore)]`).
- `Actor` extends `Movable` extends `Selectable` extends `Scriptable`:
  256 stats — `std::array<stat_t, MAX_STATS>` with `MAX_STATS 256`
  (`core/Scriptable/Actor.h:41`, arrays at `:451–452`) — an `EffectQueue`, an
  inventory, a per-creature `Scriptable` script-slot array, stance/speed/path,
  and a `GlobalID` used for script staggering. A stat id at or above 256 is out
  of the array; the port guards it explicitly in the accessors
  (`packages/engine/src/core/Scriptable/Actor.js:1939`, `getStat`, logging the
  id as `Actor.cpp:446` does; `getSafeStat` at `Actor.js:1967` does the same).
- ARE areas reference CRE files **or embed them**: an ARE actor record with
  `creOffset != 0 && !(flags & AF_CRE_NOT_LOADED)` carries a full CRE blob
  in the ARE file (`plugins/AREImporter/AREImporter.cpp:1093`, flag at
  `core/Map.h:97`; port `plugins/AREImporter/AREFormat.js:314,375`).

The original BG2 executable keeps the same graph; GemRB is a faithful clone
of it.

## 5. One tick, in detail

The tick has two stages, and the split matters: the timer steps the _world
clocks_, then the game runs the _script pass_ — and only if the timer stepped.

**`GlobalTimer::Update()`** (one accumulated `oneTick`):

1. viewport pan and fade step (a fade or shake returns after step 2);
2. `map->UpdateFog()`, `map->UpdateEffects()` (`Map.cpp:1584` — every actor
   `RefreshEffects()`), `map->UpdateProjectiles()` (`Map.cpp:1592`);
3. `game->AdvanceTime(1)` → `GameTime++`, then the party draws:
   `CheckPartyBanter()`, `CheckAreaComment()` **only when the banter check
   returned false**, and `CheckBored()` (`core/GlobalTimer.cpp:169–182`). A
   dialog with `DF_FREEZE_SCRIPTS` skips this whole block and still counts
   `RealTime` (`:186`). Order, the banter→comment short circuit, that skip and
   the fade/shake branch are pinned by
   [the world-tick test](test/runtime/tick-loop.passes.test.js).

**`Game::UpdateScripts()`** (`core/Game.cpp:1603`), reached only when the timer
stepped (`Interface::GameLoop`, `core/Interface.cpp:1913–1916`): the global
script slot updates, completed async pathfinding results drain
(`PathFinderScheduler::DrainCompletedPathsEarly`, `core/Game.cpp:1605–1614`), every loaded
map runs `Map::UpdateScripts()` (`core/Map.cpp:424` — area script, the three
actor priority queues, and the door/container/infopoint updates), the combat
counter decays, maps above `MAX_MAPS_LOADED` are evicted, and the scheduler
syncs (`PathFinderScheduler::Sync`, `core/Game.cpp:1650`). Eviction does **not** save: the
current map and master areas are skipped, `CanFree()` decides, and the map is
`PurgeArea(false)`d, `SwapoutArea`d and deleted (`Game::DelMap`,
`core/Game.cpp:750–826`) — an ARE reaches disk only through a save.

Per-actor scheduling is nobody's business but the tick loop's: the `Ticks % 16`
stagger, the BG2 off-screen skip and `TriggerCountdown = 5` are the law of
[`mechanics/runtime/tick-loop.md`](mechanics/runtime/tick-loop.md), which also
holds the per-map actor ordering (`RunScripts` walked in reverse) and the
`STATE_HELPLESS`/`DoStepForActor` gates. The port keeps the two stages in one
file (`packages/engine/src/core/GlobalTimer.js:206–264` for the timer, then
`Game.updateScripts`).

## 6. Scripts: slots, BCS, triggers, actions

Every `Scriptable` has 8 script slots (`Scriptable.h:32-41`, `scrlev.ids`):
`OVERRIDE, AREA, SPECIFICS, RESERVED, CLASS, RACE, GENERAL, DEFAULT`
(MAX_SCRIPTS=8). Slots execute in order until one sets the `done` flag
(`Scriptable.cpp:350`) and the loop breaks on it (`:358`). An action that
`ActionOverride` created carries `ACF_OVERRIDE` and is never interrupted
(`Scriptable.cpp:304–306`, flag at `core/GameScript/GameScript.h:69`); with
party AI off the loop is cut to the OVERRIDE slot alone (`scriptCount = 1`,
`Scriptable.cpp:340`); cutscenes (`:282–286`, the `ScreenFlags::Cutscene`
guard) and dialogs (`:322–326`) suppress normal scripts.

A slot points at a `.BCS` file: a **line-record, text-like binary** compiled
script (the `SC` header is checked by `GameScript::CacheScript`,
`core/GameScript/GameScript.cpp:1843`; then `CR` response block → `CO`
condition → `TR` trigger (+`OB` object) → `RS` response set → `RE weight` →
`AC action`, `core/GameScript/ParseBCS.cpp:167`; the script is cached at
`GameScript.cpp:1816`). Parsing is not a problem: blocks are just arrays of
tagged lines.

The interpreter (`GameScript::Update`, `core/GameScript/GameScript.cpp:1867`)
walks response blocks in file order under one `RandomNumValue` draw per tick
and runs the first true block whose response does not `Continue`; a running
action is left alone under `IF_NOINT` or when the same `lastResponseBlock`
still matches, and interrupted with `MySelf->Stop()` otherwise. Those rules,
the weighted/`Switch` response set and the `Continue` chain are the law of
[`mechanics/scripting/bcs-interpreter.md`](mechanics/scripting/bcs-interpreter.md);
do not restate them from here.

Queued actions run through `Scriptable::ProcessActions`
(`Scriptable.cpp:509`): one action at a time, held while it has `AF_BLOCKING`
semantics, with `Wait(n)` freezing the queue — see
[`mechanics/scripting/action-queue.md`](mechanics/scripting/action-queue.md).
Action _flags_ come from game tables (`scrinst`, `dlginst`, `instant`,
`actsleep`, `chase`), loaded by `InitializeIEScript`'s `LoadActionFlags`
(`core/GameScript/GameScript.cpp:1792–1798`), so the same action may be
"instant" in scripts and delayed in dialogs per game.

## 7. Stats, effects, magic

A creature is `BaseStats[]` → (effects) → `Modified[]`. Every logical tick
`Map::UpdateEffects` asks each actor to `RefreshEffects()`
(`core/Scriptable/Actor.cpp:2900–2904`, the no-argument overload, walked backwards
over the actor vector at `Map.cpp:1584–1590`; the worker it delegates to is
`RefreshEffects(bool, const stats_t&)` at `core/Scriptable/Actor.cpp:2743`, which resets the
modified stats and then replays the queue). The queue is an **unsorted** `std::list<Effect>`
(`core/EffectQueue.h:231–232`) applied in insertion order
(`ApplyAllEffects`, `core/EffectQueue.cpp:432–444`) — order comes from how the
effects were added, not from a sort by opcode — so the stats are a fold over
the queue in that order.

An effect (`core/Effect.h:87`) = opcode, target selection, power (level),
two params, **timing mode** 0–10 (+ internal 11), duration, probability
range, dice, saving throw, resistance flags, up to 4 resources, caster level,
source info. ITM/SPL/EFF all produce arrays of these. Opcodes are dispatched
through `EffectQueue::ApplyEffect` (`core/EffectQueue.cpp:1130`) with the
opcode implementation table living in the `FXOpcodes` plugin
(`EffectQueue_RegisterOpcodes`, `core/EffectQueue.h:186`). The port mirrors
that registry rather than a bare map: `OpcodeRegistry` binds `EffectDesc` rows
into an `Opcodes[MAX_EFFECTS]` table from effects.ids
(`packages/engine/src/core/OpcodeRegistry.js:111–145`, `init`), and
`EffectQueue.applyEffect` resolves through `getOpcodeDesc`
(`packages/engine/src/core/EffectQueue.js:1246`).

The twelve `FX_DURATION_*` constants (`core/Effect.h:33–45`, `MAX_TIMING_MODE` = 12) — eleven usable modes 0–10 plus the internal `JUST_EXPIRED` 11 — decide when
an effect is applied, how long it lives and what it becomes at expiry (0 limited,
1 permanent, 2 while-equipped, 3–5 delayed, 6 pending with an absolute onset, 7
the expired hook, 8 unsaved permanent, 9 permanent-after-bonuses, 10 limited in
ticks, 11 internal). The conversion table and the cleanup/FirstApply rules are
the law of [`mechanics/magic/effects.md`](mechanics/magic/effects.md).

Combat math itself (THAC0, damage roll vs AC, saving throws) lives in
`Actor::PerformAttack`, `GetDefense`, `LuckyRoll`, and `Projectile::hit`
callbacks — ported and pinned in [`mechanics/characters/stat-modifiers.md`](mechanics/characters/stat-modifiers.md)
and [`mechanics/combat/saving-throws.md`](mechanics/combat/saving-throws.md).

## 8. Movement & pathfinding

`WalkTo(dest)` on a Movable requests a path (in GemRB: async, via a
threaded A*, state machine `NoMovement/FindPathScheduled/PathSearchFailed/
Moving`, `core/Scriptable/Movable.h:51-56` — _*original BG2 does synchronous
A* on the searchmap_*, and GemRB's own `docs/en/Engine/Multithreaded_pathfinding.md`
documents its deviation). `DoStep` (`Movable.cpp:324`) then walks the
path: each step scales the remaining delta by `gamedata->GetStepTime() /
walkScale` (`Map::DoStepForActor` passes `actor->GetSpeed()` as `walkScale`,
`core/Map.cpp:662–671`; 0 speed = no movement, `Movable.cpp:335–340`) through
`PathFinder::ScaleDeltas` (`core/PathFinder.cpp:611–630`), which measures the
step **in tile space** because the navmap is anisotropic — a cell is 16 px wide
× 12 px tall (`SEARCHMAP_TILE_WIDTH/HEIGHT`, `core/Region.h:88–89`) — and caps
it so it never overshoots. The fractional remainder is carried in
`stepFractionX/Y` (`Movable.cpp:395–403`). The port’s collision lookahead is
`((circleSize<3?3:circleSize)-1)*3` px, clamped on the final leg to
`legLeft/stepLength` so a walk to touch range does not stop on the target
(REF096-1). GemRB probes only the next position (`Movable.cpp:427–431`). Doors toggle their footprint into the searchmap
(opaque/impassable) via `Door::UpdateDoor` (`core/Scriptable/Door.cpp:65`).

Full spec incl. flags, repathing, and the actor-vs-actor blocking:
[`mechanics/world/movement-and-pathfinding.md`](mechanics/world/movement-and-pathfinding.md).

## 9. Projectiles, spells, animations

Casting resolves ITM/SPL → EFF array → per-effect `Projectile` creation
(`areapro.2da` maps a projectile id to five resrefs — `RESOURCE1/2/3` and `SOUND1/2` —
and then a flags column, which is why `AP_RESCNT` is 5 and the flags are read at that
index (`core/ProjectileServer.h:18–19`, `core/ProjectileServer.cpp:59–74`); the PRO carries
its own firing and arrival sounds and, at offset 0x2c, the extension flags — bounce,
travel, curve, explode, line AoE…).
`Projectile::Update()` advances along the path and handles explode-on-hit; on
impact `Projectile::ProcessEffects` splits the payload — `FX_TARGET_PRESET` and
`FX_TARGET_ORIGINAL` effects stay in the projectile's own queue, the rest go to
a self queue that `core->ApplyEffectQueue(&selfQueue, target, owner)` applies
(`core/Projectile.cpp:495–516`).
Explosions may leave `vvcCells` (tile overlays) and scripted animations
(`ScriptedAnimation` — BAM or CHU sequences with VVC/overlay logic).
GemRB's own `docs/en/Engine/Projectile.txt` lists all extension flags and
the areapro.2da column offsets.

## 10. Dialog

DLG files compile to `Dialog` = a list of `DialogState` (speaker text, a
`weight` field, a condition) → `DialogTransition` (text, condition, action
list, next dialog or state index) (`core/Dialog.h:36–52`). The entry state is
**not** chosen by `DialogChooseInitial`: `DialogHandler` sets `initialState`
from the DLG header or `Dialog::FindFirstState` — the first top-level state in
the `Order` list whose condition passes (`core/Dialog.cpp:24–33`,
`core/DialogHandler.cpp:95–105`); `Dialog::FindRandomState` (random start,
one wrap, `core/Dialog.cpp:35–53`) serves the random-comment path
(`core/Interface.cpp:3558–3566`). `DialogChooseInitial` itself only bumps
`TalkCount`/`InteractCount` and stops the target on non-3ed games
(`core/DialogHandler.cpp:239–266`). What the player sees is
`GetDialogOptions`, which scans the state's transitions **backwards**, keeps
the ones whose trigger condition passes and reverses the list for display
(`:195–226`); choosing one runs `DialogChooseTransition` — journal, speaker
text, then the transition's actions queued behind `SetInterrupt(FALSE)`, a
conditional `BreakInstants()` and `SetInterrupt(TRUE)` — and either descends to
`stateIndex` or ends on `IE_DLG_TR_FINAL` (`:259–367`). `DialogState::weight`
is declared but has no reader in the oracle. Dialog flags (`IE_DLG_*`,
`core/Dialog.h:17–30`) carry journal section, solved/unsolved, and the BGEE
"immediate/delayed actions" bit. The port's `DialogHandler` mirrors this; the full law
including the journal writes and the mock seams: [`mechanics/scripting/dialog.md`](mechanics/scripting/dialog.md).

## 11. GUI & input (GemRB-specific, ported as plain JS)

C++ side: `Window`/`View`/`Control` widgets with a `GameControl`
(`MapControl` viewport: camera, selection, walking cursor, targeting) and a
GUI-scripting boundary (`ScriptEngine` plugin, `core/ScriptEngine.h:65`):
all game logic is exposed to Python (`GUIScripts/bg2/*.py`), which drives
windows through the `GemRB` module — two `PyMethodDef` tables,
`GemRBMethods` and `GemRBInternalMethods` (`plugins/GUIScript/GUIScript.cpp:12830`,
`:13034`), where one row is registered twice. Events fired from the engine
(`EF_CONTROL`, `EF_SELECTION`, …, `core/Interface.h`) call into Python.

This is GemRB's biggest _architectural deviation_ from the original engine
(where the GUI was native, script-driven by `GUIEDIT`/`CHU`/`TURBO`-like
mechanisms). For the port: widgets + game controls in JS, the CHU/CHUv2 GUI
layout tables parsed as data, and the Python layer replaced by direct JS — the
`PY_BINDINGS` table (`plugins/GUIScript/GUIScript.js:2980`) carries one plain
function per distinct name of those tables, so a GUIScript that calls an
unbound name fails at the call site rather than in a Python runtime. The row
counts, the duplicated row and the name-set equality in both directions are
[the GUIScript bindings page](mechanics/interface/guiscript-bindings.md), which
pins them. Behavioral equivalence matters only for
**what the scripts can observe** (what actions they get, when scripts run,
what GUI state gets saved).

## 12. Save / load

A save is a **GAM** (game-level state: party CRE snapshots, journal, globals,
positions — `plugins/GAMImporter/GAMImporter.h`) plus one **modified ARE** per
loaded area (actors, containers, explored bit, with embedded CRE blobs
replacing live actors), a WMP for worldmap state, and preview images.
Writing swaps live maps out (area→ARE) and packs the cache directory into the
slot: `Interface::CompressSave` writes `<resref>.sav` from the cache, copying
the ARE blobs and compressing the blob items (`core/Interface.cpp:3893–3946`,
called from `core/SaveGameIterator.cpp:386–450`). Loading is the reverse: GAM
headers, then each referenced ARE rehydrates its actors (embedded or by
resref), `kaputz` globals restored, `game->AdvanceTime` etc. The record-level
law — field order, offsets, what a round trip must preserve — lives in
[`mechanics/persistence/save-files.md`](mechanics/persistence/save-files.md);
do not restate it here.

## 13. Audio, video, ambience (mock targets)

OpenAL positional audio (`OpenALAudio` plugin) mixed per sound channel — the
`SFXChannel` enum (`core/Audio/AudioSettings.h:14–41`: `Narrator`, `MainAmbient`,
`Actions`, `Swings`, `Casting`, `GUI`, `Dialog`, ten `Char0–Char9` variant slots,
`Monster`, `Hits`, `Missile`, `AmbientLoop`, `AmbientOther`, `WalkChar`,
`WalkMonster`, `Armor`), with each channel's volume and height from
`AudioSettings` (`:69–78`). ARE `ambients[]` are 212-byte records — a 32-byte
name, origin, radius, pitch/gain variance and gain, ten sound resrefs with a
count, interval and interval variance (each multiplied by 1000 into
milliseconds), an appearance schedule, flags, and 64 reserved bytes — read
field by field at
`plugins/AREImporter/AREImporter.cpp:1216–1251`, and they drive the looping
area sounds (`core/Audio/AmbientMgr.h:26–49`). BAM/MOS/TIS/TLK/IDS/2DA/DLG/EFF/SPL/STO/ITM/PRO/INI/CHU/WMP
importers as listed above; movies through the `BIKPlayer` and `MVEPlayer`
decoders (there is no ffmpeg plugin, in GemRB or here; this checkout also builds an
optional `VLCPlayer` for the same job). All irrelevant to
simulation except the _tick hooks_ they share. The engine side is a host seam:
an abstract `AudioBackend` with no platform code of its own
(`packages/engine/src/core/Audio/AudioBackend.js`), the SDL device API beside
it (`packages/sdl/src/SDL_audio.js`), and silent recording mocks in the tests
(`packages/engine/test/r1740-nullsound.test.js`).

---

## Spec index

Every subsystem's law now lives in [`mechanics/`](mechanics/index.md) (AGENTS.md
rule 25): the gameplay pages in play order, then the engine-law pages by subsystem.
Related method docs:

| Doc                                                                                                                                         | Content                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [archive/implementation-plan.md](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/implementation-plan.md) | (historical) early build/test order and mock boundaries |
| [parity-recheck-plan.md](../../docs/engine/parity-recheck-plan.md)                                                                          | recursive code-vs-GemRB parity re-audit                 |
