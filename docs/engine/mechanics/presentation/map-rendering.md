# Map loading, memory/caching, and the world draw (GemRB ground truth + grb-js gaps)

Dug once from `_blobs_/gemrb-master` on 2026-11-18 (cite paths relative to its
`gemrb/` dir). Complements [`draw-order.md`](draw-order.md) (layer stack,
depth keys, actor draw parts) — this spec adds what that one lacks: **how an area is
loaded and kept in memory, how terrain is drawn, how walls occlude (stencils, not
painter sorting), lighting, transparency/blend flags, and animated map parts** — and
lists every gap in the web host (`apps/game/main.js`, `AreaView.js`).

## 1. Area load and lifetime

- **One area resident at a time.** `#define MAX_MAPS_LOADED 1` (`core/Game.cpp:67`).
  `Game::UpdateScripts` calls `DelMap(i, false)` for every map when more than one is
  loaded (`Game.cpp:1636–1641`). `DelMap` refuses the current map (`Game.cpp:755`),
  keeps a master area, and refuses if `!map->CanFree()` (live actors/combat)
  (`Game.cpp:764–780`); otherwise `PurgeArea`, `core->SwapoutArea` (serializes the
  area back to the save cache via `PutArea`, `Interface.cpp:3740–3785`; `AF_NOSAVE`
  areas are dropped) and `delete`.
- **Load** = `Game::LoadMap` (`Game.cpp:855–900`): extract ARE from the save
  (`saveGameAREExtractor`), `GetImporter<MapMgr>(IE_ARE_CLASS_ID)`,
  `mM->GetMap(resRef, IsDay())` (`AREImporter.cpp:~1465`: `new Map(tm,
MakeTileProps(tm, WEDResRef, day_or_night), searchmapSprite)`), `AddMap`,
  re-add party members, `PlacePersistents`, `InitActors`. Fully **synchronous** with a
  load-screen; there is no streaming and no partial area.
- **Tileset**: `WEDImporter::GetTileMap` (`WEDImporter.cpp:151–190`) → `AddOverlay` per
  overlay (`:76–148`): overlay 0 is the base; overlays 1.. are loaded only if the base
  layer's tile `om` bits reference them (`usedoverlays`), each as a `TileOverlay` of
  `Tile`s; a rain twin list exists for weather. The TIS file is opened per overlay.
- **BAM factory identity**: `GameData::GetFactoryResource` first looks up the
  case-insensitive resource name and class in its single `Factory`; it creates
  and registers an `AnimationFactory` only on a miss (`GameData.cpp:310–328`,
  `Factory.cpp:14–28`). Its frame rate comes from `Interface::GetAnimationFPS`
  (`AnimationFactory.cpp:15–23`, `Interface.cpp:4244–4257`). Boot's cache
  facade delegates to that same factory after GameData is installed, so GUI,
  animation and direct resource callers share the actual sprites and clock.
- **Day/night**: `GetMap(resRef, IsDay())` picks the night tileset/lightmap/searchmap
  (`xxxxN` names) at load time — `MakeTileProps` (`AREImporter.cpp:192–268`) loads the
  lightmap `LM` / searchmap `SR` / height-map images into one `TileProps` pixel
  grid (one cell = 16×12 world px). When the area becomes current,
  `Game::GetMap(name, change=true)` calls `area->ChangeMap(IsDay())` (`Game.cpp:700–701`,
  "change the tileset if needed") — that is the day↔night tileset swap point.

## 2. Terrain storage: sprites per 64×64 tile, nothing pre-baked

- `TISImporter::GetTile(indexes, secondary)` (`TISImporter.cpp:56–82`) builds one
  `Tile` = an `Animation` of the tile's frame indices at `ANI_DEFAULT_FRAMERATE`
  (15 fps) with `gameAnimation = true` (stops when the game is paused) and
  `frameIdx = 0` ("turning crystal in ar3202 requires animations synced"), plus an
  optional **secondary** animation (`anim[1]`: the door's alternate art or the
  overlay blend mask).
- Each frame is a `Sprite2D`: **paletted 8-bit 64×64** (4096 B + 1 KB palette,
  `GetTilePaletted` `:134–205`) or, for EE PVRZ tilesets, a 64×64 ARGB (16 KB) copied
  out of a page that is cached only for the last page used (`lastPVRZ`, `:100–128`).
  A colorkey (`ColorGreen`) marks transparent pixels; BG2 AR1700 has a bad-data
  workaround (`ckTest`). Missing tiles (PST AR0609/AR0612) get one shared `badTile`.
- **Net memory**: ≈ 5 KB per distinct tile, _shared_ by identical tile indices —
  a 100×75-tile area ≈ 7500 cells but only the distinct tile set is stored. The
  engine never holds the 6400×4800 RGBA image that grb-js bakes (≈ 120 MB, ×2 with the
  host's `floorCanvas`).

## 3. Terrain draw (`TileOverlay::Draw`, `core/TileOverlay.cpp:20–95`)

Per frame, only tiles intersecting the viewport (`sx = vp.x/64 … dy`,
`:22–25`):

1. `Point p = (x*64, y*64) − viewport.origin`.
2. `BlitGameSprite(tile.GetAnimation()->NextFrame(), p, flags, tint)`
   — `GetAnimation()` returns `anim[tileIndex]` if set else `anim[0]`. **`NextFrame()`
   advances the tile animation every draw**, so water/lava/crystal tiles animate at
   15 fps wall-time (`Animation.cpp:71–121`).
3. If the tile has overlay bits (`tile.om`) and `tileIndex == 0`: for each used overlay
   `z ≥ 1` (mask `2,4,8…`) `DrawOverlay` (`:50–95`): overlay tile drawn
   **`HALFTRANS` when `GFFlags::LAYERED_WATER_TILES`** (BG2/IWD2; plain on BG1), then a
   second blit with `BLENDED` of either `tile.anim[1]` (layered feature: the blend mask)
   or the base tile again (BG1).
4. `flags`: `GREY` during timestop, `SEPIA` if `AF_DREAM` (`Map.cpp:962–970`); an EE
   pause sets the same `timestop` locally first (`:929–932`), so paused EE areas take `GREY`
   too — see [rendering.md](rendering.md#grey-and-sepia-pause-time-stop-dreams) for the
   32-bit-sprite deviation that follows from it;
   `COLOR_MOD` + `Game::GetGlobalTint()` when a day/night/dream tint is active (`:29–35`).
   Terrain is **lit only by the global tint** — the lightmap does not tint terrain
   (art is pre-lit).
5. Door tiles: `Door::ToggleTiles` writes `overlay->tiles[tile].tileIndex = state`
   (`Door.cpp:103–119`, also from `SetNewOverlay` `:304–307`); `Tile::GetAnimation()`
   then returns `anim[tileIndex]`. No repaint logic — the next frame draws the other
   animation.

## 4. Wall occlusion: stencil buffer + dither, NOT painter redraw

GemRB never redraws terrain over actors. Strategy comment `Map.cpp:941–950`:

1. `WallsIntersectingRegion(viewport)` (`Map.cpp:1238–1290`): wall polygons are
   pre-bucketed into **640×480 world-px groups** (`wallGroups`, `WEDImporter.cpp:361+`);
   it returns two lists relative to a point — `first` = walls the point is _behind_
   (`WallPolygon::PointBehind`), `second` = in front. Disabled walls (`WF_DISABLED`,
   door-driven) are skipped unless `includeDisabled`.
2. `RedrawScreenStencil` (`:2336–2358`): a **screen-sized stencil buffer** `wallStencil`
   is cleared and every viewport wall polygon is rasterized into it (`DrawStencil`
   `:2360–2390`): channel **R** = wall (0xFF opaque, 0x80 if `WF_DITHER`), **G** = same
   but only for `WF_COVERANIMS` walls, **B** = always 0xFF, **A** = always 0x80.
   Redrawn **only when the viewport changes** (`stencilViewport == vp` early-out,
   `:2338`) — not every frame.
3. Per drawn object `SetDrawingStencilForObject` (`:1305–1341`): bbox of the object
   (`DrawingRegion`) → walls it is behind/in front of. Only behind → shared
   `wallStencil`; **both behind and in front → a custom per-object stencil**
   (`CreateBuffer` + `DrawStencil(walls.first)`, cached per object in
   `objectStencils` as long as the bbox is still inside, `:1317–1335`).
4. Stencil flags returned by `SetDrawingStencilForScriptable` (`:1343–1392`):
   no wall behind → `NONE` (no stencil work, **birds `DNJ_BIRD` are never occluded**);
   else `STENCIL_DITHER` plus — `Always Dither` → `STENCIL_ALPHA`; dithering disabled →
   `STENCIL_BLUE` (hard cutoff); actor **selected or hovered (`Over`)** →
   `STENCIL_ALPHA` (the sprite shows _through_ the wall as a 50% dither — the "see your
   party behind buildings" effect); other actors → `STENCIL_RED` (occluded by the wall,
   dithered only where the wall pixel itself is `WF_DITHER`); containers likewise with
   `Highlight`.
5. Area animations: `STENCIL_GREEN` (only `WF_COVERANIMS` walls cover them) unless the
   animation has the `NoWall` flag (`:1394–1420`). VVC/spell animations and projectiles:
   `STENCIL_BLUE` when dithering is on else `STENCIL_RED`, anchored at
   `Pos + offsets − ZOffset` (`:1422–1470`); particles are never stenciled
   ("in the original these were always drawn", `Map.cpp:1135`).
6. WED wall polygon flags: `WF_BASELINE 1`, `WF_HOVER 4`, `WF_COVERANIMS 8`,
   `WF_DISABLED 0x80` (`Polygon.h:53–60`); `WF_DITHER` per-wall dither
   (`WEDImporter.cpp:311–331` strips/derives baseline vs hover).

## 5. Lighting tint (per object, from the lightmap)

`Map::GetLighting(p)` (`Map.cpp:2288–2292`) = `tileProps.QueryLighting(SearchmapPoint)`
= the lightmap `LM` palette color at the object's searchmap cell (`TileProps.cpp:113–122`).
`NavmapPoint` is a world-pixel `Point` (`Scriptable.h:104`), so the conversion must use
`SearchmapPoint(p)` and divide by 16×12 (`Region.h:92–117`). The numeric
`SearchmapPoint(x, y)` overload already denotes tile coordinates; feeding it `p.x, p.y`
skips the conversion, usually queries outside the map and selects default lighting index 0. With the usual black index-0 palette entry this renders every actor as an opaque black
silhouette. `Map::GetHeight` and `Map::WhichEdge` perform the same conversion.
Applied as a `COLOR_MOD` tint, then `Game::ApplyGlobalTint` (multiplies/replaces with
the day/night/dream tint, `Game.cpp:2227–2239`):

- Actors: `baseTint = area->GetLighting(actor->Pos)` → `actor->Draw(vp, baseTint, tint,
flags|BLENDED)` (`Map.cpp:1062–1065`).
- Piles `:1086`, scripted VVC `:1108` (`tint.a = 255`), projectiles (`Projectile.cpp`,
  already ported in `Projectile.js:1475`), area animations **only when `NoShadow`**
  (`:999–1002`; otherwise white tint).
- Terrain: global tint only (§3.4).

The JS area loader logs an error when `LM`/`LN` is missing or decodes without a
palette; it does not silently accept unusable actor lighting. The black
`TileProps::QueryLighting` fallback itself remains upstream-faithful
(`TileProps.cpp:113–122`). GemRB's area importer rejects a missing lightmap outright
(`AREImporter.cpp:202–205`).

## 6. Animated map parts (`AreaAnimation`, `core/AreaAnimation.cpp`)

- Source: ARE animation records → `AreaAnimation` with `BAM`, `sequence` (cycle),
  `frame`, `flags`, `height`, `transparency`, `appearance` (schedule bitmask),
  `startFrameRange`, `skipcycle`, `PaletteRef`.
- `InitAnimation` (`:52–112`): `GetFactoryResourceAs<AnimationFactory>(BAM)` — the BAM
  is loaded **once and cached in `GameData::factory`** (§7). Each cycle becomes an
  `Animation` (`AllCycles` flag → all cycles stacked, else only `sequence`),
  `gameAnimation = true` (freezes under pause), `SetFrame(frame)`, `Mirror` flag
  → `MirrorAnimation(MIRRORX)`, optional `Palette` flag → `gamedata->GetPalette(ref)`
  (cached in `PaletteCache`).
- **Schedule + visibility**: `Schedule(gametime)` = `Active` flag && `GemRB::Schedule(appearance,
gametime)` (hour bitmask) (`:116–123`). `GetNextAreaAnimation` (`Map.cpp:811–`) skips
  unscheduled animations and also requires the drawing region's vertices (and, for big
  ones, midpoints) to be explored/visible, "to avoid sudden appearances".
- **Height / order**: `GetHeight()` = `ANI_PRI_BACKGROUND (-9999)` when `Background`
  flag, else `height` (`:125–128`). Background animations draw first, before outlines
  and actors (`Map.cpp:1013–1019`); the rest sort into the entity pass with key
  `Pos.y + height` (`draw-order.md`).
- **Draw** (`:150–170`): `transparency ≠ 0` → `tint.a = 255 − transparency` +
  `ALPHA_MOD`; `BlendBlack` flag → **`ONE_MINUS_DST`** (`dst + src·(1−dst)`, the
  canvas `screen` op, `SDL20Video.cpp:48–50`) — _not_ additive/`lighter`; each cycle
  blitted with `BlitGameSpriteWithPalette` at `Pos − viewport.origin`;
  `COLOR_MOD | BLENDED` always; `GREY` in timestop.
- **Update** (`:172–185`): `NextFrame()` on the first cycle (or `GetSyncedNextFrame`
  against `masterAreaAnimation` for `Sync` animations — the first `Sync` anim drawn
  becomes the master), other cycles follow the first if `Sync`.
- Update happens **in the draw** (`DrawAreaAnimation` calls `Draw` then `Update`,
  `Map.cpp:990–1010`) — only animations in the viewport tick, wall-time clocked.
- `DrawingRegion()` = union of cycle `animArea` offset by `Pos` — used for stencil
  and culling.

## 7. Resource caching (what is cached, what is not)

- `ResourceManager` hands out `DataStream`s (decompressed BIF entries); importers parse
  per request. Parsed-object caches live in `GameData` (`core/GameData.h:235–238`):
  `ItemCache`, `SpellCache` (refcounted `ResRefRCCache`, freed when unreferenced),
  `EffectCache`, `PaletteCache`; **`factory`** (`Factory`) caches `AnimationFactory`
  (BAM) and image factories forever — `GetFactoryResource` returns
  `factory.GetFactoryObject` on hit (`GameData.cpp:310–349`).
  `GetBAMSprite`/`GetAnySprite` ("not cached", `GameData.h:159`) re-fetch frames from
  the cached factory.
- **BAM = parsed once, decoded lazily per frame** by the factory, with a `Sprite2D`
  paletted (indexed, 1 B/px) — body animations swap _palettes_, not pixels, so
  recolouring is free and no per-actor bitmap exists.
- Stores/items/spells/effects: refcount/lifetime caches; areas: §1; creature actors
  live inside the Map and die with it. No LRU for sprites; **peak memory = one area +
  the factory set it touched**.
- The Cache template is a refcounted map (`Cache.h:27–86`); terrain tiles are not
  cached through it (they live in the `Map`'s `TileMap`, freed with the area).

## 8. grb-js gaps (host/engine vs the above)

Ordered by player-visible impact; each is a candidate port item (do not bury in a
generic "rendering" task):

| #   | Gap                                                                                                                                                                                                            | GemRB                                                                                                                                                                        | grb-js now                                                                                                                                                           | Cost                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Wall stencil + dither** (partial 2026-11-18: selected/hovered actors covered by a wall are redrawn at 50% alpha — approximates STENCIL_ALPHA)                                                                | stencil buffer, STENCIL_RED/ALPHA/GREEN/BLUE, selected/hovered actors dither through walls (§4)                                                                              | painter-order re-blit of the floor clipped to wall polygons (`drawWall`); no dither, no `WF_COVERANIMS`/`NoWall` split, no custom per-object stencil; birds occluded | design: per-frame mask canvas + `destination-out`/composite; moderate                                                                    |
| 2   | **Lightmap tint on sprites** (**done 2026-11-18** for actors: `LM` bmp now loaded into `TileProps` lighting; host multiplies a cached tinted bitmap; piles/NoShadow anims/projectiles still untinted)          | `GetLighting(Pos)` COLOR_MOD on actors/piles/NoShadow anims (§5)                                                                                                             | engine has `Map.getLighting`; host draws actors untinted                                                                                                             | small: multiply-tint per sprite (needs a tinted-bitmap cache or `filter`)                                                                |
| 3   | **Animated terrain tiles**                                                                                                                                                                                     | tile `Animation` NextFrame at 15 fps (§3)                                                                                                                                    | floor baked at frame 0 (`AreaView.js` header); water/lava/crystal static                                                                                             | needs per-animated-tile redraw into the floor canvas (dirty-rect), cheap if only animated tiles                                          |
| 4   | **Day/night tileset**                                                                                                                                                                                          | `GetMap(…, IsDay())` night TIS/LM/SR; swap on dusk                                                                                                                           | **load path done 2026-11-18** (`composeAreaView({night})`, fallback to day); live swap on dusk still missing; untestable on the demo (no night files)                | rebake on time change                                                                                                                    |
| 5   | **Memory shape**                                                                                                                                                                                               | ≈5 KB/distinct tile paletted; one area resident                                                                                                                              | RGBA bake ≈120 MB for big areas, ×2 (`area.canvas` + `floorCanvas`), `preparedViews` is an unbounded `Map` (every visited area kept)                                 | evict to MAX 1–2 views; free `area.canvas.data` after upload; or tile-sprite store                                                       |
| 6   | **Area animation fidelity**                                                                                                                                                                                    | `transparency` alpha, palette (`PaletteRef`), `Sync` master, `AllCycles`, `NoShadow` lighting, hour `appearance` schedule, explored/visible gating, only-in-viewport ticking | frame + Mirror + BlendBlack only; BlendBlack was `lighter` (fixed to `screen` 2026-11-18); no alpha/palette/sync/schedule check in host                              | small each                                                                                                                               |
| 7   | **Timestop GREY / dream SEPIA**                                                                                                                                                                                | terrain + sprites tinted `GREY`/`SEPIA` (§3.4)                                                                                                                               | none                                                                                                                                                                 | small: canvas filter on world pass                                                                                                       |
| 8   | **HALFTRANS water**                                                                                                                                                                                            | overlays ≥1 half-alpha on BG2                                                                                                                                                | baked at `OVERLAY_ALPHA 0.5` (correct, but static)                                                                                                                   | —                                                                                                                                        |
| 9   | **Fog draw**                                                                                                                                                                                                   | per-frame cell walk (same as GemRB; GemRB does it in C++ with a GPU quad batch)                                                                                              | per-cell `fillRect` + BAM border blits each frame, allocates `FogPoint` per cell                                                                                     | **Done 2026-11-18:** offscreen fog layer rebuilt only when the camera cell window or an FNV hash of the explored/visible bitmaps changes |
| 10  | **Actor sprite cache**                                                                                                                                                                                         | paletted frames from the cached `AnimationFactory`; recolour via palette                                                                                                     | decoded RGBA ImageBitmaps per (animId,colors,cycle) — fixed 2026-11-18 to be shared across orientation/actors, but still a bitmap per colour variant                 | acceptable; palette-swap shader is the GemRB-faithful path (WebGL)                                                                       |
| 11  | **Wall redraw cost**                                                                                                                                                                                           | stencil rebuilt only on viewport change                                                                                                                                      | one `clip()` + floor blit per overlapping wall per frame (culled to sprite footprints 2026-11-18)                                                                    | superseded by #1                                                                                                                         |
| 12  | **Pile draw order + ground icons** (icons done 2026-11-18: up to 3 item `GroundIcon` BAMs, cycle 0 frame 0, outline = palette index 1 shown only when highlighted — Container.cpp:45–131; order fixed earlier) | piles drawn after actors, except corpse in the way (`Map.cpp:125–131`)                                                                                                       | piles drawn before the entity pass                                                                                                                                   | small: add `pile` kind to `painterOrder`                                                                                                 |

### What the host does _right_ already

- Viewport-culled terrain blit, camera clamp, centered start (§ "Viewport" in rendering-order).
- Depth key `Pos.y`, area-animation key `Pos.y + height`, Display/RunScripts queue merge.
- Wall polygons from WED with baseline/hover flags; `WallsIntersectingRegion`-style
  culling (engine `Map.js` `setWallGeometry`/`behindWall`) — the **data** is ported, the
  **render** is the approximation in gap 1.
- `ONE_MINUS_DST` for VVC (`screen`), global tint multiply, per-actor draw-state update
  before draw, wall-time animation clocks.

## Map accessor + dump law (round 1224, verified)

**GetProjectileCount (Map.cpp:891–895)** — sets the iterator to `begin()` and
returns `projectiles.size()`; JS resets `iter.value`/`iter.index` to 0.

**GetEntrance (Map.cpp:2566–2574)** — linear name scan with **case-insensitive**
`ieVariable ==` (JS `variableEquals`; r1224 bug fix — was strict `===`, which
forked ARE entrance lookups like `"Exit0602"` vs stored `exit0602`). Index
overload `GetEntrance(int i)` (Map.h:505) reads the slot directly.
`GetEntranceCount` = entrances.size (Map.h:506).

**GetSpawn (Map.cpp:3121–3129)** — same case-insensitive name scan over spawns;
`GetSpawnCount` (Map.h:587). `GetSpawnRadius (:3131–3139)` = first spawn strictly
inside the radius.

**RandomWalk (Map.cpp:2696–2699)** — delegates
`PathFinder::CalculateRandomWalkPoint(tileProps, s, circleSize, radius,
caller ? caller->GetSpeed() : 0, outStep)`; step time comes from
`gamedata->GetStepTime()` (JS DI seam `Map.getStepTime`). Law
(PathFinder.cpp:169–210): zero speed → false; random 16-way deltas
(dxRand/dyRand × 3) normalized in **tile space** (an 16×12-tile step covers equal
ground, PathFinder.cpp:613–637 `STEP_RADIUS=2`, cap scale ≤ 1) then
`ceil/copysign` so a step is ≥ 1 px; wander while inside
`radius²·SEARCHMAP_TILE_DIAGONAL²` (=20², Region.h:90), re-roll on blocked ahead
with give-up after 16 tries (:177–186); retreat while the next cell isn't
PASSABLE|ACTOR (:190–194); clamp result to navmap (1,1)..(w−1,h−1) origins and
`orient = GetOrient(s, p)` (:201–202). JS marked additions: zero-stepTime →
false (upstream would loop with zero deltas) and a retreat cap on a fully
blocked ray.

**Dump (Map.cpp:2640–2669)** — DEBUG one-shot: `Debugdump of Area <script>`,
`Scripts:` line (slot name or `<none>`), Global ID, OutDoor/Day/Night/Extended
night/Weather Yes/No from AreaType, `Area Type: AreaType & (AT_CITY|AT_FOREST|
AT_DUNGEON)` numeric (:2655), `Can rest:` via `GetGame()->CanPartyRest(
RestChecks::Area)` (:2656), projectile count; actors listed only when requested
and only `ValidTarget(GA_NO_DEAD|GA_NO_UNSCHEDULED)` (:2662–2665) as
`Actor: Name (GlobalID ScriptName) at Pos`.

Pinned in `packages/engine/test/map-verify.test.js` (5 tests).
