# Full GemRB core port — strategy & subsystem map

> **Historical (round 205).** The status column and the GemRB.js paths below predate the
> `packages/engine` reorganisation: `sim/` is retired, and the modules in the
> right-hand column now live at their upstream paths under `packages/engine/src/core/`. Current
> figures: [port status](../port-status.md); per-file counterpart: [GemRB file index](../port-files.md).
> The translation conventions and the quirk law below are still the house rules.

Date: 2026-11-12 (round 205) · **Strategy pivot (user):** stop polishing the web UI
for now. Replicate the **whole GemRB core** in JS on web canvas + web APIs, reading
all files and executing all logic, **preserving the original quirks**. Translate
C++ calls to browser APIs 1:1 where possible. Switch back to web-tech UX only once
the full logic is proven to work. Rationale: basic gameplay works, but details are
missing/broken in random places because the port was selective; a faithful,
complete translation gives a realistic picture of all functionality.

This is a multi-round effort. The oracle is `_refs_/gemrb-master/gemrb/core/`
(read-only). We translate behavior + structure, not code lines (AGENTS.md rule 1),
but **faithfully** — every branch/quirk that affects behavior is kept and cited.

## Translation conventions (C++ → JS)

| C++ construct                       | JS translation                                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ieDword`/`ieWord`/`ieByte`         | number with explicit `>>> 0` / `& 0xffff` / `& 0xff` masking at the same points GemRB masks                                                                                                                             |
| signed `ieByte`/`ieWord`            | `DataStream.readByteSigned()` / `readWordSigned()` (sign extension at source width, `(v << 24) >> 24`), exactly where GemRB reads signed                                                                                |
| `Holder<T>` / `AutoTable`           | plain object / parsed 2da table; lifetime is GC                                                                                                                                                                         |
| `core->GetDictionary()` / init vars | `InterfaceConfig.vars` (`StringMap`; `core/InterfaceConfig.js:139`, defaults loaded at `:333`)                                                                                                                          |
| `core->Roll / LuckyRoll`            | `core/RNG.js` / `core/Scriptable/Actor.js` `luckyRoll` (already faithful)                                                                                                                                               |
| `Stream::Read/Seek`                 | `core/Streams/DataStream.js` (`read`/`seek`, scalar `readDword`/`readWord`)                                                                                                                                             |
| `GlobalTimer` ticks                 | `game.gameTime` + `core/GlobalTimer.js` (`ticksPerSec: 15`, `:77`)                                                                                                                                                      |
| `printf/Log`                        | `core/Logging/` `LogLevel` (DEBUG/COMBAT/MESSAGE/WARNING)                                                                                                                                                               |
| GUI / Video / Audio calls           | host seams the services object carries (`displayStringCore`/`displayStringName` — `GSUtils.js:917` uses `boot.js:3356`; `dialogHandler`; `StoreSession`; `audio.playback.play`) — the engine never touches DOM (rule 5) |
| `std::map/vector`                   | `Map` / array, same iteration order where it matters                                                                                                                                                                    |

**Quirk law:** when GemRB has an odd branch (unsigned compare, off-by-one, a
"unused but working" field, a sign flip), keep it and cite `File.cpp:NNNN`. Do not
"fix" it. Record any deliberate deviation in `decisions.md`.

## Subsystem map (GemRB core → GemRB.js)

Status at round 205: ✅ faithful · 🟡 partial (selective) · ❌ not ported. Today's figures live in
[port status](../port-status.md) and the [GemRB file index](../port-files.md): no must-port file is left
unstarted.

The right-hand column is the round-205 `sim/` layout, which no longer exists. For every `.cpp` in the
first column the current counterpart is `packages/engine/src/core/<same path>.js` (verified for every `.cpp`
the table names; `Animation*.cpp` is a wildcard). Read the column as history, never as a path to open.

| GemRB core                                                                               | GemRB.js at round 205 (retired `sim/`)      | Status | Notes                                                                                                            |
| ---------------------------------------------------------------------------------------- | ------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `Scriptable/Scriptable.cpp`                                                              | `scriptable.js`                             | 🟡     | triggers/actions/queue exist; full update order to verify                                                        |
| `Scriptable/Actor.cpp`                                                                   | `combat.js`,`stats.js`,`area-boot.js`       | 🟡     | hit chain/GetDefense/LuckyRoll faithful; RefreshEffects/stat rebuild partial                                     |
| `Scriptable/Movable.cpp`                                                                 | `movable.js`                                | 🟡     | WalkTo/DoStep faithful; full path-follow quirks to verify                                                        |
| `Scriptable/{Door,Container,InfoPoint,Highlightable,Selectable,TileObject}.cpp`          | `doors.js`,`containers.js`,`interaction.js` | 🟡     |                                                                                                                  |
| `Scriptable/OverHeadText.cpp`                                                            | `display.js`                                | 🟡     |                                                                                                                  |
| `EffectQueue.cpp` + `Effect.cpp`                                                         | `effects.js`,`spells.js`                    | 🟡     | timing modes/refresh partial; ~50 opcodes                                                                        |
| `GameScript/{Actions,Triggers,GSUtils,Objects,Matching,Targets,GameScript,ParseBCS}.cpp` | `script-*.js`                               | 🟡     | many actions/triggers; full census pending                                                                       |
| `Game.cpp`                                                                               | `game.js`                                   | 🟡     | party/XP/reputation/journal; full tick order to verify                                                           |
| `Map.cpp`                                                                                | `map.js`,`world.js`                         | 🟡     | update scripts/effects/fog; full order to verify                                                                 |
| `Inventory.cpp` + `Item.cpp`                                                             | `inventory.js`,`equip.js`                   | 🟡     | slots/equip; full quirk pass pending                                                                             |
| `Spellbook.cpp` + `Spell.cpp`                                                            | `spells.js`                                 | 🟡     | cast/deplete; memorization/slots partial                                                                         |
| `Projectile.cpp` + `ProjectileServer.cpp`                                                | `projectiles.js`                            | 🟡     | flight/impact; area/cone/bounce partial                                                                          |
| `PathFinder.cpp` + `PathFinderScheduler.cpp` + `TraversabilityCache.cpp`                 | `pathfinder.js`,`searchmap.js`              | 🟡     | A*; scheduler/caching quirks pending                                                                             |
| `Store.cpp`                                                                              | `store.js`                                  | 🟡     | buy/sell/services; steal/depreciation quirks                                                                     |
| `DialogHandler.cpp` + `Dialog.cpp`                                                       | `dialog.js`                                 | 🟡     | state machine; full transition quirks                                                                            |
| `GlobalTimer.cpp` + `Calendar.cpp`                                                       | `time.js`                                   | 🟡     | clock; day/night/calendar quirks                                                                                 |
| `DisplayMessage.cpp`                                                                     | `display.js`,`log.js`                       | 🟡     | DS_* flags                                                                                                       |
| `WorldMap.cpp`                                                                           | `wmp` (core) + host                         | 🟡     | travel; encounters; travel-time clock                                                                            |
| `SaveGameIterator.cpp`                                                                   | `save.js`                                   | 🟡     |                                                                                                                  |
| `IniSpawn.cpp`                                                                           | `area-boot.js`                              | 🟡     | spawn logic                                                                                                      |
| `CharAnimations.cpp` + `ScriptedAnimation.cpp` + `Animation*.cpp`                        | host canvas                                 | 🟡     | stance/animation selection; full port pending                                                                    |
| `Interface.cpp`                                                                          | host + `game.js`                            | 🟡     | the big orchestrator; game loop/config                                                                           |
| `GameData.cpp`                                                                           | core data loaders                           | 🟡     | table loading                                                                                                    |
| `FogRenderer.cpp` + `TileMap.cpp` + `TileOverlay.cpp` + `Polygon.cpp`                    | host canvas + `searchmap.js`                | 🟡     | rendering                                                                                                        |
| `RNG.cpp`                                                                                | `packages/engine/src/core/RNG.js`           | ✅     | mt19937_64 + libstdc++ distribution (round 309); the retired sim's xorshift32 `rng.js` is a documented deviation |
| `Core.cpp` + `Geometry.cpp` + `Region.cpp`                                               | core utils                                  | 🟡     | Feet2Pixels etc.                                                                                                 |
| `Particles.cpp` + `VEFObject.cpp` + `Light.cpp`                                          | host canvas                                 | ❌     | visual subsystems                                                                                                |
| `Audio/*` + `SoundMgr.cpp` + `MusicMgr.h`                                                | host `sound.js`                             | 🟡     |                                                                                                                  |
| `GUI/*` + `Video/*` + `FontManager.cpp`                                                  | host (deferred)                             | ➖     | web UI later                                                                                                     |

## Priority order (faithful port)

1. **Core tick/update order** — `Interface` game loop → `Game::Update` → `Map::Update`
   → `Scriptable::Update` → `EffectQueue::Refresh`. Verify the exact call order and
   per-tick sequencing against GemRB; this is where "random" gaps come from.
2. **EffectQueue full timing/refresh** — all timing modes, stacking, expiry,
   dispel/resistance, the refresh rebuild. Central to spells/items working.
3. **Actor::RefreshEffects / stat rebuild** — the full base→modified recompute with
   all the modifier ordering quirks.
4. **GameScript census** — port the remaining actions/triggers faithfully.
5. **Inventory/Spellbook/Projectile** full quirk passes.
6. **Animation/rendering** faithful port (CharAnimations stance selection, etc.).

Each step: read the GemRB source, translate faithfully with cites, add unit tests
that pin the quirks, run the full verify chain, commit with a `Totals:` line.
