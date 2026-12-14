# Rendering the game world

[Shade-formula fixtures](../../../tests/presentation/rendering.test.js) · [EE water vs upstream as pixels](../../../tests/presentation/rendering.water.test.js) · [Draw order](draw-order.md) · [Map loading and the world draw](map-rendering.md) · [Specification](../index.md)

How an area is drawn, layer by layer, and where the port departs from GemRB to
render the original data correctly. This page is the maintained source for rendering
knowledge (AGENTS.md rule 25). The detailed layer stack is still in
[`mechanics/presentation/draw-order.md`](draw-order.md), until that spec migrates here.

## Area tiles and water

An area is a grid of 64×64 tiles from its TIS tileset. The WED tilemap gives each cell a
primary tile (an index list, so a cell can animate), an optional secondary tile, and an
overlay mask whose bits pick the overlays (water, lava…) drawn under the cell.

**Classic BG2 (8-bit tiles).** GemRB draws a water cell as three layers
(`TileOverlay.cpp:63–93`):

1. the primary tile;
2. the water at `HALFTRANS` over the whole square;
3. with `LayeredWaterTiles` (bg2/bg2ee `gemrb.ini:129`), the secondary tile with `BLENDED`.

The secondary is the terrain with a colour-keyed hole, so the water shows only through
the hole. BG1 (no layered water) blends the primary tile itself back over the water.

**BG2:EE (32-bit PVRZ tiles) — port deviation.** Beamdog swapped the tiles' roles. The
primary is the terrain with transparent holes where the water shows. The secondary is
opaque only inside those holes, and the classic secondary equals the EE primary (Beamdog
modding threads).

GemRB draws EE cells in the classic order, which leaves half-transparent water over the
terrain of every shoreline cell, as 64-pixel squares. AR0300 has 374 such cells: in
cell 400 the primary is transparent on 1054 pixels and the secondary is opaque on
exactly those pixels. The WED overlay field that selects the rendering mode,
`MovementType` ("Alternate rendering" in NearInfinity `wed/Overlay.java:27`), is read
by `WEDImporter.cpp:58` into a field its own header marks "currently unused"
(`WEDImporter.h:20`) and never used.

The port composes a layered cell whose primary is 32-bit the way NearInfinity's
`TilesetRenderer.drawTileBlended` does per pixel:

| primary | secondary | shown                                     |
| ------- | --------- | ----------------------------------------- |
| opaque  | clear     | the terrain alone, with no water over it  |
| clear   | clear     | the water                                 |
| clear   | opaque    | the secondary and the water, half each    |
| opaque  | opaque    | the terrain (NearInfinity blends the two) |

As draw calls (`TileOverlay.drawEEWaterOverlay`):

1. the water, opaque on the first overlay and blended at half on any later overlay;
2. the secondary, `BLENDED|HALFTRANS`;
3. the primary, `BLENDED`.

Cells with no secondary are open water: their primary is fully opaque and the water
draws at half over it, in the port, in GemRB and in NearInfinity alike. Classic 8-bit
tiles and BG1's path keep GemRB's order.

What the two orders measure on the _same_ 64×64 cell — terrain opaque in one 8-px zone, a
secondary-only hole in the next, an empty hole in the third
([`rendering.water.test.js`](../../../tests/presentation/rendering.water.test.js)):

| zone                         | upstream (`DrawOverlay`) | the port's compose    |
| ---------------------------- | ------------------------ | --------------------- |
| terrain opaque (primary)     | `128, 0, 127` (washed)   | `255, 0, 0` (terrain) |
| primary clear, secondary set | `0, 255, 0` (mask wins)  | `0, 127, 128` (half)  |
| both clear                   | `0, 0, 127`              | `0, 0, 255` (water)   |

The upstream column is the artefact: a 50 % water sheet over the whole square, so even
opaque terrain reads half blue. Pinned by `r2334-ee-water-grey.test.js` (pixel results
through the SDL driver), by `rendering.water.test.js` (the contrast above, the branch
predicate — `format.Bpp > 1`, a slot-1 animation, `LAYERED_WATER_TILES` — and the three
blits with their flags), and checked live in AR0300. Records: WATER-1,
[audit](../../archive/audits/audit-ee-water-grey-2026-12-12.md).

## Grey and sepia (pause, Time Stop, dreams)

`Map::DrawMap` asks for `BlitFlags::GREY` during a Time Stop, and in EE games also
while paused (`GFFlags::HAS_EE_EFFECTS` plus `DF_FREEZE_SCRIPTS` folds the pause into
`timestop`, `Map.cpp:929–932`). It asks for `SEPIA` only when no Time Stop is active and the
area carries `AF_DREAM` (`Map.cpp:966–969`, the `GREY`/`SEPIA` selection itself). The flag goes to the tile overlays, area animations, piles and
scripted animations.

Actors grey only through `Game::TimeStoppedFor` (`:1056–1060`). So in a real Time Stop
everyone but the caster and the immune turns grey, while a pause leaves the party in
colour.

The shade is per pixel (`Pixels.h` `ShaderGreyscale`, `ShaderSepia`):

- grey: `avg = (r>>2)+(g>>2)+(b>>2)`, then `r = g = b = avg`;
- sepia: `r = avg+21`, `g = avg`, `b = max(avg−32, 0)`.

**8-bit sprites** are shaded through their palette (`SDLSurfaceSprite2D::ShadePalette`,
`.cpp:163–188`). The colour key stays transparent.

**32-bit sprites — port deviation.** GemRB's default build (`OPENGL_BACKEND=None`) does
not shade 32-bit sprites: `PrepareForRendering` returns `NONE` for them (`:202–210`),
and only the GL build's shader (`u_greyMode`, `SDL20Video.cpp:478–485`) greys them. On
EE every floor tile is 32-bit, so a paused EE game turned only its 8-bit animations
grey. The port's `SDLTextureSprite2D` draws a 32-bit sprite from a twin texture shaded
with the same formula while the effect is on, and drops the twin as soon as the effect
ends. Alpha is kept, so transparent pixels stay transparent. Pinned by
`r2334-ee-water-grey.test.js` and checked live (AR0300 paused: the whole world greys,
and its colour returns on unpause). Records: GREY-1,
[audit](../../archive/audits/audit-ee-water-grey-2026-12-12.md).
