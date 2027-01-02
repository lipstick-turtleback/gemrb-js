# Fog and exploration

[Executable tests](../../test/world/fog-of-war.test.js) · [PST range](../../test/world/fog-of-war.pst.test.js) · [DrawMap tuple](../../test/world/fog-of-war.drawmap.test.js) · [Edge bands](../../test/world/fog-of-war.edges.test.js) · [Bit packing and the mask reads](../../test/world/fog-of-war.bits.test.js) · [The import write](../../test/world/fog-of-war.import.test.js) · [Exploration](exploration.md) · [Area activation](area-activation.md) · [Map rendering](../presentation/map-rendering.md) · [Specification](../index.md)

GemRB owns two packed bitmaps per area. The persistent explored mask and
the transient visible mask use one LSB-first bit per 32×32 world-pixel
cell (`Bitmap.h:68–72`: bit index `y*size.w + x`, byte `i/8`, mask `1 << (i%8)`). The tilemap gives twice the number of 64×64 background tiles per
axis, plus one cell in each axis unless `SMALL_FOG` is enabled. Fog
coordinates divide pixel coordinates by 32 with truncation toward zero.
A search cell uses its top-left pixel at (16x, 12y). Outside the mask,
queries return false unless their respective debug flag is set
(`TileMap.cpp:361–364`, `Map.cpp:188–199,693–707,2704–2712`,
`FogRenderer.h:44–54`, `Map.h:243–245`, `Bitmap.h:62–90`).

**Which bits are read, and who reads them.** There are exactly five writes to the two
bitmaps: the constructor zeroes both (`Map.cpp:193–194`), the ARE/save import copies the stored
explored bytes straight into the explored mask, truncated to its own size
(`AREImporter.cpp:1612–1615` — `std::min(map->ExploredBitmap.Bytes(), ExploredBitmapSize)`, so a
short section leaves the zeros and a long one is cut), `FillExplored` fills the explored mask with
0x00/0xff (`:3012–3015`), `ExploreTile` sets explored always and visible unless `fogOnly`
(`:3024–3026`), and `UpdateFog` clears the whole visible mask outside cutscenes (`:3090–3092`).
The import is the write that makes a loaded area start explored; it is pinned by
[fog-of-war.import.test.js](../../test/world/fog-of-war.import.test.js). Everything else reads
them, through three call sites:

- `FogTileUncovered(p, mask)` returns **true** for a missing mask (`:720–726`), so a map
  without fog has every cell visible and explored.
- `IsVisible` / `IsExplored` add their own debug bit as an override (`:2711–2719`), and
  `DrawMap` passes `nullptr` for a debug-flagged mask so the renderer draws no shading for it
  (`:1159–1160`) — the debug flag is a read-time lie, not a mask write.
- The consumers, with the meaning the code gives them: an actor is _drawn_ only on an explored
  cell and in full colour only on a visible one, birds and the really-dead excepted
  (`:1051–1053`); an area animation with `NotInFog` needs `IsVisible`, every other animation
  `IsExplored`, tested over the bounding box's corners and midpoints (`:834`); `IsVisible` is
  what `AnyPCSeesEnemy` checks before it calls an enemy "seen" (`:1760`); it also decides whether
  a scheduled actor runs scripts now or only on the every-3-ticks offscreen path
  (`:2418–2420`) and gates the autopause-on-sight (`:2411`); a spawn point only re-arms where
  the party **cannot** see it (`:2925–2930`), and INI spawn placement skips visible points
  (`IniSpawn.cpp:171,653`); a point trigger reads `IsVisible` (`GameScript/Triggers.cpp:3755`)
  and overhead speech is dropped when the speaker's cell is invisible
  (`GameScript/GSUtils.cpp:480`).

For drawing, `FogRenderer` chooses geometry only when BAM rendering was not
forced and the video driver reports raw-geometry support. Edge cells and
diagonal smoothing construct triangle fans with twelve colors, use alpha 128
for half-transparent fog, and submit them to that same driver's
`DrawRawGeometry` with `BLENDED`. **Port deviation (rule 25, FOGTEETH-1):** along a single edge the
middle of the fan has half the darkness. Upstream says so in a comment but its mask never lets it
happen (`FogRenderer.cpp:196–226`), and a straight edge looks like a saw. At a corner the middle lies on the
dark diagonal and stays full. Viewport-edge fuzz uses the geometry path
when available and fog BAMs otherwise (`FogRenderer.cpp:38–44,191–289,334–341`,
`Video.h:148,187–191`).

The port allocates nothing per fog cell, as upstream does with its stack points and
member vectors: one scratch cell, neighbour probe and screen point per renderer, and
the twelve `fogColors` entries written in place (`FogRenderer.cpp:70,218,270`).
`ExploreMapChunk` likewise reassigns one `tile` and one `fogTile` per sample
(`Map.cpp:3027–3043`). Why: [render performance audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-render-perf-2026-12-19.md), ALC-1 and ALC-4.

`Map::DrawMap` passes the tile map's pixel extent to the fog renderer:
`XCellCount * 64` by `YCellCount * 64`. This is separate from the rounded
search-map dimensions; the extent determines where viewport overscan becomes
black border (`Map.cpp:1144–1152,3000–3003`, `TileMap.cpp:361–363`,
`FogRenderer.cpp:343–387`).

For each viewport edge beyond that extent, the renderer fills the overscan
black, then draws an eight-pixel clipped fog edge at the boundary. South reuses
the north BAM mirrored vertically; east reuses the west BAM mirrored horizontally.
The edge cells advance in 32-pixel steps from the fog origin
(`FogRenderer.cpp:17–35,334–387`, `Video.cpp:178–202`).

The origin of each ray is the actor's search-map cell. The ray table
expands the eight symmetries of a radius-30 circle into 176 endpoints.
The ith offset uses (endpoint × i + 15) / 30 with signed truncation.
Large fog adds (1,1) to each offset. Rays visit slots in reverse order,
sampling indices from 0 up to the range, capped at 30 samples. Without
LOS the action reveals every in-bounds sample. With LOS the ray carries a
two-sample budget (`int Pass = 2`, `Map.cpp:3037`): a NO_SEE sample is still
revealed, and the ray ends at the **next** sample, which is not marked —
`if (block) { Pass--; if (!Pass) break; }` (`Map.cpp:3064–3067`) breaks before
that sample's `ExploreTile` (`:3068`). A sidewall sample only arms `sidewall`
(`:3054–3055`); the first non-sidewall sample after it spends the first budget
point (`:3056–3057`) and the one after that ends the ray, so the run and its
first follower are marked. Transparent impassable doors in outdoor,
non-city areas make all subsequent samples on that ray explored-only,
including the door sample (`:3060–3062`). Exploring successfully means a sample
reached an in-bounds fog cell, including one already marked
(`Map.cpp:3010–3023`, `:3031–3033` for the range clamp;
`GameData.cpp:1052–1116`, `GameData.h:104–106` for the table).

[`fog-of-war.test.js`](../../test/world/fog-of-war.test.js) pins that ray law
in closed form instead of re-reading the table: `VisibilityPerimeter` is 176
(8 rays × the 22 midpoint-circle rows at radius 30), slot 0's samples are
`(i, 0)` and slot 4's are `(0, i)` for every i (`(destx·i + 15) / 30` is i for
`destx = 30`), slot 1 `(-30, 0)` yields `[0, 0, -1, -2, … -28]` — signed
truncation, not floor — and LargeFog adds exactly `(1, 1)` to all 30 × 176
offsets, none of which leaves the ±31 box. It also pins the `MaxVisibility`
clamp on the range argument and `SetVisualRange`'s **strict** gate
(`Actions.cpp:3795`): EA 199 sets `IE_EXPLORE`, EA 200 does not, and
`int0 == 0` resets the range to `Scriptable::VOODOO_VISUAL_RANGE`
(`Scriptable/Scriptable.cpp:34`). That constant is 28 only until a PST game
touches it: `PST_STATE_FLAGS` sets 34 while the config loads
(`Interface.cpp:1599–1601`), a PST GAM load of the actor whose `IE_SPECIFIC` is
2 sets `(14 + IE_LEVELFIGHTER) × 2` (`GAMImporter.cpp:186–188`), and the GUI
fighter-level write repeats that formula under the same feature and specific
checks (`GUIScript.cpp:246–248`).
On such a game `GetVisualRange()` ignores the actor's `IE_VISUALRANGE` and
returns the shared value (`Scriptable/Scriptable.cpp:1647–1655`), so
`SetVisualRange` only moves the base stat there; everywhere else the stat is
what fog reads. The gate is `pst_flags || Type != ST_ACTOR`, so it is not a
PST-only branch: every non-actor object — info point, door, container — gets
the shared constant on every game. The
[PST sibling test](../../test/world/fog-of-war.pst.test.js) pins both halves
without a retail PST install.

The current-area timer drives fog updates. Each update clears visible bits
outside cutscenes. Actors with `IE_EXPLORE`, no `STATE_CANTSEE` bits and
a loaded avatar contribute their visual range — `IE_VISUALRANGE`, or the
shared PST value above — plus the avatar circle size.
Blindness forces the visual range to two, also its normal floor. Each
eligible actor selects the first spawn within a strict 400-pixel radius.
The area updates spatial sound once if any sample reached a fog cell. It
then triggers each selected spawn once. JS uses actor traversal order for
spawn dispatch in place of C++ pointer order. Until the direct avatar
model is available, the area uses the actor circle or an injected avatar
circle lookup. The area executes [spawn points](area-spawns.md) directly.
Spatial sound uses a service hook
(`GlobalTimer.cpp:151–172`, `Map.h:47`, `Map.cpp:3079–3111,3124–3132`).

**Port deviation, recorded.** Upstream never has a map without the two bitmaps — the
constructor builds both from `FogMapSize()` (`Map.cpp:193–194`) — so its null-mask rule above is
only reachable through a `nullptr` argument. The port can hold a map with no fog bitmap at all
(a harness map), and in that state `isVisible`/`isExplored` delegate to a
`services.isVisible`/`isExplored` hook and answer false when none is supplied
(`Map.js:1592`). That is a test seam, not upstream behaviour; the bitmap path is what
[fog-of-war.bits.test.js](../../test/world/fog-of-war.bits.test.js) pins.

`Explore()` and `UndoExplore()` fill or clear the explored mask only.
`ExploreMapChunk()` reveals both using the second integer parameter for the
range and skips LOS checks. Visible bits last until the next ordinary
fog update. Facing during a cutscene reveals a ten-sample LOS chunk for
the PST Soego scene. `SetVisualRange()` refreshes fog immediately and
enables exploration for actors below `EA_EVILCUTOFF`
(`Actions.cpp:1800–1819,3783–3802,5434–5454`).

ARE files carry only the explored bytes. The importer copies up to the
calculated bitmap size into a zero-initialized mask. A zero-byte section
is valid, as in BG2 demo AR0601. The V1.0 writer accepts a decoded bitmap
or the current explored bytes from a map. Visible data is transient
(`AREImporter.cpp:1612–1615,1686–1688,1849–1850,2480–2481`).

The tuple itself is now pinned. [fog-of-war.drawmap.test.js](../../test/world/fog-of-war.drawmap.test.js)
runs one `drawMap` against stubbed stencil/driver seams and reads the
`FogMapData` the map hands the renderer (`FogRenderer.h:20–34`): the two masks,
the viewport, `GetSize()`, `FogMapSize()` and `LargeFog`, in that order. Two
corrections came out of writing it. `GetSize()` is `XCellCount * 64` by
`YCellCount * 64` (`Map.cpp:3000–3003` → `TileMap.cpp:361–363`). `FogMapSize()`
is `XCellCount * 2 + LargeFog` by `YCellCount * 2 + LargeFog`
(`Map.cpp:693–699`), so the "+1" this page used to print is the `LargeFog`
column, not a constant: `LargeFog = !HasFeature(SMALL_FOG)`
(`GameData.cpp:1054`), and a SmallFog game has an even fog map (20 × 24 for a
10 × 12 tile map). The test also pins that each debug bit nulls only its own
mask (`Map.h:243–244`) and that `DrawOverheadText` follows the fog call, as the
oracle's own comment insists (`Map.cpp:1154–1155`).

**Where the cell counts come from matters.** `XCellCount`/`YCellCount` are the WED
overlays' max (`TileMap.cpp:125–132`; `AddRainOverlay` repeats it `:134–139` and
`ClearOverlays` keeps it `:25–29`), and `AREImporter::GetMap` builds the TileMap
**before** the Map (`AREImporter.cpp:1434`) so the constructor's `FogMapSize()`
is already right. The port built an empty `TileMap` and filled it in
`changeMapTerrain`, so the constructor fell back to a searchmap ÷ 32 guess: 8 of 18
shipped areas got one fog row too many (`exploreTile` accepted a row the oracle
reports out of bounds; AR0602's mask held 17 670 cells instead of 17 515). Fixed
r2138 — `loadMapResource` seeds the TileMap from the area's **day** WED through
`overlayCellCounts(wed)`, and a night WED cannot shrink it, so every live mask
equals `WED cells × 2 + LargeFog`
([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round44-fog-map-size-2026-12-16.md)).

The drawing half is pinned as far as it is arithmetic rather than pixels.
[fog-of-war.edges.test.js](../../test/world/fog-of-war.edges.test.js) runs a
`drawFog` against a recording video driver and asserts the four overscan fills,
the eight-pixel bands (`FogRenderer.cpp:343–387`), the 32-pixel step from `p0` —
which carries the `LargeFog` half-cell shift (`FogRenderer.cpp:58–61`) — the S/E
mirror flags, and that the geometry path swaps the sprite blit for
`drawRawGeometry` without moving a band (`:334–341`). The per-cell selection and
the `fogowar` frame table stay in the engine suite (`fog-vertices.test.js`,
`fog-bam.test.js`, `r1829-fog-borders.test.js`); what no headless test can assert
is the raster those calls produce — the pixels belong to the host's video driver,
and `packages/engine/test/boot-fog.test.js` only samples the call pattern.
