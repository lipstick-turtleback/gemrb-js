# Audit — EE water cells and the pause grey on 32-bit sprites (2026-12-12, r2334)

The owner reported two BG2:EE rendering faults in AR0300 and approved departing from
upstream for them ("it's ok to change code in a more sane way than GemRB can provide if
we are sure we know how to make it work correctly", 2026-12-12). The port matched
upstream's default build (`OPENGL_BACKEND=None`, `CMakeLists.txt:53`) in both cases, so
both fixes are marked port deviations at the seam that owns them.

## WATER-1 — EE water drawn as squares

Live probe of AR0300 (80×60 tiles, BG2:EE):

- 1266 base cells carry an overlay mask. 374 have a secondary tile; 892 do not.
- The cells without a secondary are open water: their 32-bit primary tile is fully
  opaque (4096/4096 alpha 255), and the water draws half-transparent over it, as both
  upstream and NearInfinity do.
- In a cell with a secondary tile, the alpha of the two tiles is exactly complementary.
  Cell 400 has a primary that is transparent on 1054 pixels, and a secondary that is
  opaque on exactly those 1054 pixels and transparent on the other 3042.
- Every shoreline cell (the `S` column beside the `W` block under the dome) is one of
  these cells.

Upstream's `TileOverlay::DrawOverlay` (`TileOverlay.cpp:63–96`) draws, in order: the
primary, then the water with `HALFTRANS` over the whole square, then the secondary
with `BLENDED`. That fits classic BG2, where the secondary tile is the terrain with a
colour-keyed hole. On EE it leaves half-transparent water over the primary's 3042
terrain pixels. The Beamdog modding threads record the same role swap: the classic
secondary tile equals the EE primary.

NearInfinity's `TilesetRenderer.drawTileBlended` (non-paletted branch) composes each
pixel as follows:

| primary | secondary | result                            |
| ------- | --------- | --------------------------------- |
| opaque  | clear     | primary                           |
| opaque  | opaque    | primary and secondary blended     |
| clear   | clear     | water                             |
| clear   | opaque    | secondary and water half and half |

**Fix.** A cell that is layered (`LayeredWaterTiles`), has a secondary tile and has a
32-bit primary frame is drawn as three blits:

1. the water, opaque on the first overlay and `BLENDED|HALFTRANS` on later ones;
2. the secondary with `BLENDED|HALFTRANS`;
3. the primary with `BLENDED`.

The result equals NearInfinity's table, except that "both opaque" shows the primary
alone. Classic 8-bit tiles keep upstream's order unchanged, and BG1's non-layered path
is untouched.

## GREY-1 — the pause grey misses 32-bit sprites

`Map::DrawMap` sets `BlitFlags::GREY` on overlays, area animations, piles and scripted
animations while an EE game is paused (`Map.cpp:929–932`). The default build applies
GREY only through `SDLSurfaceSprite2D::ShadePalette` (`SDLSurfaceSprite2D.cpp:180–184`).
For `Bpp > 1`, `PrepareForRendering` returns `NONE` (`:202–210`), and the non-GL
`RenderCopyShaded` never reads GREY. Only the GL shader's `u_greyMode`
(`SDL20Video.cpp:478–485`) greys 32-bit textures. On EE every PVRZ floor tile is 32-bit,
so only 8-bit BAM animations turned grey, together with any floor they carry in their
own frames. That made the grey rectangles the owner saw. `AF_DREAM` sepia had the
same gap.

**Fix.** `SDLTextureSprite2D.prepareForRendering` consumes GREY/SEPIA for a 32-bit sprite.
The sprite then draws from a twin texture, built from an RGBA32 copy of its surface with
the same per-pixel `ShaderGreyscale` / `ShaderSepia` the palette path and the GL shader
use. The twin is rebuilt when the pixels change, destroyed as soon as the effect ends,
and reaped with the sprite, so there is at most one per sprite and only while the effect
is on (rule 21).

Unchanged on purpose: actors still do not turn grey on pause. They grey only through
`Game::TimeStoppedFor` (`Map.cpp:1056–1060`), which is a real Time Stop.
