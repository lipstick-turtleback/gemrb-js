# Map loading, memory/caching, and the world draw (GemRB ground truth, and where the port differs)

[Draw-call harness](../../test/presentation/map-rendering.test.js) · [Stencil branch law](../../test/presentation/map-rendering.stencil.test.js) · [Draw order](draw-order.md) · [Specification](../index.md)

Dug once from `_refs_/gemrb-master` on 2026-11-18 (cite paths relative to its
`gemrb/` dir), re-derived against the oracle 2026-11-19. Complements
[`draw-order.md`](draw-order.md) (layer stack,
depth keys, actor draw parts) — this spec adds what that one lacks: **how an area is
loaded and kept in memory, how terrain is drawn, how walls occlude (stencils, not
painter sorting), lighting, transparency/blend flags, and animated map parts** — and
records what the engine does at each point and what is still unpinned in
`apps/game` (`packages/engine/src/core/Video/AreaView.js` holds the area load). §9 says
which of these laws a headless recording driver can prove and which need a device.

## 1. Area load and lifetime

- **One area resident at a time.** `#define MAX_MAPS_LOADED 1` (`core/Game.cpp:67`).
  `Game::UpdateScripts` calls `DelMap(i, false)` for every map when more than one is
  loaded (`Game.cpp:1640–1645`). `DelMap` refuses the current map (`Game.cpp:758`),
  keeps a master area, and refuses if `!map->CanFree()` (live actors/combat)
  (`Game.cpp:767–770` for the `MAX_MAPS_LOADED` early-out, `:782–786` for `CanFree`);
  otherwise `PurgeArea`, `core->SwapoutArea` (serializes the
  area back to the save cache via `PutArea`, `Interface.cpp:3737–3776`; `AF_NOSAVE`
  areas are dropped) and `delete`.
- **Load** = `Game::LoadMap` (`Game.cpp:850–907`): extract ARE from the save
  (`saveGameAREExtractor`), `GetImporter<MapMgr>(IE_ARE_CLASS_ID)`,
  `mM->GetMap(resRef, IsDay())` (`AREImporter.cpp:1457`: `new Map(tm,
MakeTileProps(tm, WEDResRef, day_or_night), searchmapSprite)`), `AddMap`,
  re-add party members, `PlacePersistents`, `InitActors`. Fully **synchronous** with a
  load-screen; there is no streaming and no partial area.
- **Tileset**: `WEDImporter::GetTileMap` (`WEDImporter.cpp:155–194`) → `AddOverlay` per
  overlay (`:76–152`): overlay 0 is the base; overlays 1.. are loaded only if the base
  layer's tile `om` bits reference them (`usedoverlays`), each as a `TileOverlay` of
  `Tile`s; a rain twin list exists for weather. The TIS file is opened per overlay.
- **BAM factory identity**: `GameData::GetFactoryResource` first looks up the
  case-insensitive resource name and class in its single `Factory`; it creates
  and registers an `AnimationFactory` only on a miss (`GameData.cpp:310–328`,
  `Factory.cpp:14–28`). Its frame rate comes from `Interface::GetAnimationFPS`
  (`AnimationFactory.cpp:15–23`, `Interface.cpp:4242–4255`). Boot's cache
  facade delegates to that same factory after GameData is installed, so GUI,
  animation and direct resource callers share the actual sprites and clock.
- **Day/night**: `GetMap(resRef, IsDay())` is forced to **day** unless the area has
  `AT_EXTENDED_NIGHT` (`AREImporter.cpp:1426–1427`). The night variant is not a
  different ARE: `MakeTileProps` (`AREImporter.cpp:183–259`) opens the night lightmap
  `LN` instead of `LM` (`:188–195`, and throws "No lightmap available." when neither
  exists) and the minimap gets a `WEDResRef + "N"` name (`:1444–1450`); the night
  **tileset** comes from `AREImporter::ChangeMap`, which re-opens `WEDResRef + "N"` and
  swaps the overlays in place (`:361–385`). `MakeTileProps` also loads the searchmap
  `SR` / height-map images into one `TileProps` pixel grid (one cell = 16×12 world px).
  When the area becomes current, `Game::GetMap(name, change=true)` calls
  `area->ChangeMap(IsDay())` (`Game.cpp:703–704`, "change the tileset if needed") —
  `Map::ChangeMap` (`Map.cpp:3442–3458`) is the day↔night swap point and returns
  `false` early for a non-extended-night area; an unreadable night lightmap falls back
  to day with a warning.

## 2. Terrain storage: sprites per 64×64 tile, nothing pre-baked

- `TISImporter::GetTile(indexes, secondary)` (`TISImporter.cpp:54–79`) builds one
  `Tile` = an `Animation` of the tile's frame indices at `ANI_DEFAULT_FRAMERATE`
  (15 fps, `Animation.h:19`) with `gameAnimation = true` (stops when the game is paused) and
  `frameIdx = 0` ("turning crystal in ar3202 requires animations synced"), plus an
  optional **secondary** animation (`anim[1]`: the door's alternate art or the
  overlay blend mask). Only the primary animation gets those two flags.
- Each frame is a `Sprite2D`: **paletted 8-bit 64×64** (4096 B + 1 KB palette,
  `GetTilePaletted` `:144–207`) or, for EE PVRZ tilesets, a 64×64 ARGB (16 KB) copied
  out of a page that is cached only for the last page used (`GetTilePVR` `:87–127`,
  `lastPVRZ` `:110–125`). A tile whose page the install lacks, or whose 64×64 region leaves its page, stays the zero-filled,
  transparent image. `PVRZImporter::GetSprite2D` logs "Out-of-bounds access" for the second
  case (`PVRZImporter.cpp:107–110`), and `Blit` returns (`:125–128`). The port does the same,
  logging once per tile (EE-RES-3). It used to throw and lose the whole tileset; no shipped EE
  tile hits that path.
  Port deviation (rule 25; BLACKTILE-1): page `0xFFFFFFFF` is a tile that is all black
  (NearInfinity, `TisV2Decoder.java:233–242`), and the port draws it as an opaque black one, a
  single picture for the whole tileset. Upstream leaves it transparent too. The world's buffer
  starts transparent, and adding light to a transparent pixel does not make it opaque, so a
  flame or a cloud disappeared along the edges of such tiles. 281 of 400 area maps have some
  ([census §5](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-resource-census-2026-12-14.md)).
  A colorkey (`ColorGreen`) marks transparent pixels; BG2 AR1700 has a bad-data
  workaround (`ckTest`). Missing tiles (PST AR0609/AR0612) get one shared `badTile`.
- **Net memory**: ≈ 5 KB per distinct tile, _shared_ by identical tile indices —
  a 100×75-tile area ≈ 7500 cells but only the distinct tile set is stored. The
  engine never holds the 6400×4800 RGBA image that GemRB.js bakes (≈ 120 MB, one
  `RgbaSurface` per composed view — `AreaView.js:334`; there is no second floor
  canvas, see gap 5 in §8).

## 3. Terrain draw (`TileOverlay::Draw`, `core/TileOverlay.cpp:21–61`, `DrawOverlay` `:63–93`)

Per frame, only tiles intersecting the viewport (`sx = vp.x/64 … dy`,
`:23–27`):

1. `Point p = (x*64, y*64) − viewport.origin` (`:45`).
2. `BlitGameSprite(tile.GetAnimation()->NextFrame(), p, flags, tint)` (`:47`)
   — `GetAnimation()` returns `anim[tileIndex]` if set else `anim[0]`. **`NextFrame()`
   advances the tile animation every draw**, so water/lava/crystal tiles animate at
   15 fps wall-time (`Animation.cpp:71–124`).
3. If the tile has overlay bits (`tile.om`) and `tileIndex == 0`: for each used overlay
   `z ≥ 1` (mask `2,4,8…`) `DrawOverlay` (`:49–58`, body `:63–96`): overlay tile drawn
   **`HALFTRANS` when `GFFlags::LAYERED_WATER_TILES`** (`:75–79`; "all but BG1",
   `globals.h:118`; the feature name string is `Interface.cpp:1483`), then a
   second blit with `BLENDED` of either `tile.anim[1]` (layered feature: the blend mask)
   or the base tile again (BG1).
4. `flags`: `GREY` during timestop, `SEPIA` if `AF_DREAM` (`Map.cpp:948–952`); an EE
   pause sets the same `timestop` locally first (`:910–914`), so paused EE areas take `GREY`
   too — see [rendering.md](rendering.md#grey-and-sepia-pause-time-stop-dreams) for the
   32-bit-sprite deviation that follows from it;
   `COLOR_MOD` + `Game::GetGlobalTint()` when a day/night/dream tint is active (`:29–35`).
   Terrain is **lit only by the global tint** — the lightmap does not tint terrain
   (art is pre-lit). When no tint is active the tint argument is a default (`0,0,0,0`)
   `Color` that the driver must ignore, because `COLOR_MOD` is unset.
5. Door tiles: `Door::ToggleTiles` writes `overlay->tiles[tile].tileIndex = state`
   (`Door.cpp:103–123`, also from `SetNewOverlay` `:304–307`), where `state` is the WED
   header's `closedIndex` or its complement — not necessarily 0/1; `Tile::GetAnimation()`
   then returns `anim[tileIndex]`. No repaint logic — the next frame draws the other
   animation.

**Port deviation (EE water).** On BG2:EE PVRZ data the two tiles of a water cell swap
roles, and upstream's three-blit order (terrain, water `HALFTRANS`, mask `BLENDED`)
paints 64-pixel water squares over the terrain. The port composes such a cell instead
(`core/TileOverlay.js` `eeWaterCell`/`drawEEWaterOverlay`) whenever the frame is not
8-bit (`Bpp > 1`), the tile has a slot-1 animation and the `LAYERED_WATER_TILES` feature
is on; classic paletted tiles keep the upstream path above. The compose's law, its
upstream-vs-port pixel table and the recorded audit (WATER-1) live in
[rendering.md](rendering.md#area-tiles-and-water), which rule 25 makes the home — this
section owns only the classic order.
[`map-rendering.test.js`](../../test/presentation/map-rendering.test.js) pins the
upstream order, the BG1/both-BG2 split and the frame advance; the compose is pinned by
`tests/integration/sdl/r2334-ee-water-grey.test.js` and by
[`rendering.water.test.js`](../../test/presentation/rendering.water.test.js).

## 4. Wall occlusion: stencil buffer + dither, NOT painter redraw

GemRB never redraws terrain over actors. Strategy comment `Map.cpp:921–930` (its steps
3–5 still name an `animWallStencil`; the modern code has **one** screen stencil and
carries the cover-animations value in its **G** channel instead, §4.2):

1. `WallsIntersectingRegion(viewport)` (`Map.cpp:1220–1269`): wall polygons are
   pre-bucketed into **640×480 world-px groups** (`wallGroups`, `WEDImporter.cpp:368+`,
   `ceil(w/10) × ceil(2h/15)` buckets); it returns two lists relative to a point —
   `first` = walls the point is _behind_ (`WallPolygon::PointBehind`), `second` = in
   front. Upstream's locals are named the other way round (`infront` is `set.first`), so
   read the predicate, not the name. Disabled walls (`WF_DISABLED`, door-driven) are
   skipped unless `includeDisabled`.
2. `RedrawScreenStencil` (`:2336–2355`): a **screen-sized stencil buffer** `wallStencil`
   is cleared and every viewport wall polygon is rasterized into it (`DrawStencil`
   `:2350–2380`): channel **R** = wall (0xFF opaque, 0x80 if `WF_DITHER`), **G** = same
   but only for `WF_COVERANIMS` walls, **B** = always 0xFF, **A** = always 0x80.
   Redrawn **only when the viewport changes** (`stencilViewport == vp` early-out,
   `:2338`) — not every frame.
3. Per drawn object `SetDrawingStencilForObject` (`:1292–1341`): bbox of the object
   (`DrawingRegion`) → walls it is behind/in front of. Only behind → shared
   `wallStencil`; **both behind and in front → a custom per-object stencil**
   (`CreateBuffer` + `DrawStencil(walls.first)`, cached per object in
   `objectStencils` as long as the bbox is still inside, `:1317–1335`). Port deviation
   (CAGE-STENCIL-1): the cached buffer's origin, a screen position, follows the view. Upstream
   keeps the old one, so after a scroll a still creature looked its walls up in the wrong place.
   A buffer belongs to its owner: `VideoBufferPtr` returns it to the driver when the owner goes
   (`Video.cpp:76–78`). JavaScript has no destructor, so `Map.forgetStencil` and `Map.releaseBuffers`
   say it. Port addition (STENCILFREE-1): upstream forgets only actors and containers. The port also
   forgets an effect that ended and a projectile that arrived, and gives everything back when the
   area or the game goes.
4. Stencil flags returned by `SetDrawingStencilForScriptable` (`:1343–1392`), in the
   C++ if/else order — the early-outs first, then `Always Dither` → `STENCIL_ALPHA`,
   then dithering disabled (`core->DitherSprites == false`) → `STENCIL_BLUE` (hard
   cutoff), and only then the per-type bit (`:1368–1391`):
   no wall behind → `NONE` (no stencil work, **birds `DNJ_BIRD` are never occluded** —
   upstream tests `GetStat(IE_DONOTJUMP) & DNJ_BIRD`, `:1348`; the port needs both bits, below);
   else `STENCIL_DITHER` plus — actor **selected or hovered (`Over`)** →
   `STENCIL_ALPHA` (the sprite shows _through_ the wall as a 50% dither — the "see your
   party behind buildings" effect); other actors → `STENCIL_RED` (occluded by the wall,
   dithered only where the wall pixel itself is `WF_DITHER`); containers likewise with
   `Highlight`. A scriptable that is neither (`ST_DOOR`, `ST_TRIGGER`, …) leaves
   `STENCIL_DITHER` alone: no colour bit, so only the dithered wall pixels can hide it.
5. Area animations: `STENCIL_GREEN` (only `WF_COVERANIMS` walls cover them) unless the
   animation has the `NoWall` flag (`:1376–1396`); the anchor is `Pos + height`
   (`:1401–1402`). VVC/spell animations and projectiles use
   `STENCIL_BLUE` with dithering or `STENCIL_RED` without it. VVCs use
   `Pos + offsets − ZOffset`, lifted by `height` under `IE_VVC_HEIGHT`
   (`Map.cpp:1399–1420`). Projectiles use their ground position (FLIGHTWALL-1).
   Particles are never stenciled
   ("in the original these were always drawn", `Map.cpp:1117`).
6. WED wall polygon flags: `WF_BASELINE 1`, `WF_DITHER 2`, `WF_HOVER 4`,
   `WF_COVERANIMS 8`, `WF_DISABLED 0x80` (`Polygon.h:53–60`); `WF_DITHER` per-wall dither
   (`WEDImporter.cpp:318–338` strips/derives baseline vs hover). On PST
   (`GFFlags::PST_STATE_FLAGS`) the loader ORs `WF_COVERANIMS` into **every** wall
   (`:348–350`), so there all area animations are covered by walls — the per-game
   dispatch behind §4.5.

**Port deviation (the mask and the blend, WALLMASK-1).** Upstream's path without shaders
(`SDL20Video.cpp:402–433`) blends the sprite into a cleared scratchpad and the scratchpad onto the
screen. Near a wall that made see-through art weaker by its own alpha twice, `SRC` light squared
twice and `DST` light invisible, since it takes the color of what it lands on; and light that
blends by color was not hidden, because the mask took only alpha. The port copies the sprite as
it is, masks alpha, and for the three color blends the color too, and blends once, onto the screen.
A mask knows where its walls are (`VideoBuffer.covers`, filled by `drawStencil`), so a sprite that
meets none is drawn directly and looks the same. An explosion was then one object with one wall test,
so all its pieces took the long way when one wall stood in its circle: a frame of the Web fight cost
13.2 ms and now costs 4.3, with Incendiary Cloud 11.8 and 7.3.

Behind a wall everything shows at half strength, creatures and effects alike. For creatures that is
upstream's checkerboard (`BlitRGBA.glsl:54–56`) without the pattern. Upstream's shader hides effects
fully (`STENCIL_BLUE`); the port keeps them at half, like the creature they are on. None of the 337
areas of BG2:EE has a see-through wall (polygon flag 2).

**Projectile height and depth (FLIGHTWALL-1, rule 25).** The PRO height flag
sets a vertical offset (IESDP, PRO V1, behavior bit 1). The flying sprite is
drawn at `Pos.y − ZPos` (`Projectile.cpp:1976`), above its ground glow.
Upstream also subtracts that height before testing the WED baseline
(`Map.cpp:1431–1433`). That puts a projectile passing in front of the Docks
barrels behind their outline. The port passes `Pos` to the wall test
(`Polygon.cpp:347–358`), preserving occlusion on the far side.
See the [Docks strip](../../../../tests/pictures/approved/bg2-projectile-glow.webp)
and [both sides of the baseline](../../test/presentation/map-rendering.stencil.test.js).

**Port deviation (the pieces of an explosion, PIECEWALL-1).** Upstream asks once which walls stand in front of a projectile,
at its center (`Map.cpp:1431–1444`), and draws all pieces of the explosion with that mask. A cloud wide enough to pass a table
was cut along the table's outline, although its pieces there stood before the table. The port asks for each piece at
its own place, as it orders them (PIECEORDER-1). A mask of its own, for a piece between two walls, is kept while the piece is shown.
For the 64 pieces of Cloudkill in the troll keep these masks take 8 ms once, when it bursts; drawing the map takes as long as before, 1.7 ms.

**Port deviation (area-animation stencils).** `core/Map.js`
`setDrawingStencilForAreaAnimation` returns `NONE` by default even behind a wall
("animated map parts always draw over the static art", `decisions.md`); the upstream
`STENCIL_GREEN`/`NoWall` law runs only behind `services.honourCoverAnims`.
`map-rendering.stencil.test.js` pins both sides, and the scriptable branch order above.

**Port deviation (what a bird is, CAGE-DRAW-1).** Upstream tests `& DNJ_BIRD` in the stencil
early-out and in the painter pass's visibility test (`Map.cpp:1330`, `:1035`), so either bit
makes a bird. Opcode 184 writes its parameter into the same stat (`FXOpcodes.cpp:5513`), and the
game gives it to animals in cages with value 1, `DNJ_FIT`. They were drawn over their bars and
through the fog. IESDP and NearInfinity describe the opcode as placement in impassable areas
only, and `GameControl.cpp:1438` and `Actor.cpp:4342` compare with the whole value. The port
needs both bits at both sites. The jump rules still read the single bits. Pinned by
`packages/engine/test/map-stencil.test.js` and `map-rendering.test.js`.

## 5. Lighting tint (per object, from the lightmap)

The light **model** — `GetLightLevel`'s arithmetic, the day/night phase table and its tint
constants, dream tint, and the weather words and roll — has its own page:
[lighting.md](lighting.md). This section keeps the draw question: which light a draw call reads
and how the tint is applied.

`Map::GetLighting(p)` (`Map.cpp:2279–2283`) = `tileProps.QueryLighting(SearchmapPoint)`
= the lightmap `LM` palette color at the object's searchmap cell (`TileProps.cpp:113–122`).
`NavmapPoint` is a world-pixel `Point` (`Scriptable/Scriptable.h:104`), so the conversion
must use `SearchmapPoint(p)` and divide by 16×12 (`Region.h:88–99`, a slice: the tile constants and the `SearchmapPoint` conversion). The numeric
`SearchmapPoint(x, y)` overload already denotes tile coordinates; feeding it `p.x, p.y`
skips the conversion, usually queries outside the map and selects default lighting
index 0. With the usual black index-0 palette entry this renders every actor as an
opaque black silhouette. `Map::GetHeight` and `Map::WhichEdge` perform the same
conversion. `map-rendering.test.js` pins the query point for an actor at (100, 100):
the lightmap is asked about cell (6, 8), never about the pixel.
Applied as a `COLOR_MOD` tint, then the global tint (folded in by
[`Game::ApplyGlobalTint`](draw-order.md#global-tint-application-round-674-batch-297), which
[draw-order.md](draw-order.md) owns):

- Actors: `baseTint = area->GetLighting(actor->Pos)` → `actor->Draw(vp, baseTint, tint,
flags|BLENDED)` (`Map.cpp:1044–1047`). Inside, `Actor::DrawActorSprite` (`Actor.cpp:8368–8378`)
  makes two decisions the tint alone does not carry: a `tint.a == 0` actor is **not drawn at all**
  (`:8371`), and unless `anims->lockPalette` is set the flags gain `COLOR_MOD`, plus `ALPHA_MOD` when
  `tint.a < 255` — so an unlocked palette is always tinted, and a translucent light is alpha-modulated
  rather than halved. Both are pinned by `packages/engine/test/actor-drawsprite.test.js`.
- Piles `:1086`, scripted VVC `:1108` (`tint.a = 255`), projectiles (`Projectile.cpp`,
  already ported in `Projectile.js:1525`), area animations **only when `NoShadow`**
  (`:999–1002`; otherwise white tint).
- Terrain: global tint only (§3.4).

The JS area loader logs an error when `LM`/`LN` is missing or decodes without a
palette; it does not silently accept unusable actor lighting. What the light value _means_ —
the palette lookup, the black `propImage`-less fallback, the missing-`LM` load error and the
derived brightness — is [lighting.md §1](lighting.md#1-the-lightmap-colour-mapgetlighting)'s law.

## 6. Animated map parts (`AreaAnimation`, `core/AreaAnimation.cpp`)

- Source: ARE animation records → `AreaAnimation` with `BAM`, `sequence` (cycle),
  `frame`, `flags`, `height`, `transparency`, `appearance` (schedule bitmask),
  `startFrameRange`, `skipcycle`, `PaletteRef`.
- `InitAnimation` (`:51–105`): `GetFactoryResourceAs<AnimationFactory>(BAM)` — the BAM
  is loaded **once and cached in `GameData::factory`** (§7). Each cycle becomes an
  `Animation` (`AllCycles` flag → all cycles stacked, else only `sequence`),
  `gameAnimation = true` (freezes under pause), `SetFrame(frame)`, `Mirror` flag
  → `MirrorAnimation(MIRRORX)`, optional `Palette` flag → `gamedata->GetPalette(ref)`
  (cached in `PaletteCache`, `SetPalette` `:107–112`).
- **Schedule + visibility**: `Schedule(gametime)` = `Active` flag &&
  `GemRB::Schedule(appearance, gametime)` (hour bitmask) (`:114–122`).
  `GetNextAreaAnimation` (`Map.cpp:793–`) skips unscheduled animations and also
  requires the drawing region's vertices (and, for big ones, midpoints) to be
  explored/visible, "to avoid sudden appearances".
- **Height / order**: `GetHeight()` = `ANI_PRI_BACKGROUND (-9999)` when `Background`
  flag, else `height` (`:124–127`; the constant is `AreaAnimation.h:18`). Background
  animations draw first, before outlines and actors (`Map.cpp:996–1001`); the rest
  sort into the entity pass with key `Pos.y + height` (`draw-order.md`).
- **Draw** (`:144–162`): `transparency ≠ 0` → `tint.a = 255 − transparency` +
  `ALPHA_MOD` (`:146–148`), else `tint.a = 255` (`:149–151`); `BlendBlack` flag →
  **`ONE_MINUS_DST`** (`dst + src·(1−dst)`, the canvas `screen` op,
  `plugins/SDLVideo/SDL20Video.cpp:50–52`) — _not_ additive/`lighter`; each cycle
  blitted with `BlitGameSpriteWithPalette` at `Pos − viewport.origin` (`:159–163`).
  `COLOR_MOD | BLENDED` are added by the caller (`Map.cpp:975`), and `GREY` in
  timestop (`:977–979`) — `AreaAnimation::Draw` itself adds only the transparency and
  `BlendBlack` bits.
- **Update** (`:164–183`): `NextFrame()` on the first cycle (or `GetSyncedNextFrame`
  against `masterAreaAnimation` for `Sync` animations — the first `Sync` anim drawn
  becomes the master), other cycles follow the first if `Sync`.
- Update happens **in the draw** (`DrawAreaAnimation` calls `Draw` then `Update`,
  `Map.cpp:973–992`) — only animations in the viewport tick, wall-time clocked.
- `DrawingRegion()` = union of cycle `animArea` offset by `Pos` — used for stencil
  and culling.

### Films (AREAFILM-1)

Port addition (rule 25). GemRB only notes them (`AreaAnimation.h:73`), and logged `Cannot load animation`. Five areas of BG2:EE keep their
moving water in 20 short WBM films: OH4200, OH5100, OH5200, OH5500 and OH6000, and OH7000 has a barrier of light. Without them the
beds of rivers and pools are dry ground.

- **Record** (IESDP, `are_v1.htm`; NearInfinity `are/Animation.java:42`): flag `0x2000` says that the resource is a film, `0x4000` that it is "drawn stenciled", and
  the last dword is its size on the map, width and height. The films of BG2:EE are stored at half the size of the map: they
  are doubled and cut to that size, which leaves out blank filling at the right and lower edge of four of them. Doubled, the mist of OH5200 lies on
  the mist that its river film repeats; stretched to the size, it is 12 to 16 pixels off. PST uses `0x2000` for something else, so a film of that
  name must exist too. The size is saved with the area; upstream resets the dword when it copies an animation (`AreaAnimation.cpp:27`).
- **Blending:** the films of BG2:EE have a black ground and no transparency (no `BlockAdditional` in the files, no second resource), so black must vanish by the
  blending: `ONE_MINUS_DST`, as for `BlendBlack`. The white of the foam is in the films. No picture of the original was compared.
- **Color** is the films' own: in OH6000 a white stream meets a violet river, by day and by night.
- **Light:** each has one film for the day and one for the night, chosen by the schedule. The light map is not applied, also where `NoShadow` is set.
- **Fog:** a river is longer than what is explored, so the test of the corners is skipped; the fog is drawn over it.
- **Order and walls:** a film is placed by its upper left corner and stands on its lower edge: it is sorted by that, and hidden by the walls in front of
  it. The mist film repeats what the river film under it already shows, so its use is to cover who stands in the mist.
- **Time:** a film stands while the game is paused or time is stopped, and the host lets it rest a second after it was last drawn.
- **Decoding** is the host's (`openAreaFilm`, [platform interface](../../../../docs/engine/platform-interface.md)): the browser copies each picture off the main thread. `core/AreaFilm.js`
  keeps at most six films, with one sprite each.

- **Siege of Dragonspear (AREAFILM-2)** has films of another kind. Most have transparency and the size of the map, or a part of it that is no half. So a film is only doubled when twice
  its size is the given one with less than 64 pixels of filling; any other is stretched to the given size. One with transparency is laid over the map by it. One without is added by
  `ONE_MINUS_DST` only where the record says that its black is not seen (`BlendBlack` or `NoShadow`), otherwise it is painted as it is.
- **Ripples on the water (WATERFILM-1, open):** BD1000, BD2000, BD5100 and BD6000 have the film `WTDBL`, opaque and as large as the map, with flag `0x4000` and neither of those two.
  It belongs on the water alone. The port has no mask of the water for it, so the film is left out, with a line in the log. The water moves without it.

Tests: `packages/engine/test/area-film.test.js`, `area-film-blit.test.js`, `packages/platform-web/test/area-film.test.js`.

## 7. Resource caching (what is cached, what is not)

- `ResourceManager` hands out `DataStream`s (decompressed BIF entries); importers parse
  per request. Parsed-object caches live in `GameData` (`core/GameData.h:234–239`):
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

## 8. Where the port's draw differs from the above

What the port does at each point, so a reader can tell an engine draw from a host
re-bake. Since the engine took over the world draw (`packages/host/src/world-view.js`,
decisions.md 2026-11-19) the engine composes flags and tints and `plugins/SDLVideo`
applies them; progress is not restated here — see [port status](../../../../docs/engine/port-status.md).

| #   | GemRB                                                                                                                                                                                                                                                                                                                                                                                              | The port                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | stencil buffer, STENCIL_RED/ALPHA/GREEN/BLUE, selected/hovered actors dither through walls (§4)                                                                                                                                                                                                                                                                                                    | the same: `Map.drawStencil` plus the per-object stencils of §4, applied by `plugins/SDLVideo` (`SDL20Video.js:556`), with the area-animation limb behind `honourCoverAnims` (§4.5)                                                                                                                                                                                                                                                   |
| 2   | `GetLighting(Pos)` COLOR_MOD on actors/piles/NoShadow anims (§5)                                                                                                                                                                                                                                                                                                                                   | the engine composes the tint (`Map.getLighting` + `ApplyGlobalTint`); it reaches pixels only through a driver that honours `COLOR_MOD` (`packages/sdl` does; the host contains no tint code, so a path that skipped the driver would drop it)                                                                                                                                                                                        |
| 3   | tile `Animation` NextFrame at 15 fps (§3)                                                                                                                                                                                                                                                                                                                                                          | the same: the engine's `TileOverlay.draw` takes each cell's animation and calls `nextFrame()` per draw (`core/TileOverlay.js:66–96`), water cells included (`:169–200`; the EE water composition is [rendering.md](rendering.md#area-tiles-and-water)'s law)                                                                                                                                                                         |
| 4   | `GetMap(…, IsDay())` night TIS/LM/SR; swap on dusk                                                                                                                                                                                                                                                                                                                                                 | `composeAreaView({night})` loads the night set with a fallback to day, and nothing re-bakes on a dusk change; the demo ships no night files                                                                                                                                                                                                                                                                                          |
| 5   | ≈5 KB/distinct tile paletted; one area resident                                                                                                                                                                                                                                                                                                                                                    | no RGBA bake on the live path: `composeAreaView({ floor: false })` returns the ARE/WED records and the searchmap, `surface: null` (`core/Video/AreaView.js:147–160`), and the host keeps nothing of them: the searchmap goes to the engine's cache (`packages/host/src/places.js`). The 4 B/px bake (≈120 MB for a 6400×4800 area) still exists for `grb area` and the fallback path                                                 |
| 6   | `transparency` alpha, palette (`PaletteRef`), `Sync` master, `AllCycles`, `NoShadow` lighting, hour `appearance` schedule, explored/visible gating, only-in-viewport ticking                                                                                                                                                                                                                       | the same (`AreaAnimation.js`, `Map.getNextAreaAnimation`, the `batch10` / `map-area-animation` engine tests)                                                                                                                                                                                                                                                                                                                         |
| 7   | terrain + sprites tinted `GREY`/`SEPIA` (§3.4)                                                                                                                                                                                                                                                                                                                                                     | the same: `Map.drawMap` passes `GREY`/`SEPIA` for the pause/dream pair and `TileOverlay.draw` adds `COLOR_MOD` + the global tint when one is set (`core/TileOverlay.js`, `TileOverlay.cpp:31–35`), so a greyed _and_ tinted frame carries both flags (pinned by `map-rendering.test.js`); `plugins/SDLVideo` shades 8-bit palettes and 32-bit sprites alike — see [rendering.md](rendering.md#grey-and-sepia-pause-time-stop-dreams) |
| 8   | overlays ≥1 half-alpha on BG2                                                                                                                                                                                                                                                                                                                                                                      | baked at `OVERLAY_ALPHA 0.5`, so the alpha is right and the animation is not                                                                                                                                                                                                                                                                                                                                                         |
| 9   | per-frame cell walk (GemRB does it in C++ with a GPU quad batch)                                                                                                                                                                                                                                                                                                                                   | the engine `FogRenderer` draws through the video seam, `Map.drawMap` calling it after the entities (`core/Map.js:2551–2583`); the host contributes no fog layer                                                                                                                                                                                                                                                                      |
| 10  | paletted frames from the cached `AnimationFactory`; recolour via palette                                                                                                                                                                                                                                                                                                                           | decoded RGBA `ImageBitmap`s per (animId, colors, cycle), shared across orientations and actors; a palette-swap shader is the GemRB-faithful path (WebGL)                                                                                                                                                                                                                                                                             |
| 11  | stencil rebuilt only on viewport change                                                                                                                                                                                                                                                                                                                                                            | the same: the screen stencil is rebuilt only when the viewport moves (`stencilViewport == vp`, `Map.cpp:2329`), so a wall costs one polygon rasterisation per rebuild, not per frame                                                                                                                                                                                                                                                 |
| 12  | a dead candidate actor wins outright (`Map.cpp:126–128`), then any pile (`:129–131`), then the lowest height — so piles paint after the dead/display actors and before every living one; up to `MAX_GROUND_ICON_DRAWN` (3) item `GroundIcon` BAMs at the container's own `Pos`, cycle 0 frame 0, palette index 1 transparent unless highlighted (`Container.cpp:45–60,118–131`, `Scriptable.h:27`) | the same: `selectObject` (`Map.js:272–313`) is a literal port, `drawMap` draws both kinds from the one merged queue (`case PILE`, `Map.js:2457–2472`), and [draw-order.test.js](../../test/presentation/draw-order.test.js) pins the dead-actor and pile limbs, every depth key and the tie order                                                                                                                                    |

### What the engine does _right_ already

- Viewport-culled terrain blit, camera clamp, centered start (§ "Viewport, culling and
  camera" in [`draw-order.md`](draw-order.md) — the page this one used to call
  `rendering-order.md`).
- Depth key `Pos.y`, area-animation key `Pos.y + height`, Display/RunScripts queue merge.
- Wall polygons from WED with baseline/hover flags; `WallsIntersectingRegion`-style
  culling (engine `Map.js` `setWallGeometry`/`behindWall`) — the **data** is ported, and the
  dither render is row 1 above.
- `ONE_MINUS_DST` for VVC (`screen`), global tint multiply, per-actor draw-state update
  before draw, wall-time animation clocks.

### The frame order (`Map::DrawMap`, `Map.cpp:902–1163`)

Upstream writes the order down twice — a nine-line comment (`:916–924`) and the code — and the two
agree. One frame, in this order, with what each step costs:

1. A cached background bitmap if `BgDuration` has not passed (`:933–942`), **otherwise** the terrain
   overlays: `TMap->DrawOverlays(viewport, rain, flags)` with `GREY` under timestop-or-EE-pause and
   `SEPIA` for `AF_DREAM` (`:944–959`, §3).
2. Target reticles, before any actor (`:963`).
3. `WallsIntersectingRegion(viewport, false)`, `RedrawScreenStencil`, `SetStencilBuffer(wallStencil)`
   (`:965–967`) — the wall polygons are gathered every frame but rasterised only when the viewport
   moved (`:2329`, §4).
4. One merged queue (`SelectObject`, `:1028`) over actors, area animations, piles, scripted VVCs,
   projectiles and sparks. Each case owns its stencil: actors and piles by object, area animations by
   `SetDrawingStencilForAreaAnimation`, VVCs re-select `wallStencil` before drawing (`:1089`), and
   **sparks take no stencil at all** (`:1118`). A spark only advances when the clock did:
   `gametime > oldGameTime ? spark->Update() : 1` (`:1112–1116`) — a frozen game still draws its
   sparks, it just does not step them.
5. `SetStencilBuffer(nullptr)` (`:1132`), then `game->DrawWeather(viewport, updateScripts)` where
   `updateScripts = !(DF_FREEZE_SCRIPTS)` (`:1134–1135`): the weather is drawn after every entity and
   its simulation stops with the scripts.
6. Optional debug map overlay (`:1137–1139`), then `fogRenderer.DrawFog(mapData)` with the explored
   and visible bitmaps, each droppable by its own debug flag (`:1141–1152`).
7. `DrawOverheadText()` **after** the fog, with the source comment saying so (`:1154–1155`),
   `oldGameTime = gametime` (`:1157`), and the debug wall polygons last (`:1160–1162`).

The port mirrors the list step for step in one method (`packages/engine/src/core/Map.js:2324`,
its own numbered comments 1–7), and the frame is pinned end to end by
[`map-rendering.test.js`](../../test/presentation/map-rendering.test.js), which asserts the
driver-visible order — reticle, wall polygon, weather, fog, overhead text — as one vector. What is
_not_ pinned there is the device's raster of the stencil or of the fog edges (§9).

## Map accessor + dump law (round 1224, verified)

**GetProjectileCount (Map.cpp:873–877)** — sets the iterator to `begin()` and
returns `projectiles.size()`; JS resets `iter.value`/`iter.index` to 0.

**GetEntrance (Map.cpp:2559–2567)** — linear name scan with **case-insensitive**
`ieVariable ==` (JS `variableEquals`; r1224 bug fix — was strict `===`, which
forked ARE entrance lookups like `"Exit0602"` vs stored `exit0602`). Index
overload `GetEntrance(int i)` (Map.h:507) reads the slot directly.
`GetEntranceCount` = entrances.size (Map.h:508).

**GetSpawn (Map.cpp:3114–3122)** — same case-insensitive name scan over spawns;
`GetSpawnCount` (Map.h:589). `GetSpawnRadius (:3131–3139)` = first spawn strictly
inside the radius.

**RandomWalk (Map.cpp:2689–2692)** — delegates
`PathFinder::CalculateRandomWalkPoint(tileProps, s, circleSize, radius,
caller ? caller->GetSpeed() : 0, outStep)`; step time comes from
`gamedata->GetStepTime()` (JS DI seam `Map.getStepTime`). Law
(PathFinder.cpp:169–205): zero speed → false; random 16-way deltas
(dxRand/dyRand × 3) normalized in **tile space** (an 16×12-tile step covers equal
ground, PathFinder.cpp:613–637 `STEP_RADIUS=2`, cap scale ≤ 1) then
`ceil/copysign` so a step is ≥ 1 px; wander while inside
`radius²·SEARCHMAP_TILE_DIAGONAL²` (=20², Region.h:90), re-roll on blocked ahead
with give-up after 16 tries (:177–186); retreat while the next cell isn't
PASSABLE|ACTOR (:190–194); clamp result to navmap (1,1)..(w−1,h−1) origins and
`orient = GetOrient(s, p)` (:201–202). JS marked additions: zero-stepTime →
false (upstream would loop with zero deltas) and a retreat cap on a fully
blocked ray.

**Dump (Map.cpp:2633–2662)** — DEBUG one-shot: `Debugdump of Area <script>`,
`Scripts:` line (slot name or `<none>`), Global ID, OutDoor/Day/Night/Extended
night/Weather Yes/No from AreaType, `Area Type: AreaType & (AT_CITY|AT_FOREST|
AT_DUNGEON)` numeric (:2648), `Can rest:` via `GetGame()->CanPartyRest(
RestChecks::Area)` (:2649), projectile count; actors listed only when requested
and only `ValidTarget(GA_NO_DEAD|GA_NO_UNSCHEDULED)` (:2655–2658) as
`Actor: Name (GlobalID ScriptName) at Pos`.

Pinned in `packages/engine/test/map-verify.test.js`.

## 9. What is executable, and what only a device can prove

[`map-rendering.test.js`](../../test/presentation/map-rendering.test.js) drives one
`Map::DrawMap` frame through a real `TileMap`/`TileOverlay`/`Tile` grid into a recording
video driver and asserts the whole **call list** as a literal vector: the four culled
cells with their `x*64 − viewport.origin` rectangles, a water cell's
terrain → `HALFTRANS` water → `BLENDED` mask triple, an open door cell coming from
`anim[1]` with no overlay, `GREY`/`SEPIA`/`COLOR_MOD` on the terrain flags, the
per-frame `NextFrame()` advance (a culled cell never ticks), the C++ truncating division
for a negative viewport origin, and the actor's lightmap query at cell (6, 8) followed by
`ApplyGlobalTint` and `BLENDED` — plus the tail of the frame in order: the stencil reset,
the weather pass, the fog and the overhead text (`Map.cpp:1132–1155`). [`map-rendering.stencil.test.js`](../../test/presentation/map-rendering.stencil.test.js)
pins the §4 branch law the engine's own stencil test does not: the
`Always Dither` → `DitherSprites` → type-specific precedence, containers by `Highlight`,
the colourless `STENCIL_DITHER` a door/trigger gets, the `Pos + height` and
`Pos + offsets − ZOffset` anchors, the area-animation `honourCoverAnims` deviation, and
the per-object stencil cache.

Still **unpinned**, and what would make it checkable. Two items left this list this
cycle. The EE PVRZ water compose was listed here as unpinned, which was wrong twice over:
the engine had already pinned it (`tests/integration/sdl/r2334-ee-water-grey.test.js`), and
the upstream-vs-compose contrast is now a pixel table in
[rendering.md](rendering.md#area-tiles-and-water) with
[`rendering.water.test.js`](../../test/presentation/rendering.water.test.js). The
fog's opaque cell fill and the overhead-text order are now pixels in
[`draw-order.composite.test.js`](../../test/presentation/draw-order.composite.test.js)
(real `FogRenderer` over unexplored ground).

- **The stencil raster itself** (the R/G/B/A mask a driver tests per pixel, `:2357–2387`).
  The seam records the polygons and colours, which
  `packages/engine/test/map-stencil.test.js` pins; the _result_ needs
  `plugins/SDLVideo`'s stencil test, i.e. a rendered surface — a device capability, not an
  engine decision.
- **The fog's edges and smoothing, and the weather sprites.** `DrawFog`'s _cell fill_ is
  pinned (opaque `drawRect`s, `FogRenderer.cpp:389–393`), but the `fogowar` BAM edges
  (`DrawFogCellByDirection`) and the geometry smoothing (`DrawFogSmoothing`) need the fog
  art and a driver that can draw raw geometry; weather particles are `Game::DrawWeather`'s
  sprite pass and have no synthetic fixture yet. (The overhead _text_ is engine-side —
  `Map.drawOverheadText`, `core/Map.js:2786`, pinned by
  [`draw-order.composite.test.js`](../../test/presentation/draw-order.composite.test.js) —
  so only the fog's own art and the weather sprites stay unpinned here.)
- **The 640×480 wall bucketing on real data** — needs a synthetic WED with a known PLT;
  `packages/engine/test/terrain-tilemap.test.js` and `wed-wallpolygons.test.js` already
  build such fixtures, so this is a port of an existing fixture, not new capability.
- **The memory-shape numbers** in §8 are measurements of the `grb area` bake, not a
  law of the live path (which bakes no floor).
