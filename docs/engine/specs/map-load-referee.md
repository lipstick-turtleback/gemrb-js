# Referee: area load + draw flow, grb-js vs GemRB (2026-11-18)

Side-by-side of `AREImporter::GetMap` / `Game::LoadMap` / `Map::DrawMap` against our
`importArea` (`packages/engine/src/plugins/AREImporter/AREImporter.js`), `composeAreaView`
and the host's `drawWorld` (`apps/game/main.js`). Cites are GemRB paths relative to its
`gemrb/` dir. Companion to [`map-loading-and-drawing.md`](./map-loading-and-drawing.md).

## A. Load sequence

| Step | GemRB (`AREImporter.cpp:1432–1636`) | grb-js | Verdict |
|---|---|---|---|
| day/night | `AT_EXTENDED_NIGHT` unset ⇒ force day (`:1434`); night uses `{wed:.7}N` tilemap, `{:.6}LN` lightmap, `…N` TIS for 6-char tilesets (`:370–381,1448–1455`; `WEDImporter.cpp:80–91`) | **done 2026-11-18 (load path)**: `composeAreaView({night})` with day fallback; host passes `!game.isDay()` at area entry; **no live swap at dusk**; demo disc ships no night files, so only the selection logic is unit-tested | Partial |
| tilemap | `GetTileMap(nullptr)`; null ⇒ map fails (`:1440–1445`) | `composeAreaView` requires overlay 0 tileset (same law) | OK |
| `Map` ctor | `new Map(tm, MakeTileProps(lightmap+searchmap+heightmap), minimap)` | `AreaMap(name, tileMap, {searchMap})`; **no heightmap/lightmap in `TileProps` load order**, minimap absent | Partial |
| header fields | AreaFlags, Rain/Snow/Fog/Lightning, AreaType, DayNight, AreaDifficulty/origAreaDiff, WED ref, Dream[2], LastSave, script name, `MasterArea`, track string (`:1475–1503`) | AreaFlags, AreaType, dreams, masterArea copied; **weather chances, difficulty, LastSave, track string not loaded** | Partial |
| area script | `Scripts[MAX_SCRIPTS-1]` (`:1505–1512`) | slot 7 after actors | OK (order differs) |
| songs / rest header / reverb | `GetSongs`, `GetRestHeader` (`:1514–1527`) | `restHeader` kept; songs/ambients/reverb not (audio is a no-op seam) | Deferred |
| **object order** (**done 2026-11-18**) | **infopoints → containers → doors → spawnpoints → actors → area animations → entrances → variables → ambients → automap notes → traps → tiles → explored bitmap → wall groups → door `SetDoorOpen`** (`:1529–1634`) | actors → area script → entrances → infopoints → doors (each `setDoorOpen` immediately) → containers → animations | **Order differs** (see A1) |
| spawn points | `GetSpawnPoint` per record | `Map.spawns` built in ctor from `areaEntities` | OK |
| variables | `locals[Name]=Value`; empty ⇒ `LoadInitialValues(resRef)` (`:1566–1580`) | **done 2026-11-18**: ARE variables fill `Map.locals`; `LoadInitialValues` fallback still not ported | Partial |
| automap notes | `GetAutomapNotes` (`:1587`) | **done 2026-11-18**: BG2 built-in notes → `Map.addMapNote` (editable); PST autonote.ini not ported | Partial |
| saved traps | `GetTrap` (ToB projectile state) | not loaded | Gap (ToB only) |
| ARE "tiles" | `GetTile` → `TMap->AddTile(...)` (`:1406–1430`) | not loaded | Gap (rare) |
| explored bitmap | `min(Bytes, size)` copy (`:1621–1624`) | same (`Map.js:125–128`) | OK |
| wall groups | `SetWallGroups(tmm->GetWallGroups())` at load (`:1630`) | **done 2026-11-18**: one decode via `Map.setWallGeometry`; the host reads `map.wallPolygons` | Fixed |
| door open state | final loop `SetDoorOpen(IsOpen(),false,0)` "so actors can be bumped if needed" (`:1632–1636`) | per door right after its construction (actors are already placed because they load first) | OK in effect, wrong place |

### A1. Object order
GemRB loads doors/containers/regions **before** actors, then does the door `SetDoorOpen`
pass **after** actors so an actor standing in a closing doorway is bumped. We load actors
first and paint each door's footprint as it is created. The visible effect today is nil
(`setDoorOpen` runs after actors exist and the bump logic is shared), but anything that
depends on actors seeing the final searchmap at `AddActor` time (e.g. `SetPosition(jump)`
inside `importArea`) can differ. **Fix when touching importArea:** reorder to GemRB's sequence.

### A2. Map locals
`LoadInitialValues` (`Interface`, reads `<area>.ini`/`defvar`) and the ARE variable block feed
`map->locals`, which `LocalsEqual/SetLocals` triggers (`MapLocalsEqual`-style) read. Today
area-local variables are unreachable. **Port item:** populate `Map.locals` from the ARE
`VariablesOffset` block (`:1568–1579`) and the `LoadInitialValues` fallback.

### A3. Wall geometry built twice
Engine `Map.setWallGeometry(wed)` and the host's `buildWallPolygons(area.wed)` each decode
the same polygons per area. GemRB builds them once (`GetWallGroups`). **Fix:** let the host
read `map.wallPolygons()` from the engine copy.

## B. Lifetime / memory

| | GemRB | grb-js |
|---|---|---|
| resident areas | `MAX_MAPS_LOADED 1`, `DelMap` after each `UpdateScripts` (`Game.cpp:67,1636–1641`) | host keeps current view only (evicts on swap since 2026-11-18); engine `Game` map objects follow `DelMap` law |
| terrain memory | ~5 KB/distinct 64×64 paletted tile | RGBA bake, CPU copy freed after upload (floorCanvas still ≈ w·h·4 B on the GPU side) |
| BIF access | seek per entry | lazy ranged reads (2026-11-18) |
| BAM | `AnimationFactory` per BAM, cached forever | host: parsed-BAM + decoded-cycle caches, cleared on area change |

## C. Draw sequence (`Map::DrawMap`, `Map.cpp:920–1202`)

| # | GemRB | grb-js now | Verdict |
|---|---|---|---|
| 1 | background override / `DrawOverlays` terrain + water (animated, tinted) | baked floor; **water recomposed at 15 fps** (new) ; base tile anims (non-water) static | Partial |
| 2 | target reticles under actors | not drawn | Gap |
| 3 | wall stencil rebuilt on viewport change | painter-style wall re-blit per overlapping wall per frame | Approximation |
| 4 | background area animations first (`GetHeight()==ANI_PRI_BACKGROUND`) | same key trick (`y + getHeight()`), sorts first | OK |
| 5 | `DrawHighlightables` outlines | drawn before entity pass | OK |
| 6 | entity loop: actors (explored **and** visible, or bird/dead), piles last, area anims (STENCIL_GREEN), VVCs, projectiles, particles | actors previously drawn regardless of visibility ⇒ **explored-but-unseen enemies showed through the 55 % fog**; **fixed + verified in the browser 2026-11-18** (AR0602: an actor in view with `isVisible=false, explored=false` is skipped; visible ones draw) (visibility gate, `Map.cpp:1048–1056`). Piles drawn before entities. Particles absent | Fixed / Gap |
| 6a | selection circle drawn under the sprite inside `Actor::Draw` (`Actor.cpp:8726–8742`) | was drawn **after fog, on top of sprites**; **fixed now** (in the depth slot, under the sprite) | Fixed |
| 6b | per-actor lightmap tint (`GetLighting`) | **done 2026-11-18** (actors); engine now loads the `LM` lightmap into `TileProps` (`GetLighting` previously returned black everywhere) | Fixed |
| 6c | selected/hovered actor shows through walls (STENCIL_ALPHA) | 50 % redraw approximation | Approx |
| 7 | weather particles | absent | Gap |
| 8 | debug overlays | HUD dots | OK |
| 9 | fog (BLENDED) | cached offscreen layer | Deviation (perf), same output |
| 10 | overhead text after fog | DOM labels | OK |
| — | timestop `GREY`, dream `SEPIA` over terrain+sprites | **done + verified in the browser 2026-11-18** (grey via forced timestop; sepia via forcing `AF_DREAM` on AR0604): one canvas `grayscale/sepia` filter pass while active (caster/immune exemption not modelled) | Fixed (approx) |

## D. Party start / arrival (see decisions 2026-11-18)

- Campaign start: `Game::InitActorPos` (`Game.cpp:393–431`) via `start.2da`/`startpos.2da`
  per party slot — ported (`eng.game.initActorPos`).
- Area travel: `Map::UseExit → MoveToNewArea → LeaveArea → MoveBetweenAreasCore`
  (`Map.cpp:357–392`, `258–354`; `GSUtils.cpp:1382–1411`): entrance ±32 px by facing, else
  a direction-flag edge (`UseExit` passes direction **0** ⇒ the "invalid direction" branch,
  bottom-right corner, then `AdjustPosition` spirals to passable ground); each member
  `SetPosition(pos, jump=true)`. All ported in the engine; the host's debug placement now
  calls the same path (it previously used the raw setter and skipped the adjust).

## E. Prioritised actions

1. Reorder `importArea` to GemRB's object order; populate `Map.locals` and automap notes (A1, A2).
2. Single wall-geometry build (A3).
3. Lightmap tint on sprites; timestop/dream tints (C-6b, C-last).
4. Piles in the painter pass after actors; target reticles (C-2, C-6).
5. Night tileset + `AT_EXTENDED_NIGHT` (A day/night).
6. Real stencil/dither (C-3, C-6c).

## F. Actor::Draw detail check (`Actor.cpp:8670–8850`, re-read 2026-11-18)

| Rule | GemRB | grb-js |
|---|---|---|
| gates | return if `!IF_VISIBLE`, `deadArea` mismatch, `IE_AVATARREMOVAL`, off-viewport (`:8672–8689`) | **done** (visible/avatar-removal; deadArea not modelled) |
| alpha | `255 − IE_TRANSLUCENT`; enemy+invisible ⇒ hidden; BLUR ⇒ 160 (`:8691–8707`) | **done** |
| order inside one actor | attached VVCs `YOffset<0` → ground circle (`ShouldDrawCircle`) → mirror/blur copies behind → shadow part → body parts in `GetZOrder` order → blur/mirror copies in front → VVCs `YOffset≥0` | VVC under → circle → body → VVC over **done**; mirror images, blur copies, shadow part, weapon/shield/helmet parts (equipment layers) **missing** — the host draws the single body BAM |
| tints | `baseTint`=lightmap, `tint`=baseTint×global tint; translucency into `tint.a` | lightmap + global multiply + alpha **done** |
| wall interplay | stencil flags per object (STENCIL_RED/ALPHA/BLUE/GREEN) | approximation (see C-3, C-6c) |
| circle visibility | `ShouldDrawCircle` (visibility, cutscene, feedback mode, `Actor.cpp:8493–8548`) | drawn for every selected actor |
| VVC flags | `TRANSPARENT`→HALFTRANS, `SEPIA`, `TINT`→COLOR_MOD+ALPHA_MOD, `BLENDED`→ONE_MINUS_DST (`ScriptedAnimation.cpp:599–613`) | HALFTRANS (alpha .5) and BLENDED (`screen`) **done**; SEPIA/TINT missing |

Painter order, queue membership and pile rules: [`rendering-order.md`](./rendering-order.md) (corrected).
