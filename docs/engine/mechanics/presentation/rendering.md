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
`packages/engine/test/r2334-ee-water-grey.test.js`, by `rendering.water.test.js` (every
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
the shade of its texture (`SDL_SetTextureShade`, a host seam of `@grb/sdl`), and each backend's
shader applies the whole numbers above to the texel, before the tint. The GL build tints first
and averages in floats. All 65,536 colours of a check on the graphics card came out as
`Pixels.h` has them. Until 2026-12-25 every tile in view got a grey copy at each pause, which
took 14 to 18 ms (SHADEDRAW-1). Alpha is kept, so transparent pixels stay transparent. Pinned by
`packages/engine/test/r2334-ee-water-grey.test.js` and checked live (AR0300 paused: the whole world greys,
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

## Creature edges

Outlines and a glow (owner request; not in GemRB). `apps/game/index.html` says how each switch starts; a
switch the player has touched keeps the player's choice:

- **Outlines** (Settings › GUI tweaks, on at first) draws a thin dark line along the edge of every creature, the dead included,
  over the seam between the drawn frame and the ground.
- **The glow** shows while Tab is held: a soft light around the living, green for friends, grey for neutrals, red for
  enemies. A party member who is not selected glows less, as `DrawCircle` dims that circle (`Selectable.cpp:48`). It comes with
  the outlines of doors and containers and the names over heads that the engine shows for that key
  (`GameControl.tabReveal`, [Tab](../interface/interaction.md)). It had a switch until 2026-12-25.
- **Foot circles** (Settings › GUI tweaks, off at first) shows or hides the circles on the ground. The mark on whoever is
  attacked, cast at or talked to is not a foot circle and stays.

`apps/game/creature-edges.js` wraps `Actor.drawActorSprite` and `Actor.drawCircle`, and names a `COPY_STYLE`
for the drawing layer (`packages/sdl/src/render/webgl.js`). The engine and its SDL driver are unchanged.
Everything else on the screen is drawn as before.

A switch **Soft edges** smoothed the rims of creatures in the shader until 2026-12-25. The owner dropped it: the outline
covers the seam.

Paperdolls and icons always have a line; the switch is for the animated frames in the world (owner decision, 2026-12-25):

- **The figure** in the inventory and on the color pages has one around all it wears, but not around its shadow, made once for each
  set of clothes (`apps/game/button-outline.js`).
- **Items and spells** in their slots have one _under_ the icon (`apps/game/icon-line.js`, drawn by `window-art.js`). Over it, as on creatures, it
  made the shaft of a halberd visibly thinner. It follows the soft edge of the enlarged icon between the pixels: dark for one pixel of the game, then fading out over
  the next, 85% black. So it also covers the steps that an old [shadow](#soft-shadows) leaves beside thin things. Icons of at most 32 pixels, as spells are, have a thinner one.
  It belongs to the enlarged twin and goes when that goes; until the twin is there, the line follows the icon's own pixels.
- It hardly shows on the nearly black slots, and clearly on the parchment of the spell books.
- `?iconlines=0` leaves both out, for pictures of the plain game (`npm run release:check`).

Creatures are drawn from their original frames. Until 2026-12-25 a switch **Finer creatures** drew them at twice the size. The owner dropped it: far
more frames than all other art, too much memory for what it gives. The two browser databases it left are deleted (`forgetOldStores`).

The glow is a picture, not a shader:

- All parts of a creature are stamped into one mask, which is blurred three times (close to a Gaussian blur of
  2.4 pixels) and drawn under the creature. So body, weapon and helmet share one light that fades to nothing
  six pixels out. The shadow, a part of the same frame, gives none.
  It is known by its palette entry 1 (`Palette.cpp:78–83`), not by being transparent: the engine makes it so only
  while it draws, and the glow comes first.
- Behind the creature there is no light but for a rim of two pixels, where the soft edge needs it. Light under the
  whole body showed wherever the body is half transparent: behind a wall, on a ghost, and between a dragon's pieces.
- It goes through the engine's own sprite call. Walls and fog hide it, and it fades with its creature.
- Glows use four bytes per pixel in the shared picture cache. Making them may take 5 ms of each drawn picture (`apps/game/frame-budget.js`), and those of the
  next two animation frames only the first half of that.
- `COPY_STYLE.SMOOTH` enlarges it without steps.

The outline is a picture too, made at twice the size by the graphics card at the moment it is first shown (`apps/game/outline-card.js`):

- It goes around the same mask as the glow, so there is one line around body, weapon and helmet and none between them.
- The mask is enlarged by the xBR rules (Hyllian, 2011), which turn its steps into slopes: where the pixels around a corner form a slope, the
  corner is cut. The line follows the distance to that slope, not the pixels: one game pixel wide in all, its middle a quarter pixel outside, fading on both
  sides, 80% black at its darkest.
- Four small passes do it: double, find the edge, measure the distance, draw. The last one writes straight into the finished texture; copying the line there
  took ten times as long as all four. A line of 80×100 pixels takes the game 0.005 ms and the card 0.08 ms (Apple M4). The same in a worker took 0.5 ms and
  came one or two drawn pictures late, and needed a queue, a look at the coming frames and 32 MB in the browser. All of that is gone.
- `apps/game/outline.js` holds the same rules in plain code, for the other renderers and for the tiles of the [preparation](#prepared-before-the-game). On 60 random
  shapes the two differ by at most 1 of 255.
- The last 64 MB of lines are kept, about 400 of a fighter, apart from the other pictures: a walk repeats its frames.
- It is drawn over the creature, so it covers the uneven rim. Walls, fog and fading work as for the glow.
- With one real pixel for each of the game's the same line is averaged down to the game's pixels and looks softer.
- This is a host addition around `Actor::DrawActorSprite` (`Actor.cpp:8325–8352`) and `Button::DrawSelf`
  (`Button.cpp:149–182`, `:199–225`). GemRB still determines the frame, position, flags and order.

All of these are drawn before the picture is enlarged and before FSR. Near walls the driver draws a creature into an
empty scratch picture first. Blending there would darken a half transparent rim twice, so the first styled copy
into a cleared area replaces instead of blending.

That scratch picture is one texture for everything drawn behind a mask, and its transparency is set for every sprite. Port
deviation (rule 25; MASKALPHA-1): `SDL20Video.cpp:418–428` sets it for half-transparent sprites only and never takes it
back, so after one of them all creatures behind walls were as transparent.

Only the WebGL renderer has the styles. The others log that once and draw as usual.
The [4K measurements](../../archive/audits/audit-outlines-2026-12-25.md) are of the worker before it (OUTLINECPU-1).

### Rendering statistics

Ready pictures share **512 MB** by default (owner decision, 2026-12-25). In Debug → World, switching **512 MB picture cache** off
halves that limit for computers with little memory. The setting persists and trims immediately. The least recently used picture goes first across
glows, window art and icons. A picture and its enlarged twin cost 20 bytes per game pixel together. An icon
costs 50, with its line. Disk caches are separate.

**The twin lives on the graphics card alone (TWINCOPY-1).** Four of the 20 bytes are the picture in the page's memory, and
16 are its twin. Once the texture has the twin, the page lets go of its copy (`once` of `setDensePixels`), so each picture
costs what the limit counts. Before 2026-12-25 the copy stayed and the texture was not counted: a full cache of 512 MB
took about 920 MB. After 25 seconds of the fights with the red dragon and at Saradush the copies held 37 and 51 MB, and
hold 1 MB now. A twin that waits for its first draw still has its copy. Switching the finer pictures off and on makes
nothing again: the textures keep their twins, and are not drawn while the switches are off.

Enable **Debug tools** in Settings, then **Debug → World → Overlays → Rendering stats**. The switch is saved locally
and works independently of **Frame rate counter**. Both share the same corner. While enabled, the overlay updates once
per second. An amber first line means at least one start-to-start interval exceeded 1.5 times the frame budget
(25 ms at 60 fps).

- The worst interval splits into time in the game and time until the next accepted frame. Its breakdown is for that
  same interval. Update includes host work before drawing, world includes scaling, UI includes presentation and post
  measures filter submission. Time between frames can include normal pacing, other tasks and graphics waits.
  This measurement cannot identify a GPU stall on its own.
- The enlarger's row shows outstanding jobs and completions per second. It and the row of outlines show ready pictures and their size, the
  hit percentage and evictions per second. A growing queue with few completions means pictures are arriving slowly.
  Frequent evictions with falling hit rates suggest the active set no longer fits. A finished enlargement waiting
  for the main thread's frame budget is shown separately. Rates start with the second sample.
- The memory row gives total ready picture bytes, the browser's JS heap estimate where available, and pictures
  already stored on disk. The console lists disk limits by store.

After the game opens, run `await __grbRenderStats()` in the developer console. Pass `false` to get the same
snapshot without printing the tables. The command starts no workers and retains no history.

- **RAM** counts ready pictures in decimal MB (bytes in the returned rows), with their twins on the graphics card. It
  excludes pending work and the textures of everything else. The heap estimate, where available, comes from the browser and can overlap those totals.
  Hits and misses count visible lookups, including misses while waiting. Work ahead can evict an older picture.
- **Workers** shows jobs submitted, completed, failed and still outstanding, peak outstanding jobs, and mean round
  trip since launch. This includes queue time, storage and delivery. It does not measure CPU utilization.
- **Disk** lists the compressed payload and limit, entries, successful reads, evictions and pending writes for each
  store opened by the workers. Storage metadata is excluded.

## Window art

With **Finer windows, icons and paperdolls** on (Settings, on at first; owner request 2026-12-24; not in GemRB; `?fineart=0`) the art of the
windows is drawn at twice its size: backgrounds, buttons, item and spell icons, portraits, the area map and the cursor, also the gray one
over a disabled button (`WindowManager.cpp:522–524`).

- `apps/game/window-art.js` wraps `Video::BlitSprite` (`Video.cpp:178–202`), which draws all of these and nothing of
  the world. A sprite is replaced by an enlarged twin of the same place and size, so layout, clicks and clipping stay the
  engine's. Letters go another way and have a switch of their own.
- The original is drawn at once. Its twin follows, and the windows are then drawn again. A window's art arrives 0.4 to 0.7
  seconds after it is first opened. Opened again, it is there at once: twins are found by what the picture shows, since a
  window reads its art anew each time.
- The network is `Anime4K_Upscale_CNN_x2_UL`, the largest of its family (`apps/game/shaders/cnn-x2-ul.js`): seven layers of twelve
  values, and a last one that looks back at five of them. One copy of it serves windows, icons and creatures (owner's idea,
  2026-12-25). It runs on a canvas of its own, one layer of a whole window for each drawn picture (`doubler.js`), so the game does
  not stop. Its results match the original program's to 1 of 255.
- What shows through is enlarged as a second, gray picture. The colors get the rim carried outwards first, or the shader would mix in the black behind clear pixels.
- Window art shares the picture budget. Pictures over 1.2 million pixels, such as the map of the world, stay as they are.
- Without a graphics card for it the art stays as it is, and the log says so once.
- A picture that was shrunk to fit its slot, as most item icons are (64 pixels to 47), gets its twin from the whole original
  (`fitting`). So the detail that the slot had no room for comes back: belt holes, rivets, buckles.
- The shaders are prepared while the game runs. Asking for them at once held the page for up to 1.2 seconds the first time;
  now no step takes longer than 6 ms, and pictures stand in line until the shaders are there.

The networks were compared on four real windows, halved and enlarged again. Higher is closer to the original; an edge error is
better when lower:

| Network                      | Closeness (dB) | Edge error | Verdict                                                 |
| ---------------------------- | -------------- | ---------- | ------------------------------------------------------- |
| plain smoothing              | 27.51          | 11.89      |                                                         |
| ESRGAN medium (photos)       | 28.01          | 11.70      | soft, and runs out of graphics memory on a whole window |
| Anime4K GAN M                | 28.06          | 13.46      | sharp, but adds colored specks                          |
| Anime4K 3D (the live filter) | 28.67          | 11.29      | good                                                    |
| Anime4K CNN M                | 29.05          | 11.15      | good                                                    |
| Anime4K CNN L                | 29.25          | 10.79      | smooth curves, the grain of the stone stays             |
| **Anime4K CNN UL**           | **29.44**      | **10.48**  | the same look, a little closer                          |

CNN L was used at first, as UL is four times the work. In a [thread of its own](#a-thread-of-its-own) that no longer costs the game
anything: the longest frames stayed as they were, and a new inventory is complete after 0.7 seconds instead of 0.5.

### Icons

The same switch draws item and spell icons at twice their size, with the same network (owner request 2026-12-25; not in GemRB).

- An icon is the picture on a button of at most 80 by 80 pixels (`Button::SetPicture`, `Button.cpp:598–614`, and
  `StackPicture`, `:631–645`): inventory, shops, containers, spell books, quick slots, and the cursor that carries an item.
  Portraits and the drawn symbols of the action bar are not.
- So is the figure of the inventory and the color pages, with its armor, weapon, shield and helmet, and the large picture of an item, on a
  button of any size (owner request 2026-12-25). In BG2:EE these are BAMs; its 196 PLT files are empty.
- The body and each thing worn come as an upper and a lower half (`CharAnimations.cpp:3001–3028`). They are enlarged as one picture:
  one by one, they left a step in the shading where they meet, across a shield for example.
- It is fast enough to do while playing (Apple M4): one icon is there with the next drawn picture, forty new ones within five or six
  (85 to 100 ms). All of it happens in [a thread of its own](#a-thread-of-its-own).
- Its results match the original program's to 1 of 255.

Measured on 25 item and 10 spell icons, halved and enlarged again:

| Network            | Closeness (dB) | Edge error | Detail kept |
| ------------------ | -------------- | ---------- | ----------- |
| plain smoothing    | 25.79          | 16.29      | 55%         |
| ESRGAN medium      | 26.30          | 16.29      | 66%         |
| ESRGAN thick       | 26.69          | 15.40      | 65%         |
| Anime4K GAN M      | 26.91          | 16.83      | 104%        |
| Anime4K CNN L      | 27.68          | 15.06      | 83%         |
| **Anime4K CNN UL** | **28.15**      | **13.91**  | 84%         |

### Stronger networks, compared

Three networks were tried for a "super quality" (owner request 2026-12-25; `npm run networks:compare`), on 15 pictures of the game, Apple M4 with WebGPU. Closeness is that of halved and enlarged pictures; it favors networks
that invent nothing. The last column is the least time for all 8,900 pictures, 86 million pixels, most of them twice for their opacity.

| Network                         | License      | File    | Closeness (dB) | A tile of 256×256 | Everything |
| ------------------------------- | ------------ | ------- | -------------- | ----------------- | ---------- |
| **Anime4K CNN UL**, used today  | MIT          | in code | **24.96**      | not measured      | 1.5 min    |
| Real-ESRGAN `general-x4v3`      | BSD-3-Clause | 4.9 MB  | 22.35          | 0.15 s            | 6 min      |
| `2xAoMR_mosr`, of game textures | CC-BY-4.0    | 17 MB   | 22.90          | 0.66 s            | 26 min     |
| Real-ESRGAN `x4plus`            | BSD-3-Clause | 67 MB   | 22.15          | 2.2 s             | 87 min     |

- On **windows** today's network is the best by eye too. Both Real-ESRGAN networks take the leather and stone for noise and smooth them away; `2xAoMR_mosr` covers them with grain.
- On **icons** `general-x4v3` draws straighter edges and clearer shapes, most of all at three times the size, with a little more contrast than the original. `x4plus` is no better than it.
- The common runtime for such networks, onnxruntime-web, adds 28 MB. `general-x4v3` is plain convolutions, so it runs without it, and is now the [super quality](#super-quality) of icons. The other two are not a part of the game.
- [WebSR](https://github.com/sb2702/websr) (MIT) was looked at, not run. Its `realesrgan/x4v3` is this same network, and its `gan-s` and `gan-m` are taught by it. Its `cnn-l` has the design of today's network with five times the numbers (364 KB).

Without `--models` the tool compares the game's own two, and `SW1H01@L` stands for what a figure holds.

### Super quality

The wizard of [prepared pictures](#prepared-before-the-game) offers two qualities for icons, weapons, shields and helmets (owner request 2026-12-25). **Fast** is the network that also works while playing. **Super** is Real-ESRGAN
`general-x4v3` (`apps/game/compact-network.js`). Windows have Fast only, since Super smooths their leather and stone away.

- **The numbers** are 2.4 MB of half floats in `apps/game/networks/`, with their license. `tools/pack-network.mjs` reads them from the ONNX file. The page fetches them from its own place, and only when Super is chosen.
- **The shader** does one of 34 layers at a time: 64 values a pixel in 16 layers of a texture array, four of them written at once. On a picture of harsh noise it differs from onnxruntime by 0.4 of 255 on average and 3.3 at most.
- **Small pictures go together.** Alone, one of 64×64 took 41 ms, most of it getting ready. Side by side on a sheet of about 100,000 pixels it takes 10 ms. Each looks no further than its own edges, so it comes out the same as alone.
- **Four times is made smaller to twice**, since that is what the game draws. An icon for several sizes of slots goes through the network once.
- **One of the two is kept** for each picture. Making the other one takes the first off the disk. The game shows the one that is there, and makes what is missing with Fast.
- On an Apple M4 all icons and equipment, 7,238 pictures, took 2 minutes 50 seconds and 109 MB, and the dialog never waited 100 ms. In the inventory and the spell books only what has the wearer's colors is then made.
- If the network cannot run, the wizard says that Fast works without it, and the log says why.

### Smooth edges

A picture with a palette is there or not at each pixel. The networks took the steps of that for a part of the drawing and kept them (owner's finding, 2026-12-25). So the shape of icons, weapons, shields and helmets no longer
goes through a network; `apps/game/smooth-edge.js` draws it:

1. The shape is blurred over one pixel, and its edge is where the blurred shape has half its height. On a slanted line that strays 0.22 of a pixel from the true one, where the steps stray over half a pixel.
2. A thin line is low as a whole once blurred, so its edge is lower too, by a table for its width; a thin gap the same the other way round. Without this, strings vanish and rings close.
3. Where that still loses a pixel that was drawn, such as fingers with gaps of one pixel, the edge comes from a blur half as wide.

- Colors come from the network as before. Beyond the old steps they are those of the rim, carried outwards.
- The dark line and the soft shadow follow the new shape by themselves.
- The network works once for each picture, not twice. The edge of an icon of 64×64 takes about 1 ms, or 4 ms at four times the size.
- Pictures that have soft edges of their own keep them, and go through the network with their opacity. So do windows and buttons, whose corners have to meet.
- `npm run networks:compare -- --steps` shows both networks with and without it.

### Soft shadows

The shadows of items and of the figure in the inventory are a part of their pictures, with stepped edges. **Finer windows, icons and
paperdolls** draws them soft (owner's idea, 2026-12-25; not in GemRB; `apps/game/icon-shadow.js`):

1. The shadow is found and cut out once, and the clean picture is kept.
2. The clean picture is enlarged by the network and kept, in memory and [in the browser](#kept-between-visits).
3. The shadow is blurred over 2 to 3 pixels at twice the size, kept as a picture of its own, and drawn under the thing.

Three ways find it, by the kind of picture:

- **The figure's** shadow is half transparent, by its place in the palette (`Palette.cpp:78–83`).
- **An icon's** shadow, up to 72 pixels wide and high, is found by [a small network of our own](#the-shadow-finder).
- **Larger pictures**, and all of them where the network cannot run, go by rules (`findShadow`). An item's shadow is most often the item itself, moved to the right and down by up to 14 pixels and filled with one dark color. So
  the rules try each distance. Where that finds nothing, what is black and ends to the right or below within ten pixels is shadow. Then the result is checked: nearly one color, not more than twice the item, no crumbs left.

Also:

- The drawings of item pages in the enhanced edition's own art have none. They have all colors and soft edges, and their ink is black and half transparent, so 481 of 884 lost some of it (INKSHADOW-1). Only pictures
  with a palette are searched.
- Beside the thing the shadow stays as dark as it was: the blur does not count the pixels under the thing. It gets three pixels more room on each side.
- The dark line of an icon goes around the clean picture.
- A bag full of new things is spread over a few drawn pictures. Until its enlarged picture is there, an item shows as the game drew it, with its own shadow: cut at its own size it would have a hard edge (the owner's concern,
  2026-12-26). The enlarged one has a [smooth edge](#smooth-edges) there too, drawn through the pixels and not around them.

### The shadow finder

The rules cannot tell a black thing from its black shadow: they cut handles off halberds and tore dark cloaks (SHADOWCUT-1). So a network finds the shadow of an icon (owner request 2026-12-26; `apps/game/shadow-network.js`).
It says for each pixel whether it is shadow. It has 205,857 numbers, 412 KB, and works in the worker, about 17 ms for an icon, once in a visit. Until it answers the icon shows as it is.

**What it learns from.** Nobody marked the shadows of the game's icons, so the examples are made (`tools/shadow-examples.mjs`): a bright icon, whose shadow the rules find well, loses it, is darkened, tinted or given a black
lining, and gets a new shadow the way the artists did it. The answer is then known for each pixel. One example in four is a picture as it is: a bright icon, a stone behind a spell or a carved sign, which have dark edges and
no shadow. Icons that fall apart when the rules cut them are left out, or their mistakes would be taught.

- **More games** (owner request 2026-12-26). Icewind Dale's icons are painted the same way and join in when the game is in `_blobs_/`. Of its 1,019 icons 368 show something new; the others are Baldur's Gate's, some in another color,
  or scrolls that all look alike (`newOnes`). They are only learned from: the test keeps its 214 icons, so marks can be compared.
- **Things drawn by the script** (owner request 2026-12-26). One example in five is drawn: cords, chains, spiders, harps, bows, black handles, dark round frames, coils of rope, handfuls of small
  pieces, cut gems with four to nine corners, flails, cloaks and twigs, in many colors. Their shadows fall to all sides, and some are gray, brown or blue, as those of gems. A dark one keeps its shadow at the lower right: only the
  place tells the two apart. The games have few of them, and the network got them wrong most.
- **Shadows to the left.** One in fifteen falls to the left, as on three crystals of the game.
- **The average is kept, not the latest.** Learning swings: it gets better at one kind and a little worse at another. So what is scored and saved is the average of the numbers over the last 2,000 steps or so (`shareOf` in the trainer).
  It was found by mixing two networks: the average did as well as the better of the two at nearly everything.

**Four commands**, all of which need the player's own game:

| Command                                | What it does                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm run shadows:examples`             | writes the training set as pictures, to look at; the trainer makes the same ones from a number             |
| `npm run shadows:train -- --minutes N` | teaches a network further, or from nothing, and writes its numbers; may be stopped at any time             |
| `npm run shadows:check`                | measures it on items it never learned from, beside the game's and the rules, and draws the hard real icons |
| `npm run shadows:compare`              | shows what it would change on all real icons of the game: the most changed, and shadows won and lost       |

All four work in `_shadow_training_/`, which also holds TensorFlow.js. The examples are made from the game's art, so that folder stays out of git. The numbers of the network have no picture in them and are a part of the project (`apps/game/networks/shadow-finder.bin`). How it got
better is in [`tools/shadow-finder/`](../../../../tools/shadow-finder/README.md); anyone with the game can train it further.

After a night and two hours of training on an Apple M4, 600 made-up examples from items it never learned from:

| Things           | Shadow left, network | rules | Thing lost, network | rules |
| ---------------- | -------------------- | ----- | ------------------- | ----- |
| all              | 1.7%                 | 16.4% | 0.4%                | 7.4%  |
| bright           | 0.8%                 | 11.3% | 0.2%                | 3.5%  |
| dark             | 2.2%                 | 16.6% | 0.7%                | 9.3%  |
| nearly black     | 2.6%                 | 25.7% | 0.5%                | 12.4% |
| without a shadow | –                    | –     | 0.0%                | 6.4%  |
| drawn            | 6.5%                 | 43.0% | 0.7%                | 4.3%  |
| to the left      | 5.1%                 | 55.5% | 0.5%                | 7.3%  |

All pictures of one item are either learned from or kept for the test. The last two rows are apart, not a part of "all".

**Its answer is checked** before it is used (`plausible`), since some mistakes can be told:

- A part inside the thing that is not of the shadow's color is a hole in it, as in the black glass of a mirror. It is given back.
- Six or more touching pixels that are lighter and clearly more colorful than the shadow, and touch the thing, belong to it: a shadow has one color. So a bow gets its brown string back, an axe the middle of its handle, flails their chains. The gray rim of a
  shadow stays shadow, and so does a brown one, which touches nothing but the shadow. On 900 made-up examples the rule was never wrong.
- What is under 4% of the picture, of many colors, or light and not darker than the thing, is no shadow. Of 843 pictures of spells and signs 5 are still marked, some of them rightly.
- A thing that would fall into crumbs keeps its own shadow: a black spider, a skeleton, a coil of rope.
- Loose dark specks of up to six pixels go with the shadow. They are swept away before the crumbs are counted, unless they are over 3% of the thing.

Of 1,931 different icons 1,396 get a new shadow. Still wrong: two lyres with fewer strings, a necklace with a cut cord, a blue eye with a part of its shadow, and a few specks beside a lamp.

`npm run icons:shadows -- --finder apps/game/networks/shadow-finder.bin` draws every icon with and without its shadow, and `npm run shadows:compare` what a new network changes; look at both after any change.

### A thread of its own

Window art and icons are enlarged in one worker (`apps/game/scale-worker.js`), with everything around the network:
the ground under a figure, joining colors and opacity, and what is [kept in the browser](#kept-between-visits).

- Reading a finished picture back is the reason (TWINWAIT-1). It asks the browser's graphics process, which first does all that is
  queued there, the game's own frame included. That held up the game for 7 to 16 ms even when the picture was long ready.
- The page (`scale-client.js`) sends the pixels and asks the answer for a picture each time it draws; until then it shows the
  original. The worker (`scale-host.js`) looks every 4 ms at what is ready.
- Without a worker windows and icons stay as they are. The log says why.
- Longest frame when a window is opened for the first time (Apple M4, 2732×1608): inventory 165 to 77 ms, spell book 149 to 28 ms.
  In 40 seconds of the red dragon's fight, frames over 8 ms went from nine to one, and over 16 ms from three to none.

### Kept between visits

The browser keeps enlarged pictures between visits (`apps/game/twin-store.js`, owner request 2026-12-25).
Window art has up to 256 MB, and icons with what figures wear 192 MB, each in its own database (`grb-twins-…`).

- A picture is found by its size, a name of 128 bits for what it shows, and the way it is made. When the way changes, `PICTURE_VERSIONS`
  in `twin-store.js` gets a higher number, and older pictures are deleted when the game or the wizard next opens.
- They are packed without loss. First a guess from the neighbouring pixels is taken away, and each colour lies by itself
  (`apps/game/pixel-planes.js`, the predictor of JPEG-LS): on eight large windows that saved 39% over packing alone, 18.8 MB in place of 30.6 MB.
  Opening a frame of 200×200 takes 1 ms longer, in the worker. Pictures kept in the old way still open.
- Up to 16 pictures are packed side by side and written in one go, so 8,600 pictures take about 540 writes. Each stays a record of its own: 2,048 records took 253 ms one by one and
  148 ms by 16, and as packs of 16 no less (140 ms); but 60 icons out of packs took 8 to 10 ms to read, and 2 ms as single records.
- Each has the name of its file, the name of the thing in the game, and its kind, for [the viewer](#seeing-the-kept-pictures). One made while playing gets them when it is prepared.
- The pictures not used for longest go first. The day of the last use counts, so that looking does not write each time.
- At most 200 pictures wait to be written. Any more are made again next time.
- When the browser refuses, the log says so once and everything is made anew on each visit.

### Prepared before the game

The title page's "Prepare finer pictures first" enlarges what is used often before the game begins (`apps/game/prepare-pictures.js`,
owner request 2026-12-25). It opens the game's files, but not the game. A wizard (`prepare-wizard.jsx`) goes through three pages: the player chooses the kinds and sees how much of each is there; then it shows how far each
is, the time that is left and the last five pictures over their soft shadows; and at the end it offers the game and the kept pictures.

- **Windows and buttons:** the backgrounds and buttons that the CHU files name, and what only the scripts name: the side buttons (`GUI…`), the boxes of numbers in the inventory, the page of keys, the sizes of the message window, the parts of the clock and the cursors. Left out are the pictures between
  chapters, which show once each, and windows that do not open here.
- **Item and spell icons:** in both sizes of slots, 47 and 37 pixels, the large ones of descriptions, empty slots and formations.
- **Weapons, shields and helmets** on the figure of the inventory (`prepare-figures.js`), in all sizes and for both hands. An item colors the parts it names (opcode 7, `Actor.cpp:8083–8118`) and leaves the others to
  its wearer. So each is made up for two wearers in different colors, and prepared if it looks the same on both: 380 items are, and 439 show a color of the wearer.
- **Left out:** those 439, bodies, armor, people and monsters. Their colors belong to each character, so there is no full set. The figure's are made when first seen.

Each picture gets the very name the game asks for later, because both take it from `requestFor` in `fine-frames.js`. Nothing is made twice, so it may be stopped and gone on
with at any time. The worker writes a picture before it answers, so none is lost to the limit of 200 waiting ones, and only about 1.6 million pixels are under way at once.
Up to four more workers look for [the shadows of icons](#the-shadow-finder) meanwhile, on up to 32 pictures ahead, and end with it.

The bars and the time that is left count what things cost and not how many they are (`COST`): the background of a window takes 420 ms, an item 9 or, in Super, 44, and a spell 1 or 2.

On an Apple M4 all pictures take 82 seconds in Fast. In Super the icons and equipment alone take 163. Together they are about 330 MB. The inventory, record, both spell books, journal, map and options then open in Full HD without one new window, button or icon; only portraits, bodies and what shows
colors of its wearer are made (`npm run probe -- made full-packs`).

### Seeing the kept pictures

"See your finer pictures" on the title page, and the wizard's last page, open a viewer (`picture-viewer.jsx`, `picture-shelf.js`; owner request 2026-12-25) for all that the browser keeps, also what was made while playing. It finds a
picture by the name of its thing or file, or by kind, and shows it large with its size. A picture is read when its tile comes into view, and 120 tiles are added at a time. "Delete all…" asks once more, then empties
both databases.

Both dialogs are made with Preact, as the first parts of the page outside of the game. The engine knows nothing of them.

### First opening

Port addition, host only (`apps/game/window-warmup.js`). The engine loads a window's art when the window
opens, as upstream does, and keeps it. In the browser the first opening waited for about 25 blocks of the game's
files and their decoding. After a game has started, the host asks the same loaders for the art of the seven windows
behind the keys, for the slot pictures and for the icons of what the party carries: one piece per idle moment, only when
the browser promises 6 ms, 150 ms apart. The names come from the CHU files and the slot table. A window opened before its
turn loads as ever. Safari has no idle callbacks and keeps the old way.

The longest frame on the first press, in ms (Apple M4, 1366×768 at double density):

| Window    | Before | After |
| --------- | ------ | ----- |
| Inventory | 206    | 56    |
| Record    | 147    | 55    |
| Journal   | 70     | 24    |
| Map       | 50     | 17    |
| Mage book | 36     | 11    |

### First blows

Port addition, host only (`apps/game/creature-warmup.js`, FIRSTBLOW-1). The engine reads a movement of a creature when it is
first shown, as upstream does (`CharAnimations.cpp:914`). At the first blow of a fight that is one file for each fighter, and one
file held a frame for up to 31 ms. The host now asks for these files in idle moments, while the browser promises 6 ms for each:

- the party and the enemies within 1500 pixels, looked for again every second. With enemies about, also those who stand between
  them: soldiers, guards and allies. 24 creatures at most;
- with the weapons, shields and helmets they carry. `CharAnimations` names the files itself, and nothing in a creature changes.

Who dies drops the armor, so for deaths the body without it is read as well.

With the movements come the effects and sounds the same fighters are likely to need (`apps/game/fight-files.js`, FIRSTSPELL-1):

- the swings of their weapons, what their shots show, the four kinds of blows on their armor and its clanking, their cries, and
  their steps on the ground they stand on;
- for each spell they can still cast, and each one their scripts force: the casting voice and glow, the projectile with its trail,
  explosion and sounds, and the pictures and sounds its effects name (PlaySound, VisualSpellHit, PlayVisualEffect). A picture made
  of several (`VEF`, `2DA`) brings all of them;
- what somebody nearby would say (the text of the conversation, not its voices) and the art of the conversation window.

The order is by urgency: conversations, then readiness, steps and attacks, blows, the spells of those who act by themselves,
wounds and deaths, the party's spells, and standing about. What a piece leads to is done right after it.

The engine names all of them by its own rules; a listener stands in for the player, so nothing is heard. Pictures go to the
engine's store. Of sounds only the bytes are read ahead: the engine keeps 40 sounds, and these would push out others.
No die of the game is rolled either (READDICE-1): where the engine throws for one of two files, as for a turn of the head, both are read.

**Before the clock starts (FIGHTHOLD-1).** Enemies that see the party at once leave no idle moments. After a save opens or the party
enters an area, and only if enemies are near, the clock stands still while the same work is done, for 0.7 seconds at most.

**Files come in the background (READAHEAD-1).** Half of the work was waiting for bytes. The host now tells the engine which 48 files
it wants next, the engine finds where they lie, and the platform brings those bytes into its memory, several at once
([files](../../platform-interface.md#filesystem-synchronous--gemrbs-read-path)). It is a hint alone: whatever has not come is read at first use, as before.

Longest frame, and frames over 16 ms, in the first 6 seconds of play right after a save opens (one or two runs each; "again" is a second
visit, when the browser has its own copy of the archives):

| Place                 | Before           | Now               | Now, again  |
| --------------------- | ---------------- | ----------------- | ----------- |
| Saradush, 24 fighters | 64–94 ms, 13     | 26–39 ms, 6 to 10 | 23 ms, 1    |
| Red dragon, 4 seconds | 38–43 ms, 3 to 5 | 34 ms, 2          | 14 ms, none |

Not foreseen: potions, scrolls, summoned creatures, spells cast by effects, the voices of a conversation, the shops searched by scripts,
and the things a new game of Throne of Bhaal gives the party in its first moments.

## Fine circles and outlines

With **Sharp text and lines** on (owner request; not in GemRB), `apps/game/fine-shapes.js` draws these as smooth
lines at the real density:

- foot circles and the dots of the area map (`DrawEllipse`),
- the marks on whoever is attacked, cast at or talked to (`DrawTargetReticle`, `GameControl.cpp:317-395`),
- the outline and the filling of doors, chests, items on the ground, traps and exits (`DrawPolygon`,
  `Highlightable.cpp:26-44`).

The engine still decides what is drawn, where, when, in which color and in what order. Only the filling of
pixels is replaced, at the two driver calls `DrawEllipseImp` (`SDLVideo.cpp:394-398`) and `DrawPolygonImp`
(`SDL20Video.cpp:701-730`). The ported driver is unchanged, and without the switch it draws everything itself.

- A line is solid for half a game pixel and fades out over half a pixel on each side. That is as much color as the
  driver's line of one pixel, so nothing looks bolder or fainter.
- Lines run through the middle of the pixels the driver would fill (`Geometry.cpp:202` keeps them inside the box).
- The four pieces of a target mark keep the engine's own corner points, so they open and close as before.
- The filling is cut in rows of half a pixel. Its rim lies under the outline.
- A polygon's triangles are made once and go with the polygon.
- Ellipses under 4 pixels stay the driver's.

## Film grain

A host switch, on at first (Settings › GUI tweaks; `?grain=0`; `apps/game/film-grain.js`; owner request 2026-12-24).
The browser lays a 256×256 tile of noise over the finished picture and moves it to another place thirty times a
second.

- Neither the engine nor the filters know of it, so it goes with every filter or none and takes no time from the
  frame loop. Blending it in the filter's last pass instead was tried (2026-12-25): 2 points less of the graphics
  card's time at 4K, which is within the measuring error, so it stays as it is.
- The blending is `overlay`: strongest in the middle tones, nothing on black and white. Letters stay clean and the
  picture keeps its brightness.
- One grain is one real pixel and shares some light with its neighbors. It strays from the middle gray by 9 of 255
  on average; 13 was a little too much (owner, 2026-12-24).

## Host post-processing (shader chain)

GemRB has no post-processing chain. This is host polish layered on top of the ported
presentation (AGENTS.md rule 13): the engine composites its frame through the SDL proxy
exactly as upstream does, and `apps/game/shader-post.js` then samples the presented
canvas (both SDL renderers keep `preserveDrawingBuffer: true`) into a WebGL2 overlay
stacked on top of it. The engine never sees it. The vendored libretro sources live in
`apps/game/shaders/`, registered in `shaders/index.js`.

- **GLSL ES 3.00 only** (owner decision, 2026-12-19). `shader-lib.js` swaps each
  source's desktop `#version` for `#version 300 es`. A shader that compiles only as ES
  1.00 is not vendored: xBR-lv2 and CRT-Hyllian fail on non-constant global
  initializers. WebGL1 is not supported.
- **Filters for pixel art see the game's pixels** (`gamePixels` in `shaders/index.js`; owner request 2026-12-24).
  With one of the three finer switches on, each game pixel is a block of four, and a filter that looks for edges
  found only those blocks: FSR left the art as squares, a CRT screen lost its lines, and a neural network took four
  times as long. So the blocks are averaged first (`GATHER`), and the filter works on 1366×768. Where the four pixels of a block
  differ there is finer detail, and the sharp picture goes back over the filtered one (`LAY_DETAIL`), one game
  pixel wider than the detail, because a filter carries a letter's color that far. Letters and
  lines are therefore never filtered. Where detail is, and how much, is found once for each game pixel (`SPREAD`), and
  the filter's last pass lays it down itself (`filterMain` in `shader-lib.js`), so a pixel that is all detail is not
  filtered at all. The two CRT screens cover everything, as a screen does. A zoomed world has
  no such blocks and shows as before.
- **Nothing is drawn twice.** A picture the overlay already shows is skipped (`presented`), which on a 120 Hz screen
  is every second one.
- **Each pass follows its libretro preset.** `filter` is the `.glslp`'s `filter_linearN`
  (sharp-bilinear and both FSR passes sample bilinearly; the CRT and edge shaders filter
  themselves). `scale` is its `scale_typeN`/`scale_xN`/`scale_yN`: `"source"` or
  `{x, y}` renders at a multiple of the pass's input (`x: "viewport"` is the output's width),
  and the default renders at the output size. The last pass
  always draws the overlay.
- **Output = the displayed size in device pixels**, read from the canvas's
  `device-pixel-content-box` (otherwise CSS size × devicePixelRatio), never below the
  1366×768 frame. The old fixed 3× frame cost ~7 Mpx per pass and left the browser to
  shrink it, which turned CRT scanlines into moiré.
- **Default.** The game and shader preview start with Snapdragon GSR (`gsr`). In the game, a saved
  selection including **Off** takes precedence. A `?shader=` override wins for that launch.
  Only a dropdown choice is stored. The frame is rarely shown at a whole-number scale,
  and with no filter letters then get strokes of uneven width.
- **Placement.** The overlay copies the canvas's rect inside the stage. The host
  letterboxes the canvas by flex-centring it, so a stage resize can move the canvas
  without resizing it. The stage is observed as well as the canvas (HOST-4).
- **Every screen is processed.** The chain draws on its own animation-frame tick, so
  the splash, intro, start menu, chargen and loading screens are covered as well as the
  world. The world loop also calls `render()` right after `SwapBuffers`; the tick then
  skips that frame. The saved choice is applied as soon as the video mode is set.
- **Why not render the world at 2× or 4× and downsample.** The art is 1:1 bitmaps
  (TIS/BAM/MOS) composited on a fixed 1366×768 frame (Video.cpp:54–69). Supersampling
  would repeat each source pixel, and downsampling gives back the same image, so there
  is nothing to gain. Changing the frame size is engine presentation (rule 13). Quality
  comes from how the finished frame is reconstructed at display resolution, which is
  what the edge-aware and CRT passes do. Temporal upscalers (FSR 2+/DLSS/XeSS) need
  motion vectors and depth from the renderer, which a 2D post pass does not have.
  Text is the exception, because its letters are outlines: see the [retina plan](../../plans/retina-plan.md).

The kept set, cheapest first. Times are for one picture of 2732×1536 on an Apple M4 with sharp text on,
measured in one run with the copy of the frame and a wait for the graphics card (2026-12-24):

| Filter             |   Time | What it does                                                                                 |
| ------------------ | -----: | -------------------------------------------------------------------------------------------- |
| Sharp bilinear     | 2.3 ms | even pixels                                                                                  |
| Snapdragon GSR     | 3.5 ms | enlarges and sharpens in one step                                                            |
| CRT · Aperture     | 4.0 ms | flat; each game row is a line of the screen                                                  |
| CRT · Lottes       | 4.3 ms | flat; reworked in two passes, each game row spread sideways once instead of 42 reads a pixel |
| AMD FSR 1.0        | 4.9 ms | EASU and RCAS                                                                                |
| Neural 2× (3D art) | 5.6 ms | three small convolutions (`cnn-3d`), doubled, then to the display                            |
| 5xBRZ              | 6.0 ms | smooth pixel edges                                                                           |

**How close they come to the truth.** Seven game pictures (Trademeet, the Promenade, the Docks at night,
Suldanessellar, the Umar Hills, Hell and a fight) were halved, enlarged by each filter and compared with the
originals (brightness; more dB is closer):

| Filter            | Closeness | Wrong edges |
| ----------------- | --------: | ----------: |
| Neural 2×         |  29.20 dB |       11.29 |
| NNEDI3            |  28.95 dB |       11.23 |
| Snapdragon GSR    |  28.52 dB |       12.14 |
| Neural 2× with AA |  28.32 dB |       11.59 |
| 5xBRZ             |  28.26 dB |       11.94 |
| plain pixels      |  28.02 dB |       12.20 |
| FSR               |  26.44 dB |       14.19 |

FSR sharpens beyond the original, which costs it here and is what people like about it. The network was trained on
3D game graphics, and this art is rendered 3D. It was the closest in every one of the seven, and it takes about a third
less time than NNEDI3, so it took NNEDI3's place.

The network's values go below zero, so its passes draw into half floats (`float`, which needs
`EXT_color_buffer_float`). A browser without that shows the plain picture, and the log says why. The first step
and the last read one texture, and a texture has one filter: all of them ask for the smooth one.

Dropped: CRT-Guest (owner, 2026-12-24); adaptive sharpen, which took 65 ms and left squares, while FSR sharpens
too; CRT-geom because its curvature bends the picture, Jinc2 because it puts dark halos round text, and SABR
because it gave no visible gain. A stored choice of a dropped filter falls back to Snapdragon GSR.
Pinned by `apps/game/page-chrome.test.js`, `apps/game/shader-post.test.js` and
`apps/game/shader-lib.test.js`.

**Performance.** At 1024×768 the world frame is neither GPU- nor submission-bound: about 2.7 ms of
JS per frame, about 340 draws, and no GPU sync points. The SDL proxy's WebGL2 backend follows SDL's GLES2
renderer: one interleaved vertex upload per flush from an 8-buffer ring, GL state sent only when it
changes, and no per-copy allocations in `SDL_RenderCopyEx` (r2181). Fog cells, raw geometry, visibility
rays and palette copies no longer allocate per cell, vertex or sample (r2190), and a `Palette` is one
1024-byte r g b a block as upstream's `std::array<Color, 256>` is, so a palette copy is one block copy (r2186).
A drawing with another palette (`Video::BlitGameSpriteWithPalette`, `Video.cpp:204–215`) copies none: it borrows that palette for one blit (`Sprite2D.borrowPalette`, PALBORROW-1).
The blit path keeps upstream's stack values as reused driver-owned rects (r2187). A frozen world frame
allocates about 0.39 MB, down from 3.0 MB, and live churn fell from about 100 to 36 MB/s; the p95 frame time
did not change. Measurements are in the
[render performance audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-render-perf-2026-12-19.md).
