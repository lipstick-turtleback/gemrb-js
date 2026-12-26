# Retina rendering — a plan in small steps

Owner request (2026-12-23): draw at twice the pixel density, starting with text, without breaking the engine.

Text, drawn shapes, window art and the filters are done. **Sharp text and lines** and **Finer windows, icons and
paperdolls** are separate switches in Settings. Creatures keep their original frames: enlarged ones took too much memory
and were removed on 2026-12-25. What is left: the map (step 4).

## What can get sharper, and what cannot

| Source                                                     | At 2×                                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| Text of the Enhanced Editions (TrueType)                   | **Really sharper.** The letters are outlines, so they can be drawn at 2×.   |
| Maps, creatures, windows (TIS, PVRZ, BAM, MOS)             | No new detail: the art is bitmaps at 1:1. Only the enlargement can improve. |
| Classic fonts (BAM)                                        | Bitmaps too, as above.                                                      |
| Shapes drawn by code: circles, health bars, fog, map lines | Can be drawn smoother.                                                      |

This is why [rendering.md](../../../packages/engine-docs/mechanics/presentation/rendering.md) rejects drawing the whole _world_ at 2× and
shrinking it again. The plan does not do that. It draws letters at 2× and shows those extra pixels on the screen.

## The rule that keeps the engine safe

The engine's frame stays 1366×768. Layout, clicks, tooltips, line breaks, saves and every ported number keep
their units, and `plugins/SDLVideo` stays a literal port (AGENTS.md rules 13 and 23). Density is a property of
[`@gemrb-js/sdl`](../../../packages/sdl/src/render/webgl.js) alone, as a high-DPI window is in SDL itself:

- A texture has a size (what the engine asked for) and a density (how many real pixels stand behind each).
  Copies already address a texture by fractions of its size, so a dense texture needs no change at the caller.
- The window and every render target get density 2. Only the viewport, the clip rectangle and reading pixels
  back have to multiply. Reading back averages to the engine's size, so save pictures keep theirs.
- At density 1 every path is the one that runs today, bit for bit.

What assumes that a canvas pixel is a game pixel, and has to ask the video mode instead: `main.js` (five
places), `platform-web/src/sdl-input.js` (the pointer) and `shader-post.js` (the filter's source size).

`setPixelDensity` changes the density of a running game: targets are made anew with their pictures, and textures with a
dense twin are filled again. `?density=1|2` and `?fineart=0|1` set the switches
for one visit.

## Steps

Each step lands alone, behind one setting that is **off by default**, and is compared with the same
[gallery scenes](../../../gallery/README.md) at density 1.

1. **Density in the SDL proxy.** Window and targets at 2×, everything drawn as before. Done when the 2× frame,
   averaged back down, equals today's frame on every gallery scene. Nothing looks better yet.
2. **Sharp text.** `loadFontFace` also gives each letter at 2×. The letter keeps the position, the advance and
   the kerning of the 1× letter, so no line breaks elsewhere. `GlyphAtlasPage` keeps a second sheet beside the
   first, and the sheet's texture is made from it. Done when line breaks are identical and the letters are sharp.
3. **The filters.** Done: a filter works on the game's own pixels, and letters and lines go back over its result
   ([how](../../../apps/game/docs/how-it-works.md#filters)).
4. **Window art, then creatures, then the map.** Window art is done, as **Finer windows, icons and paperdolls**
   ([how](../../../packages/finer-pictures/docs/how-it-works.md#window-art)), and so are creatures
   ([how](../../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)). One kind at a time, from the least risky. Known traps: the
   edges between map tiles, transparent pixels bleeding their hidden color into a smoothed edge, and stencils,
   which must stay exact.
5. **Drawn shapes.** Circles and lines at the real density. Done for foot circles, target marks and the outlines
   of doors, chests and items ([how](../../../packages/finer-pictures/docs/how-it-works.md#fine-circles-and-outlines)).
6. **On by default** is the owner's choice: on since 2026-12-24. It pays once a displayed game pixel covers more than one device pixel and the frame time holds.

## Cost and risk

- Video memory for the window and its targets grows four times: from about 4 MB to 16 MB each.
- Filling four times the pixels is cheap for 340 draws a frame, but it has to be measured on a small laptop.
- The software and Pixi renderers stay at density 1. They are test and fallback paths.
