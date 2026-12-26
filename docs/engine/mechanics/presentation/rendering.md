# Rendering the game world

[Shade-formula fixtures](../../../tests/presentation/rendering.test.js) · [The 8-bit palette shade as pixels](../../../tests/presentation/rendering.grey-palette.test.js) · [Entry 0, keyed vs no-key](../../../tests/presentation/rendering.shade-palette.test.js) · [EE water vs upstream as pixels](../../../tests/presentation/rendering.water.test.js) · [Who greys under a pause](../../../tests/presentation/rendering.pause-tint.test.js) · [Draw order](draw-order.md) · [Map loading and the world draw](map-rendering.md) · [Specification](../index.md)

How an area is drawn, layer by layer, and where the port departs from GemRB to
render the original data correctly. This page is the maintained source for rendering
knowledge (AGENTS.md rule 25). The detailed layer stack is still in
[`mechanics/presentation/draw-order.md`](draw-order.md), until that spec migrates here.

## Area tiles and water

An area is a grid of 64×64 tiles from its TIS tileset. The WED tilemap gives each cell a
primary tile (an index list, so a cell can animate), an optional secondary tile, and an
overlay mask whose bits pick the overlays (water, lava…) drawn under the cell.

**Classic BG2 (8-bit tiles).** GemRB draws a water cell as three layers — the first in
`TileOverlay::Draw` (`TileOverlay.cpp:45–47`), the other two in `DrawOverlay`
(`:63–93`):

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
terrain of every shoreline cell, as 64-pixel squares. A one-off count over AR0300 — not
reproduced by any committed test — found 374 such cells; in cell 400 the primary is
transparent on 1054 pixels and the secondary is opaque on exactly those pixels. Pinning
that needs a TIS/PVRZ decode of AR0300 plus the WED overlay (the port has the decoders,
`TISImporter` and `PNGImporter`; no test drives them for this census). The WED overlay field
that selects the rendering mode, `MovementType` (the value "Alternate rendering" in
NearInfinity `wed/Overlay.java:32`, `MOVEMENT_ARRAY[2]`), is read
by `WEDImporter.cpp:58` into a field its own header marks "currently unused"
(`WEDImporter.h:20`) and never used.

The port composes a layered cell whose primary is 32-bit the way NearInfinity's
`TilesetRenderer.drawTileBlended` does per pixel — its four branches are
`TilesetRenderer.java:934–962`, and they are the four rows below:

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

Some waters are nearly flat by their art. The brightness of a `WTSWAM` tile, which fills the lake of AR2500, varies by 3.3 of 255 (standard deviation), against
4.6 for `WTLAKE`, 5.4 for `WTPOOL` and 7.3 for `WTRIV`. The drawn lake has 2.2 to 2.9, for half of it is the bed.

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
opaque terrain reads half blue. Pinned by the pixel results of
`tests/integration/sdl/r2334-ee-water-grey.test.js`, by `rendering.water.test.js` (every
cell of the table above, the branch predicate — `format.Bpp > 1`, a slot-1 animation,
`LAYERED_WATER_TILES` — and the three blits with their flags), and checked live in AR0300. Records: WATER-1,
[audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-water-grey-2026-12-12.md).

## Grey and sepia (pause, Time Stop, dreams)

`Map::DrawMap` asks for `BlitFlags::GREY` during a Time Stop, and in EE games also
while paused (`GFFlags::HAS_EE_EFFECTS` plus `DF_FREEZE_SCRIPTS` folds the pause into
`timestop`, `Map.cpp:929–932`). It asks for `SEPIA` only when no Time Stop is active and the
area carries `AF_DREAM` (`Map.cpp:966–970`, the `GREY`/`SEPIA` selection itself). That single
`flags` word goes to the tile overlays (`Map.cpp:977`), the area animations (`:995–997`), the
piles (`:1082–1084`) and the scripted animations (`:1112–1114`) — the four places the fold
reaches.

Port deviation (rule 25; TALKGREY-1): a conversation keeps its colours. A dialogue that stops the game sets
the same `DF_FREEZE_SCRIPTS`, so upstream greys the place where it is held. The game's option speaks of a
"grayscale effect on pause" (string 103190). No picture of a dialogue in the original has been checked yet.

Actors grey only through `Game::TimeStoppedFor` (`:1056–1060`). So in a real Time Stop
everyone but the caster and the immune turns grey, while a pause leaves the party in
colour: the pause greys those four layers but never an actor, because a pause names no
actor to `TimeStoppedFor`. That asymmetry is what
[`rendering.pause-tint.test.js`](../../../tests/presentation/rendering.pause-tint.test.js)
pins, driving a real `Map.drawMap` and reading the flags each step receives: `GREY` on the
overlays and on the area animation, `BLENDED` alone on the unpaused actors of the same frame.

The _other_ flag on the same blit is the day/night/dream tint: `TileOverlay::Draw` ORs
`COLOR_MOD` in and passes `Game::GetGlobalTint()` (`TileOverlay.cpp:29–35`). That law has two
homes, by question: which tint applies and its hour windows are [lighting.md](lighting.md)'s
(`Game.cpp:2197–2224`); the fold into a blit — the stacking via `Game::ApplyGlobalTint`
(`:2227–2239`) — is
[draw-order.md §Global tint application](draw-order.md#global-tint-application-round-674-batch-297).
The per-object lightmap query stays in
[map-rendering.md §5](map-rendering.md#5-lighting-tint-per-object-from-the-lightmap).

The shade is per pixel (`core/Video/Pixels.h` `ShaderGreyscale` `:127–134`, `ShaderSepia`
`:136–145`):

- grey: `avg = (r>>2)+(g>>2)+(b>>2)`, then `r = g = b = avg`;
- sepia: `r = avg+21`, `g = avg`, `b = max(avg−32, 0)`;
- the `uint8_t avg` cannot wrap: three channels of at most `255>>2` sum to 189, and
  sepia's `+21` tops out at 210 (the oracle's own comment at `:142`).

**8-bit sprites** take those two shaders through their _palette_
(`SDLSurfaceSprite2D::ShadePalette`, `.cpp:163–188`), once per entry, and the three
modifiers have a fixed order (`:169–185`): `COLOR_MOD` first, then `ALPHA_MOD`
(`buffer[i].a = tint.a` upstream; the port multiplies, see TINTALPHA-1 below), then `GREY` else `SEPIA`. So a greyed, tinted sprite is
`grey((tint·c)>>8)`, not `tint·grey(c)` — the two differ where the shifts truncate (entry 7
with a 200 tint: 1 versus 0). Entry 0 has its own law (`:166–168`): `buffer[0]` is copied
verbatim, and then `startIndex = HasColorKey ? 1 : 0` decides whether the loop runs over it.
A **keyed** palette therefore never re-reads entry 0: its colour is whatever the file says,
however the blit is shaded. What keeps the key transparent is SDL's colour-key blit
(`SDL_SetColorKey`, `SDLSurfaceSprite2D.cpp:93–101`), not this rule — a keyed sprite drops its
key pixels before the palette is consulted, so the two facts are independent. A **no-key** palette re-reads and shades entry 0 like any other entry,
so an opaque entry 0 does get tinted and greyed there. The shaded palette is a
_twin_ (`shadedPalette`), and `NeedToReshade` (`:195–198`) re-shades when the flags, the
tint or the palette version change — so the next plain blit is in colour again.
Port deviation (rule 25; TINTALPHA-1): upstream writes the tint's alpha over the entry's own (`:176–178`), which gave
art with soft edges a solid black ground as soon as the light of the area tinted it (`WRITHING.BAM`). The port multiplies
the two, as SDL does for sprites without a palette. Test: `r2186-palette-block.test.js`.
[`rendering.grey-palette.test.js`](../../../tests/presentation/rendering.grey-palette.test.js)
pins all of that as pixels: 85/70 for GREY, (106,85,53)/(91,70,38) for SEPIA, the (1)
versus (0) order probe, the key, and the colours returning.
[`rendering.shade-palette.test.js`](../../../tests/presentation/rendering.shade-palette.test.js)
pins the entry-0 law in both directions: the same opaque entry 0 reads 85 under GREY with no
colour key (it was shaded), while a keyed palette whose key is a _different_ index draws that
entry in its file colour under GREY (200,100,40 — `startIndex` 1 skipped it), and with key 0 it
is not drawn at all. The key-1 shape is what makes the keyed half observable: with key 0 the
blitter drops the pixels first, so shaded or not, nothing shows.

**32-bit sprites — port deviation.** GemRB's default build is `OPENGL_BACKEND=None`
(`../CMakeLists.txt:53` = `_refs_/gemrb-master/CMakeLists.txt:53`; everything under
`gemrb/` only tests it, e.g. `CMakeLists.txt:29` for the shader bundle), i.e. the SDL
surface path with no shader, and that build does
not shade 32-bit sprites: `PrepareForRendering` returns `NONE` for them (`:202–210`),
and only the GL build's shader (`u_greyMode`, `SDL20Video.cpp:478–485`) greys them. On
EE every floor tile is 32-bit, so a paused EE game turned only its 8-bit animations
grey. The port shades a 32-bit sprite while it is drawn, as the GL build does: the driver sets
the shade of its texture (`SDL_SetTextureShade`, a host seam of `@gemrb-js/sdl`), and each backend's
shader applies the whole numbers above to the texel, before the tint. The GL build tints first
and averages in floats. All 65,536 colours of a check on the graphics card came out as
`Pixels.h` has them. Until 2026-12-25 every tile in view got a grey copy at each pause, which
took 14 to 18 ms (SHADEDRAW-1). Alpha is kept, so transparent pixels stay transparent. Pinned by
`tests/integration/sdl/r2334-ee-water-grey.test.js` and checked live (AR0300 paused: the whole world greys,
and its colour returns on unpause). Records: GREY-1,
[audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-water-grey-2026-12-12.md).

**One upload for each picture (TWICESENT-1).** A texture is made from the pixels as they are, so it is not
marked as changed. Upstream leaves the mark of a sprite that was shaded before its first draw
(`SDLSurfaceSprite2D.cpp:205`, `:271`), and the port left it on every sprite, because the constructor of a
JavaScript class reaches the method of its subclass. The second draw then sent the same pixels again. Moving the view
over the Promenade sends 8.6 MB now, and sent 16.3 MB.

## Creature shadows

A creature's shadow is color 1 of its palette. `Actor::DrawActorSprite` makes it half transparent when the
option "Translucent Shadows" is on (`Actor.cpp:8345`, `Palette.cpp:78–83`).

Port addition (SHADOW-1): the option is always on in the Enhanced Editions. They have no switch for it, and
their shadows let the ground through, as
[this screenshot of the original](../../../../_original_game_screenshots_/bg2-ee/06-hud-day-promenade-collapsed-log.jpg)
shows. GemRB's `defaults.ini:20` leaves it off. `[vars]` in the configuration can still set it.

## Creature looks from the animation's file

Port addition (rule 25; ANIMLOOK-1): `readAnimationLook` in `core/AnimationFile.js` takes from the INI file of a creature's animation
(IESDP, `ini_anim`) what upstream does not know or guesses from the tables of the older games:

| Key                       | Use                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `translucent`             | half of what is behind shows through: air elementals, mists, ghosts, jellies. NearInfinity shows the same half (`CreatureInfo.java`, 128), and there as here a creature's own value wins |
| `light_source`            | day, night and shadows leave the colors alone: fire elementals and some golems, celestials                                                                                               |
| `brightest`               | the picture adds its light (`ONE_MINUS_DST`): a vampire's mist                                                                                                                           |
| `detected_by_infravision` | whether infravision colors it red; without the key, the flag of `avatars.2da` tells                                                                                                      |
| `color_blood`             | the color of its blood, else `bloodclr.2da`. 29 animations had another one there                                                                                                         |
| `color_chunks`            | 255: never torn to pieces, whatever the blow. So it is with dragons, elementals and 100 more                                                                                             |

**Circles.** `ellipse` is half the width of a creature's circle in pixels, `personal_space` the width of the ground it takes in cells of the search
map. Upstream has one size for both, `avatars.2da`'s: size 2 means 16 pixels and 3 cells, 3 means 32 and 5. That suits most, but 24 and 72
pixels do not exist there, and basilisks and great elementals had the size of a man. Port deviation (rule 25; CIRCLE-1): `CharAnimations.setSpace`
takes both numbers from the file. Birds and pets keep the table's size of 0 and 1, which also tells that they take no place. Test: [`animation-file.test.js`](../../../../packages/engine/test/animation-file.test.js).

## What the web page adds

None of this is the engine's, and each part can be turned off:

- [Finer pictures](../../../../packages/finer-pictures/docs/how-it-works.md): enlarged windows, icons and figures, soft shadows, outlines, the glow of creatures, and smooth circles.
- [What the page does around the picture](../../../../apps/game/docs/how-it-works.md): files read ahead of time, filters and film grain.
